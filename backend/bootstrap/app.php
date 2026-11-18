<?php

use App\Exceptions\ApiExceptionRenderer;
use App\Http\Middleware\AuthenticateVersionedApi;
use App\Http\Middleware\EnforceLoginAttemptLimit;
use App\Http\Middleware\EnsureAccountActive;
use App\Http\Middleware\EnsureUserHasRole;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
        then: function (): void {
            Route::middleware('api')->prefix('api/v1')->name('api.v1.')
                ->group(base_path('routes/api_v1.php'));
            Route::middleware('api')->prefix('api/mobile/v1')->name('api.mobile.v1.')
                ->group(base_path('routes/api_mobile.php'));
        },
    )
    ->withMiddleware(function (Middleware $middleware): void {

        // Enable Sanctum session authentication
        $middleware->statefulApi();

        // Register role middleware
        $middleware->alias([
            'role' => EnsureUserHasRole::class,
            'active' => EnsureAccountActive::class,
            'auth.v1' => AuthenticateVersionedApi::class,
            'login.attempts' => EnforceLoginAttemptLimit::class,
        ]);

        // Prevent unauthenticated requests from
        // looking for an undefined login route.
        $middleware->redirectGuestsTo(function (Request $request) {
            return null;
        });

    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->render(function (Throwable $exception, Request $request): ?JsonResponse {
            return $request->is('api/v1', 'api/v1/*') ? app(ApiExceptionRenderer::class)->render($exception) : null;
        });

        // Always return JSON for API routes
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request, Throwable $e) => $request->is('api/*') ||
                $request->expectsJson()
        );

    })
    ->create();
