<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Requests\Api\V1\LoginUserRequest;
use App\Http\Requests\Api\V1\RegisterUserRequest;
use App\Http\Resources\V1\UserResource;
use App\Traits\RegistersUsers;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use PHPOpenSourceSaver\JWTAuth\JWTGuard;

class AuthController extends APIController
{
    use RegistersUsers;

    public function register(RegisterUserRequest $request): JsonResponse
    {
        $guard = $this->guard();

        return DB::transaction(function () use ($request, $guard): JsonResponse {
            $user = $this->registerUser($request->validated());

            return $this->success('Registration successful', $this->formatToken($guard->login($user)), 201)
                ->header('Cache-Control', 'no-store');
        });
    }

    public function login(LoginUserRequest $request): JsonResponse
    {
        $guard = $this->guard();
        $token = $guard->attempt($request->validated() + ['account_status' => 'active']);
        if (! $token) {
            return $this->error('Invalid email or password.', 401);
        }
        $user = $guard->user();
        if ($user->role === 'worker') {
            $user->workerProfile()->firstOrCreate([], ['verification_status' => 'Pending', 'is_available' => false]);
        }

        return $this->ok('Login successful', $this->formatToken($token))->header('Cache-Control', 'no-store');
    }

    public function me(Request $request): JsonResponse
    {
        $includes = $this->requestedIncludes($request, ['worker_profile']);
        if (in_array('worker_profile', $includes, true)) {
            $request->user()->load(['workerProfile' => fn (HasOne $profiles): HasOne => $profiles->withAggregate('user', 'full_name')]);
        }

        return $this->ok('User retrieved.', (new UserResource($request->user()))->resolve($request))
            ->header('Cache-Control', 'no-store');
    }

    public function refresh(): JsonResponse
    {
        return $this->ok('Token refreshed.', $this->formatToken($this->guard()->refresh()))
            ->header('Cache-Control', 'no-store');
    }

    public function logout(): JsonResponse
    {
        $this->guard()->logout();

        return $this->ok('Successfully logged out.')->header('Cache-Control', 'no-store');
    }

    private function guard(): JWTGuard
    {
        $secret = config('jwt.secret');
        abort_unless(is_string($secret) && strlen($secret) >= 32, 503, 'API token authentication is not configured.');

        return Auth::guard('api');
    }

    /** @return array{access_token: string, token_type: string, expires_in: int} */
    private function formatToken(string $token): array
    {
        return ['access_token' => $token, 'token_type' => 'bearer', 'expires_in' => $this->guard()->factory()->getTTL() * 60];
    }
}
