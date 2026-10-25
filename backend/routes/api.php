<?php
use App\Http\Controllers\AuthController;
use App\Http\Controllers\Api\PaymongoController;
use App\Http\Controllers\Api\OperationsController;
use App\Http\Controllers\Api\AccountPaymentController;
use App\Http\Controllers\Api\WorkerController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\DB;

Route::get('/user', function (Request $request) {
    return $request->user();
})->middleware('auth:sanctum');

Route::middleware('auth:sanctum')->get('/me', function (Request $request) {
    return response()->json([
        'user' => $request->user(),
    ]);
});

Route::middleware('auth:sanctum')->get(
    '/workers',
    [WorkerController::class, 'index']
);

Route::middleware('auth:sanctum')->group(function () {
    Route::get('/client/requests', [OperationsController::class, 'clientRequests']);
    Route::post('/client/requests', [OperationsController::class, 'createRequest']);
    Route::post('/client/requests/{id}/cancel', [OperationsController::class, 'clientCancel']);
    Route::post('/client/requests/{id}/review', [OperationsController::class, 'clientReview']);
    Route::get('/worker/requests', [OperationsController::class, 'workerRequests']);
    Route::patch('/worker/requests/{id}/status', [OperationsController::class, 'workerStatus']);
    Route::patch('/worker/availability', [OperationsController::class, 'workerAvailability']);
    Route::get('/admin/verifications', [OperationsController::class, 'verificationQueue']);
    Route::patch('/admin/verifications/{workerId}', [OperationsController::class, 'verifyWorker']);
    Route::get('/admin/audit-logs', [OperationsController::class, 'auditLogs']);
    Route::get('/account/profile', [AccountPaymentController::class, 'profile']);
    Route::patch('/account/profile', [AccountPaymentController::class, 'updateProfile']);
    Route::get('/client/payments', [AccountPaymentController::class, 'clientPayments']);
    Route::get('/worker/payments', [AccountPaymentController::class, 'workerPayments']);
    Route::get('/admin/document-metadata', [AccountPaymentController::class, 'adminDocuments']);
    Route::post('/client/requests/{requestId}/checkout', [PaymongoController::class, 'checkout'])->middleware('auth:sanctum');
});

Route::post('/webhooks/paymongo', [PaymongoController::class, 'webhook']);

Route::middleware('auth:sanctum')->get(
    '/client/payable-requests',
    function (Request $request) {
        abort_unless($request->user()->role === 'client', 403);

        $clientId = DB::table('client_profiles')
            ->where('user_id', $request->user()->user_id)
            ->value('client_id');

        abort_unless($clientId, 403);

        $bookings = DB::table('service_requests as sr')
            ->leftJoin('payments as p', 'sr.request_id', '=', 'p.request_id')
            ->where('sr.client_id', $clientId)
            ->where('sr.status', 'Completed')
            ->select(
                'sr.request_id',
                'sr.job_description',
                'sr.total_amount',
                'sr.completed_at',
                'p.payment_status',
                'p.payment_id'
            )
            ->orderByDesc('sr.request_id')
            ->paginate(10);

        return response()->json($bookings);
    }
);