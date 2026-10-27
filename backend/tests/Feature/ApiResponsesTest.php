<?php

namespace Tests\Feature;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Route;
use Tests\TestCase;

class ApiResponsesTest extends TestCase
{
    public function test_ok_returns_a_200_envelope_with_null_data(): void
    {
        Route::get('/__tests/api-response', [ApiResponseTestController::class, 'ready']);

        $response = $this->getJson('/__tests/api-response');

        $response->assertOk()->assertHeader('Content-Type', 'application/json')->assertExactJson([
            'data' => null,
            'message' => 'API is working',
            'status' => 200,
        ]);
    }

    public function test_success_preserves_payload_types_and_uses_http_201(): void
    {
        Route::post('/__tests/api-response', [ApiResponseTestController::class, 'created']);

        $response = $this->postJson('/__tests/api-response');

        $response->assertCreated()->assertExactJson([
            'data' => ['request_id' => 42, 'is_available' => false, 'skills' => ['Plumbing']],
            'message' => 'Request created',
            'status' => 201,
        ]);
    }

    public function test_error_uses_http_422_and_does_not_return_success_data(): void
    {
        Route::post('/__tests/api-response', [ApiResponseTestController::class, 'rejected']);

        $response = $this->postJson('/__tests/api-response');

        $response->assertUnprocessable()->assertExactJson([
            'message' => 'Worker is unavailable',
            'status' => 422,
        ]);
    }
}

/**
 * Exercises inherited response helpers through routes registered only by tests.
 */
class ApiResponseTestController extends Controller
{
    public function ready(): JsonResponse
    {
        return $this->ok('API is working');
    }

    public function created(): JsonResponse
    {
        return $this->success('Request created', [
            'request_id' => 42, 'is_available' => false, 'skills' => ['Plumbing'],
        ], 201);
    }

    public function rejected(): JsonResponse
    {
        return $this->error('Worker is unavailable', 422);
    }
}
