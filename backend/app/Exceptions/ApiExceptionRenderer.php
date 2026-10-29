<?php

namespace App\Exceptions;

use App\Http\Responses\ApiErrorResponse;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Validation\ValidationException;
use PHPOpenSourceSaver\JWTAuth\Exceptions\JWTException;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Throwable;

class ApiExceptionRenderer
{
    public function render(Throwable $exception): JsonResponse
    {
        if ($exception instanceof ValidationException) {
            $errors = [];
            foreach ($exception->errors() as $source => $messages) {
                foreach ($messages as $message) {
                    $errors[] = ['message' => $message, 'source' => $source];
                }
            }

            return ApiErrorResponse::make($errors, 422);
        }

        $status = $exception instanceof HttpExceptionInterface ? $exception->getStatusCode() : 500;
        if ($exception instanceof AuthenticationException || $exception instanceof JWTException) {
            $status = 401;
        }
        $message = match ($status) {
            401 => 'Unauthenticated.',
            403 => 'You are not authorized to perform this action.',
            404 => 'The resource cannot be found.',
            default => Response::$statusTexts[$status] ?? 'Request failed.',
        };
        $response = ApiErrorResponse::make($message, $status);
        if ($exception instanceof HttpExceptionInterface) {
            $response->headers->add($exception->getHeaders());
        }

        return $response;
    }
}
