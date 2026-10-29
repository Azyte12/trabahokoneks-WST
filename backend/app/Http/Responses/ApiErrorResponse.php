<?php

namespace App\Http\Responses;

use Illuminate\Http\JsonResponse;
use Symfony\Component\HttpFoundation\Response;

class ApiErrorResponse
{
    /** @param string|list<array{status?: int, message: string, source?: string}> $errors */
    public static function make(string|array $errors, int $status): JsonResponse
    {
        $status = $status >= 400 && $status <= 599 ? $status : 500;
        if (is_string($errors)) {
            $errors = [['message' => $errors]];
        }
        $errors = array_map(fn (array $error): array => ['status' => $status, 'message' => $error['message'], 'source' => $error['source'] ?? ''], $errors);
        if ($errors === []) {
            $errors = [['status' => $status, 'message' => Response::$statusTexts[$status] ?? 'Request failed.', 'source' => '']];
        }

        return response()->json(['errors' => $errors, 'message' => $errors[0]['message'], 'status' => $status], $status)
            ->header('Cache-Control', 'no-store');
    }
}
