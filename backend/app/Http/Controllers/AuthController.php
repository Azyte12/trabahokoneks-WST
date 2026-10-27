<?php

namespace App\Http\Controllers;

use App\Http\Requests\Api\V1\RegisterUserRequest;
use App\Traits\RegistersUsers;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    use RegistersUsers;

    public function register(RegisterUserRequest $request): JsonResponse
    {
        $user = $this->registerUser($request->validated());

        return response()->json([
            'message' => 'Registration successful',
            'user' => $user,
        ], 201);
    }

    public function login(Request $request)
    {
        $credentials = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        if (! Auth::attempt($credentials)) {
            throw ValidationException::withMessages([
                'email' => ['Invalid email or password.'],
            ]);
        }

        $user = $request->user();

        if ($user->account_status !== 'active') {
            Auth::logout();

            throw ValidationException::withMessages([
                'email' => ['This account is not active.'],
            ]);
        }

        $request->session()->regenerate();

        if ($user->role === 'worker') {
            $user->workerProfile()->firstOrCreate([], ['verification_status' => 'Pending', 'is_available' => false]);
        }

        return response()->json([
            'message' => 'Login successful',
            'user' => $user,
        ]);
    }

    public function me(Request $request)
    {
        return response()->json([
            'user' => $request->user(),
        ]);
    }

    public function logout(Request $request)
    {
        Auth::logout();

        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->json([
            'message' => 'Logout successful',
        ]);
    }
}
