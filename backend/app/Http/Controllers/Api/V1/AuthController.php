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

/**
 * @group Authentication
 *
 * JWT login, registration, account details, token rotation and revocation.
 */
class AuthController extends APIController
{
    use RegistersUsers;

    /**
     * Register a client or worker
     *
     * Creates the role's profile transactionally. New workers are Pending and unavailable.
     * Public registration cannot create an administrator. Limited to 6 requests per minute.
     *
     * @unauthenticated
     *
     * @bodyParam full_name string required Full name, up to 150 characters. Example: Example Worker
     * @bodyParam email string required Unique email, up to 100 characters. Example: worker@example.test
     * @bodyParam password string required Password of 8 to 255 characters. Example: ExamplePassword123!
     * @bodyParam password_confirmation string required Must match password. Example: ExamplePassword123!
     * @bodyParam role string required Account role: client or worker. Example: worker
     * @bodyParam contact_number string required Contact number, up to 20 characters. Example: 09123456789
     */
    public function register(RegisterUserRequest $request): JsonResponse
    {
        $guard = $this->guard();

        return DB::transaction(function () use ($request, $guard): JsonResponse {
            $user = $this->registerUser($request->validated());

            return $this->success('Registration successful', $this->formatToken($guard->login($user)), 201)
                ->header('Cache-Control', 'no-store');
        });
    }

    /**
     * Sign in and receive a JWT
     *
     * Only active accounts can sign in. The access token includes role-based signed abilities;
     * expires_in is its lifetime in seconds. The Administrator configures the
     * maximum unsuccessful login attempts before a 15-minute lockout.
     *
     * @unauthenticated
     *
     * @bodyParam email string required Registered account email. Example: client@example.test
     * @bodyParam password string required Account password. Example: ExamplePassword123!
     */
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

    /**
     * Get the authenticated account
     *
     * Returns this token owner's private account details. An explicitly included worker_profile
     * is null for clients and administrators. Only the supported relationship can be included.
     *
     * @queryParam include string Optional relationship: worker_profile. No-example
     */
    public function me(Request $request): JsonResponse
    {
        $includes = $this->requestedIncludes($request, ['worker_profile']);
        if (in_array('worker_profile', $includes, true)) {
            $request->user()->load(['workerProfile' => fn (HasOne $profiles): HasOne => $profiles->withAggregate('user', 'full_name')]);
        }

        return $this->ok('User retrieved.', (new UserResource($request->user()))->resolve($request))
            ->header('Cache-Control', 'no-store');
    }

    /**
     * Rotate the access token
     *
     * Returns a replacement token and invalidates the old token. Replace your stored token
     * before making further requests. Limited to 6 requests per minute.
     */
    public function refresh(): JsonResponse
    {
        return $this->ok('Token refreshed.', $this->formatToken($this->guard()->refresh()))
            ->header('Cache-Control', 'no-store');
    }

    /**
     * Revoke the access token
     *
     * Invalidates this token; subsequent authenticated requests with it return 401.
     */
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
