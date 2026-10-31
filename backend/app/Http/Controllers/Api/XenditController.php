<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Support\WorkerPayoutService;
use App\Support\XenditCheckoutService;
use App\Support\XenditClient;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class XenditController extends Controller
{
    public function __construct(private XenditCheckoutService $checkouts) {}

    private function booking(Request $request, int $id): object
    {
        abort_unless($request->user()->role === 'client', 403);
        $clientId = DB::table('client_profiles')->where('user_id', $request->user()->user_id)->value('client_id');
        abort_unless($clientId, 403);
        $booking = DB::table('service_requests')->where('request_id', $id)->where('client_id', $clientId)->first();
        abort_unless($booking, 404);
        abort_unless($booking->status === 'Completed', 422, 'Payment is available after job completion.');

        return $booking;
    }

    public function checkout(Request $request, int $requestId): JsonResponse
    {
        return response()->json(['checkout_url' => $this->checkouts->checkout($this->booking($request, $requestId))]);
    }

    public function refreshPayment(Request $request, int $requestId): JsonResponse
    {
        $booking = $this->booking($request, $requestId);
        $paymentId = DB::table('payments')->where('request_id', $booking->request_id)->value('payment_id');
        $status = $paymentId ? $this->checkouts->refresh($paymentId, $request->user()->user_id) : 'Pending';

        return response()->json(['payment_status' => $status, 'message' => $status === 'Paid' ? 'Payment confirmed.' : 'Payment status: '.$status.'.']);
    }

    public function webhook(Request $request): JsonResponse
    {
        abort_unless(app(XenditClient::class)->configured(), 503, 'Only configured test-mode webhooks are accepted.');
        $token = config('xendit.webhook_token');
        abort_unless(is_string($token) && $token !== '', 503, 'Configure the Xendit webhook verification token.');
        $supplied = $request->header('x-callback-token');
        abort_unless(is_string($supplied) && hash_equals($token, $supplied), 401);
        $body = $request->json()->all();
        abort_if(($body['livemode'] ?? false) !== false || data_get($body, 'data.livemode', false) !== false, 400, 'Live events are disabled.');
        $event = $body['event'] ?? null;
        if (is_string($event) && str_starts_with($event, 'v3_payout.')) {
            abort_unless(is_array($body['data'] ?? null), 422);
            app(WorkerPayoutService::class)->webhook($body['data']);
        } elseif (in_array($event, ['payment_session.completed', 'payment_session.expired', 'payment.capture', 'payment.succeeded', 'payment.failure'], true)) {
            abort_unless(is_array($body['data'] ?? null), 422);
            $this->checkouts->webhook($body['data']);
        }

        return response()->json(['ok' => true]);
    }
}
