<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

class EnforceLoginAttemptLimit
{
    private const DEFAULT_ATTEMPT_LIMIT = 5;

    private const LOCKOUT_MINUTES = 15;

    public function handle(Request $request, Closure $next): Response
    {
        $key = $this->key($request);
        $limit = $this->attemptLimit();

        if (RateLimiter::tooManyAttempts($key, $limit)) {
            return $this->tooManyAttemptsResponse(RateLimiter::availableIn($key));
        }

        try {
            $response = $next($request);
        } catch (ValidationException $exception) {
            RateLimiter::hit($key, self::LOCKOUT_MINUTES * 60);

            throw $exception;
        }

        if (in_array($response->getStatusCode(), [Response::HTTP_UNAUTHORIZED, Response::HTTP_UNPROCESSABLE_ENTITY], true)) {
            RateLimiter::hit($key, self::LOCKOUT_MINUTES * 60);
        } elseif ($response->isSuccessful()) {
            RateLimiter::clear($key);
        }

        return $response;
    }

    private function attemptLimit(): int
    {
        if (! Schema::hasTable('login_security_settings')) {
            return self::DEFAULT_ATTEMPT_LIMIT;
        }

        $limit = DB::table('login_security_settings')->value('login_attempt_limit');

        return is_numeric($limit) ? max(1, min(20, (int) $limit)) : self::DEFAULT_ATTEMPT_LIMIT;
    }

    private function key(Request $request): string
    {
        $email = Str::lower(trim((string) $request->input('email')));

        return 'login-attempts:'.hash('sha256', $request->ip().'|'.$email);
    }

    private function tooManyAttemptsResponse(int $seconds): JsonResponse
    {
        $retryAfter = max(1, $seconds);

        return response()->json([
            'message' => 'Too many unsuccessful login attempts. Please try again later.',
            'retry_after' => $retryAfter,
        ], Response::HTTP_TOO_MANY_REQUESTS)->header('Retry-After', (string) $retryAfter);
    }
}
