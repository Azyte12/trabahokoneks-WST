<?php

use App\Http\Controllers\Api\AccountPaymentController;
use App\Http\Controllers\Api\CommunicationController;
use App\Http\Controllers\Api\MobilePushController;
use App\Http\Controllers\Api\OperationsController;
use App\Http\Controllers\Api\PortalController;
use App\Http\Controllers\Api\ProfilePhotoController;
use App\Http\Controllers\Api\QuotationController;
use App\Http\Controllers\Api\WorkerController;
use App\Http\Controllers\Api\WorkerOnboardingController;
use App\Http\Controllers\Api\WorkerPayoutController;
use App\Http\Controllers\Api\WorkerScheduleController;
use App\Http\Controllers\Api\XenditController;
use Illuminate\Support\Facades\Route;
use Laravel\Sanctum\Http\Middleware\EnsureFrontendRequestsAreStateful;

Route::post('/push/disable', [MobilePushController::class, 'disable'])->withoutMiddleware(EnsureFrontendRequestsAreStateful::class)->middleware('throttle:30,1,mobile-push-disable-');

Route::middleware(['auth.v1:token', 'active', 'role:client,worker'])
    ->withoutMiddleware(EnsureFrontendRequestsAreStateful::class)->group(function (): void {
        Route::get('/push/configuration', [MobilePushController::class, 'configuration']);
        Route::post('/push/devices/inspect', [MobilePushController::class, 'inspect'])->middleware('throttle:30,1,mobile-push-inspect-');
        Route::post('/push/devices', [MobilePushController::class, 'store'])->middleware('throttle:10,1,mobile-push-register-');
        Route::get('/account/profile', [AccountPaymentController::class, 'profile']);
        Route::patch('/account/profile', [AccountPaymentController::class, 'updateProfile']);
        Route::post('/account/password', [AccountPaymentController::class, 'changePassword'])->middleware('throttle:6,1,mobile-password-');
        Route::post('/account/photo', [ProfilePhotoController::class, 'store'])->middleware('throttle:20,1,mobile-photo-');
        Route::delete('/account/photo', [ProfilePhotoController::class, 'destroy']);
        Route::get('/profile-photos/{user}', [ProfilePhotoController::class, 'show'])->whereNumber('user')->name('profile-photos.show');
        Route::get('/portal/overview', [PortalController::class, 'overview']);
        Route::get('/notifications', [CommunicationController::class, 'notifications']);
        Route::get('/notifications/{notificationId}', [CommunicationController::class, 'notification'])->whereNumber('notificationId');
        Route::patch('/notifications/read-all', [CommunicationController::class, 'readAll']);
        Route::patch('/notifications/{notificationId}/read', [CommunicationController::class, 'markRead'])->whereNumber('notificationId');
        Route::get('/conversations', [CommunicationController::class, 'conversations']);
        Route::get('/requests/{requestId}', [OperationsController::class, 'requestDetails'])->whereNumber('requestId');
        Route::get('/requests/{requestId}/messages', [CommunicationController::class, 'messages'])->whereNumber('requestId');
        Route::patch('/requests/{requestId}/messages/read', [CommunicationController::class, 'readMessages'])->whereNumber('requestId');
        Route::post('/requests/{requestId}/messages', [CommunicationController::class, 'send'])->whereNumber('requestId')->middleware('throttle:30,1,mobile-messages-');
        Route::get('/reports', [PortalController::class, 'reports']);
        Route::post('/reports', [PortalController::class, 'report'])->middleware('throttle:10,1,mobile-reports-');

        Route::middleware('role:client')->group(function (): void {
            Route::get('/workers', [WorkerController::class, 'index']);
            Route::get('/client/address', [PortalController::class, 'address']);
            Route::put('/client/address', [PortalController::class, 'address']);
            Route::get('/client/saved-workers', [PortalController::class, 'saved']);
            Route::put('/client/saved-workers/{workerId}', [PortalController::class, 'saveWorker'])->whereNumber('workerId');
            Route::delete('/client/saved-workers/{workerId}', [PortalController::class, 'saveWorker'])->whereNumber('workerId');
            Route::get('/client/requests', [OperationsController::class, 'clientRequests']);
            Route::post('/client/requests', [OperationsController::class, 'createRequest']);
            Route::post('/client/requests/{id}/cancel', [OperationsController::class, 'clientCancel'])->whereNumber('id');
            Route::post('/client/requests/{id}/review', [OperationsController::class, 'clientReview'])->whereNumber('id');
            Route::post('/client/requests/{requestId}/quote/accept', [QuotationController::class, 'accept'])->whereNumber('requestId');
            Route::get('/client/payments', [AccountPaymentController::class, 'clientPayments']);
            Route::get('/client/payable-requests', [AccountPaymentController::class, 'payableRequests']);
            Route::get('/client/payable-requests/{requestId}', [AccountPaymentController::class, 'payableRequest'])->whereNumber('requestId');
            Route::post('/client/requests/{requestId}/checkout', [XenditController::class, 'checkout'])->whereNumber('requestId')->middleware('throttle:10,1,mobile-checkout-');
            Route::post('/client/requests/{requestId}/payment-status', [XenditController::class, 'refreshPayment'])->whereNumber('requestId')->middleware('throttle:30,1,mobile-payment-status-');
        });

        Route::middleware('role:worker')->group(function (): void {
            Route::get('/worker/onboarding', [WorkerOnboardingController::class, 'show']);
            Route::put('/worker/onboarding', [WorkerOnboardingController::class, 'update']);
            Route::post('/worker/documents', [WorkerOnboardingController::class, 'upload'])->middleware('throttle:20,1,mobile-documents-');
            Route::get('/documents/{documentId}/download', [WorkerOnboardingController::class, 'download'])->whereNumber('documentId');
            Route::get('/worker/requests', [OperationsController::class, 'workerRequests']);
            Route::patch('/worker/requests/{id}/status', [OperationsController::class, 'workerStatus'])->whereNumber('id');
            Route::patch('/worker/availability', [OperationsController::class, 'workerAvailability']);
            Route::put('/worker/requests/{requestId}/quote', [QuotationController::class, 'propose'])->whereNumber('requestId');
            Route::get('/worker/calendar', [WorkerScheduleController::class, 'show']);
            Route::put('/worker/schedule', [WorkerScheduleController::class, 'update']);
            Route::get('/worker/reviews', [PortalController::class, 'reviews']);
            Route::get('/worker/payments', [AccountPaymentController::class, 'workerPayments']);
            Route::get('/worker/requests/{requestId}/payment-qr', [AccountPaymentController::class, 'paymentQr'])->whereNumber('requestId');
            Route::get('/worker/payout-account', [WorkerPayoutController::class, 'account']);
            Route::put('/worker/payout-account', [WorkerPayoutController::class, 'saveAccount'])->middleware('throttle:6,1,mobile-payout-account-');
            Route::get('/worker/payouts', [WorkerPayoutController::class, 'index']);
            Route::post('/worker/payments/{paymentId}/payout', [WorkerPayoutController::class, 'requestPayout'])->whereNumber('paymentId')->middleware('throttle:10,1,mobile-payout-request-');
            Route::post('/worker/payouts/{id}/refresh', [WorkerPayoutController::class, 'refresh'])->whereNumber('id')->middleware('throttle:20,1,mobile-payout-refresh-');
        });
    });
