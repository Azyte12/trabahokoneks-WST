<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Auth\Middleware\Authenticate;
use Illuminate\Contracts\Auth\Middleware\AuthenticatesRequests;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use PHPOpenSourceSaver\JWTAuth\Exceptions\JWTException;
use PHPOpenSourceSaver\JWTAuth\Manager;
use Symfony\Component\HttpFoundation\Response;

class AuthenticateVersionedApi implements AuthenticatesRequests
{
    /**
     * Handle an incoming request.
     *
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next, string $mode = 'session-or-token'): Response
    {
        $guardName = $mode === 'token' || $request->hasHeader('Authorization') ? 'api' : 'sanctum';
        if ($guardName === 'api') {
            abort_unless($request->bearerToken(), 401, 'A Bearer token is required.');
            $secret = config('jwt.secret');
            abort_unless(is_string($secret) && strlen($secret) >= 32, 503, 'API token authentication is not configured.');
            // JWT builders retain claims and refresh mode when the application instance is reused.
            app(Manager::class)->setRefreshFlow(false);
            Auth::guard('api')->factory()->emptyClaims();
            try {
                Auth::guard('api')->forgetUser()->setToken($request->bearerToken());
            } catch (JWTException) {
                abort(401, 'Invalid authentication token.');
            }
        }

        return app(Authenticate::class)->handle($request, function (Request $request) use ($next, $guardName): Response {
            if ($guardName === 'api') {
                abort_unless(Auth::guard('api')->payload()->get('ver') === (int) $request->user()->api_token_version, 401, 'This token has been revoked.');
            }

            return $next($request);
        }, $guardName);
    }
}
