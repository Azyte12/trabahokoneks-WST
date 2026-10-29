<?php

namespace App\Traits;

use App\Http\Responses\ApiErrorResponse;
use Illuminate\Http\JsonResponse;

/**
 * Shared JSON response helpers for API controllers.
 */
trait ApiResponses
{
    protected function ok(string $message, mixed $data = null): JsonResponse
    {
        return $this->success($message, $data, 200);
    }

    protected function success(string $message, mixed $data = null, int $statusCode = 200): JsonResponse
    {
        return response()->json([
            'data' => $data,
            'message' => $message,
            'status' => $statusCode,
        ], $statusCode);
    }

    /** @param string|list<array{status?: int, message: string, source?: string}> $errors */
    protected function error(string|array $errors, ?int $statusCode = null): JsonResponse
    {
        $statusCode ??= is_array($errors) ? ($errors[0]['status'] ?? 500) : 400;
        $statusCode = $statusCode >= 400 && $statusCode <= 599 ? $statusCode : 500;
        if (request()->is('api/v1', 'api/v1/*') || is_array($errors)) {
            return ApiErrorResponse::make($errors, $statusCode);
        }

        return response()->json([
            'message' => $errors,
            'status' => $statusCode,
        ], $statusCode);
    }

    protected function notAuthorized(string $message): JsonResponse
    {
        return $this->error($message, 403);
    }
}
