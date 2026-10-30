<?php

use App\Http\Controllers\Api\AccountPaymentController;
use App\Http\Controllers\Api\AdminManagementController;
use App\Http\Controllers\Api\AdminVerificationController;
use App\Http\Controllers\Api\AppearanceController;
use App\Http\Controllers\Api\CommunicationController;
use App\Http\Controllers\Api\OperationsController;
use App\Http\Controllers\Api\PaymongoController;
use App\Http\Controllers\Api\PortalController;
use App\Http\Controllers\Api\ProfilePhotoController;
use App\Http\Controllers\Api\QuotationController;
use App\Http\Controllers\Api\WorkerController;
use App\Http\Controllers\Api\WorkerOnboardingController;
use App\Http\Controllers\Api\WorkerScheduleController;
use App\Http\Controllers\SkillCategoryController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;

Route::get('/appearance', [AppearanceController::class, 'show']);

Route::get('/user', function (Request $request) {
    return $request->user();
})->middleware(['auth:sanctum', 'active']);

Route::middleware(['auth:sanctum', 'active'])->get('/me', function (Request $request) {
    return response()->json([
        'user' => $request->user(),
    ]);
});

Route::middleware(['auth:sanctum', 'active'])->get(
    '/workers',
    [WorkerController::class, 'index']
);

Route::middleware(['auth:sanctum', 'active'])->group(function () {
    Route::post('/account/photo', [ProfilePhotoController::class, 'store'])->middleware('throttle:20,1');
    Route::delete('/account/photo', [ProfilePhotoController::class, 'destroy']);
    Route::get('/profile-photos/{user}', [ProfilePhotoController::class, 'show'])->whereNumber('user')->name('profile-photos.show');
    Route::put('/admin/appearance', [AppearanceController::class, 'update']);
    Route::apiResource('skill-categories', SkillCategoryController::class)
        ->only(['index', 'show'])->parameters(['skill-categories' => 'skillCategory']);
    Route::get('/admin/accounts', [AdminManagementController::class, 'accounts']);
    Route::patch('/admin/accounts/{userId}/status', [AdminManagementController::class, 'accountStatus']);
    Route::post('/admin/requests/{requestId}/cancel', [AdminManagementController::class, 'cancelBooking']);
    Route::post('/admin/categories', [AdminManagementController::class, 'category']);
    Route::put('/admin/categories/{categoryId}', [AdminManagementController::class, 'category']);
    Route::get('/admin/settings', [AdminManagementController::class, 'settings']);
    Route::put('/admin/settings', [AdminManagementController::class, 'updateSettings']);
    Route::get('/worker/calendar', [WorkerScheduleController::class, 'show']);
    Route::put('/worker/schedule', [WorkerScheduleController::class, 'update']);
    Route::put('/worker/requests/{requestId}/quote', [QuotationController::class, 'propose']);
    Route::post('/client/requests/{requestId}/quote/accept', [QuotationController::class, 'accept']);
    Route::get('/portal/overview', [PortalController::class, 'overview']);
    Route::get('/client/address', [PortalController::class, 'address']);
    Route::put('/client/address', [PortalController::class, 'address']);
    Route::get('/worker/reviews', [PortalController::class, 'reviews']);
    Route::get('/client/saved-workers', [PortalController::class, 'saved']);
    Route::put('/client/saved-workers/{workerId}', [PortalController::class, 'saveWorker']);
    Route::delete('/client/saved-workers/{workerId}', [PortalController::class, 'saveWorker']);
    Route::get('/admin/records/{type}', [PortalController::class, 'adminRecords']);
    Route::get('/reports', [PortalController::class, 'reports']);
    Route::post('/reports', [PortalController::class, 'report'])->middleware('throttle:10,1');
    Route::patch('/admin/reports/{reportId}', [PortalController::class, 'resolveReport']);
    Route::get('/conversations', [CommunicationController::class, 'conversations']);
    Route::get('/requests/{requestId}/messages', [CommunicationController::class, 'messages'])->whereNumber('requestId');
    Route::patch('/requests/{requestId}/messages/read', [CommunicationController::class, 'readMessages'])->whereNumber('requestId');
    Route::post('/requests/{requestId}/messages', [CommunicationController::class, 'send'])->whereNumber('requestId')->middleware('throttle:30,1');
    Route::get('/notifications', [CommunicationController::class, 'notifications']);
    Route::patch('/notifications/read-all', [CommunicationController::class, 'readAll']);
    Route::patch('/notifications/{notificationId}/read', [CommunicationController::class, 'markRead']);
    Route::get('/worker/onboarding', [WorkerOnboardingController::class, 'show']);
    Route::put('/worker/onboarding', [WorkerOnboardingController::class, 'update']);
    Route::post('/worker/documents', [WorkerOnboardingController::class, 'upload'])->middleware('throttle:20,1');
    Route::get('/documents/{documentId}/download', [WorkerOnboardingController::class, 'download']);
    Route::patch('/admin/documents/{documentId}', [WorkerOnboardingController::class, 'review']);
    Route::get('/client/requests', [OperationsController::class, 'clientRequests']);
    Route::post('/client/requests', [OperationsController::class, 'createRequest']);
    Route::post('/client/requests/{id}/cancel', [OperationsController::class, 'clientCancel']);
    Route::post('/client/requests/{id}/review', [OperationsController::class, 'clientReview']);
    Route::get('/worker/requests', [OperationsController::class, 'workerRequests']);
    Route::patch('/worker/requests/{id}/status', [OperationsController::class, 'workerStatus']);
    Route::patch('/worker/availability', [OperationsController::class, 'workerAvailability']);
    Route::get('/admin/verifications', [AdminVerificationController::class, 'index']);
    Route::get('/admin/verifications/{workerId}', [AdminVerificationController::class, 'show']);
    Route::post('/admin/verifications/{workerId}/review', [AdminVerificationController::class, 'review']);
    Route::patch('/admin/verifications/{workerId}', [OperationsController::class, 'verifyWorker']);
    Route::get('/admin/audit-logs', [OperationsController::class, 'auditLogs']);
    Route::get('/account/profile', [AccountPaymentController::class, 'profile']);
    Route::patch('/account/profile', [AccountPaymentController::class, 'updateProfile']);
    Route::post('/account/password', [AccountPaymentController::class, 'changePassword'])->middleware('throttle:6,1');
    Route::get('/client/payments', [AccountPaymentController::class, 'clientPayments']);
    Route::get('/worker/payments', [AccountPaymentController::class, 'workerPayments']);
    Route::get('/admin/document-metadata', [AccountPaymentController::class, 'adminDocuments']);
    Route::post('/client/requests/{requestId}/checkout', [PaymongoController::class, 'checkout'])->middleware(['auth:sanctum', 'active']);
    Route::post('/client/requests/{requestId}/payment-status', [PaymongoController::class, 'refreshPayment'])
        ->whereNumber('requestId')->middleware('throttle:30,1,payment-status-');
});

Route::post('/webhooks/paymongo', [PaymongoController::class, 'webhook']);

Route::middleware(['auth:sanctum', 'active'])->get(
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
                'p.payment_method',
                'p.payment_id'
            )
            ->orderByDesc('sr.request_id')
            ->paginate(10);

        return response()->json($bookings);
    }
);
