<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Notification;
use Carbon\CarbonImmutable;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

class PaymongoController extends Controller
{
    public function checkout(Request $request, int $requestId)
    {
        abort_unless($request->user()->role === 'client', 403);
        $clientId = DB::table('client_profiles')->where('user_id', $request->user()->user_id)->value('client_id');
        abort_unless($clientId, 403);

        $job = DB::table('service_requests')->where('request_id', $requestId)
            ->where('client_id', $clientId)->first();
        abort_unless($job, 404, 'Booking not found.');
        abort_unless($job->status === 'Completed', 422, 'Payment is available after job completion.');
        abort_unless(in_array($job->quote_status, ['Legacy', 'Accepted'], true), 422, 'The Client must accept the service quote before checkout.');
        abort_unless((int) round((float) $job->total_amount * 100) >= 100, 422, 'Amount must be at least PHP 1.00.');

        $key = $this->testKey();

        // Serialize checkout creation per booking to prevent double-charge opportunities.
        $checkout = DB::transaction(function () use ($job) {
            $job = DB::table('service_requests')->where('request_id', $job->request_id)->lockForUpdate()->first();
            $payment = DB::table('payments')->where('request_id', $job->request_id)->lockForUpdate()->first();
            if (! $payment) {
                $id = DB::table('payments')->insertGetId([
                    'request_id' => $job->request_id,
                    'payment_method' => 'online', 'payment_provider' => 'PayMongo',
                    'amount' => $job->total_amount, 'currency' => 'PHP',
                    'payment_status' => 'Pending', 'created_at' => now(), 'updated_at' => now(),
                ], 'payment_id');
                $payment = DB::table('payments')->where('payment_id', $id)->first();
            }
            abort_if($payment->payment_method !== 'online', 409, 'Existing payment is not online. Resolve manually.');
            abort_if($payment->payment_status === 'Paid', 409, 'Already paid.');
            abort_if($payment->payment_status === 'Refunded', 409, 'This payment has been refunded. A new booking is required for another payment.');
            abort_if((int) round((float) $payment->amount * 100) !== (int) round((float) $job->total_amount * 100),
                409, 'Booking total does not match the payment record.');

            $active = DB::table('paymongo_checkouts')->where('payment_id', $payment->payment_id)
                ->whereIn('status', ['creating', 'active'])->orderByDesc('id')->lockForUpdate()->first();
            if ($active) {
                return ['checkout' => $active, 'amount' => (float) $payment->amount, 'created' => false];
            }

            $id = DB::table('paymongo_checkouts')->insertGetId([
                'payment_id' => $payment->payment_id,
                'reference_number' => 'HAN-'.$job->request_id.'-'.Str::random(20),
                'status' => 'creating', 'created_at' => now(), 'updated_at' => now(),
            ]);

            return ['checkout' => DB::table('paymongo_checkouts')->where('id', $id)->first(), 'amount' => (float) $payment->amount, 'created' => true];
        });

        $record = $checkout['checkout'];
        if ($record->status === 'active' && $record->checkout_url) {
            return response()->json(['checkout_url' => $record->checkout_url]);
        }
        if (! $checkout['created']) {
            return response()->json(['message' => 'A checkout is already being created. Try again after it is ready; do not start another payment.'], 409);
        }
        $url = rtrim(config('paymongo.frontend_url'), '/');
        $cents = (int) round($checkout['amount'] * 100);
        abort_unless($cents >= 100, 422, 'Amount must be at least PHP 1.00.');
        try {
            $result = Http::withBasicAuth($key, '')
                ->acceptJson()->timeout(20)->post('https://api.paymongo.com/v2/checkout_sessions', [
                    'data' => ['attributes' => [
                        'line_items' => [[
                            'name' => 'Hanaply service request #'.$requestId,
                            'amount' => $cents, 'currency' => 'PHP', 'quantity' => 1,
                        ]],
                        'payment_method_types' => config('paymongo.methods'),
                        'success_url' => $url.'/client/payments?checkout=returned&request_id='.$requestId,
                        'cancel_url' => $url.'/client/payments?checkout=cancelled&request_id='.$requestId,
                        'reference_number' => $record->reference_number,
                    ]],
                ]);
        } catch (ConnectionException $exception) {
            return response()->json(['message' => 'Checkout outcome is unknown. Admin reconciliation is required before another checkout can be created.'], 502);
        }

        if (! $result->successful()) {
            if ($result->clientError() && ! in_array($result->status(), [408, 409, 429], true)) {
                DB::table('paymongo_checkouts')->where('id', $record->id)->where('status', 'creating')
                    ->update(['status' => 'failed', 'updated_at' => now()]);
            }

            // Do not automatically create another session on an ambiguous network failure.
            return response()->json(['message' => 'PayMongo could not create checkout. Inspect server logs and reconcile before retrying.'], 502);
        }
        $sessionId = $result->json('data.id');
        $checkoutUrl = $result->json('data.attributes.checkout_url');
        abort_unless($result->json('data.attributes.livemode') === false, 502, 'Expected a test-mode checkout response.');
        abort_unless(is_string($sessionId) && str_starts_with($sessionId, 'cs_') &&
            is_string($checkoutUrl) && str_starts_with($checkoutUrl, 'https://checkout.paymongo.com/'),
            502, 'Unexpected PayMongo checkout response.');
        DB::table('paymongo_checkouts')->where('id', $record->id)->update([
            'session_id' => $sessionId, 'checkout_url' => $checkoutUrl,
            'status' => 'active', 'updated_at' => now(),
        ]);
        DB::table('payments')->where('payment_id', $record->payment_id)->where('payment_status', '!=', 'Paid')->update([
            'payment_status' => 'Processing', 'updated_at' => now(),
        ]);

        return response()->json(['checkout_url' => $checkoutUrl]);
    }

    private function testKey(): string
    {
        $key = config('paymongo.secret_key');
        abort_unless(is_string($key) && str_starts_with($key, 'sk_test_') && ! config('paymongo.livemode'),
            503, 'Test-mode PayMongo secret key is required. Live charges are disabled.');

        return $key;
    }

    public function refreshPayment(Request $request, int $requestId): JsonResponse
    {
        abort_unless($request->user()->role === 'client', 403);
        $clientId = DB::table('client_profiles')->where('user_id', $request->user()->user_id)->value('client_id');
        abort_unless($clientId, 403);
        $booking = DB::table('service_requests')->where('request_id', $requestId)->where('client_id', $clientId)->first();
        abort_unless($booking, 404, 'Booking not found.');
        abort_unless($booking->status === 'Completed', 422, 'Payment is available after job completion.');
        $payment = DB::table('payments')->where('request_id', $requestId)->first();
        if (! $payment) {
            return response()->json(['payment_status' => 'Pending', 'message' => 'No checkout has been started yet.']);
        }
        abort_unless($payment->payment_method === 'online' && $payment->payment_provider === 'PayMongo', 409, 'This payment is not a PayMongo checkout.');
        $key = $this->testKey();
        if (in_array($payment->payment_status, ['Paid', 'Refunded'], true)) {
            return response()->json(['payment_status' => $payment->payment_status, 'message' => $payment->payment_status === 'Refunded' ? 'This payment has been refunded.' : 'Payment is already confirmed.']);
        }
        $checkout = DB::table('paymongo_checkouts')->where('payment_id', $payment->payment_id)->orderByDesc('id')->first();
        abort_unless($checkout && $checkout->session_id, 409, 'The checkout cannot be verified yet. Do not start another payment; contact support.');
        try {
            $response = Http::withBasicAuth($key, '')->acceptJson()->timeout(15)
                ->get('https://api.paymongo.com/v1/checkout_sessions/'.rawurlencode($checkout->session_id));
        } catch (ConnectionException) {
            return response()->json(['message' => 'PayMongo could not be reached. Your payment status has not been changed. Try checking again shortly.'], 502);
        }
        abort_unless($response->successful(), 502, 'PayMongo could not verify this checkout. Your payment status has not been changed.');
        $session = $response->json('data');
        abort_unless(is_array($session) && ($session['id'] ?? null) === $checkout->session_id
            && data_get($session, 'attributes.livemode') === false
            && data_get($session, 'attributes.reference_number') === $checkout->reference_number, 502, 'PayMongo checkout details did not match the stored test payment.');
        $payments = data_get($session, 'attributes.payments', []);
        abort_unless(is_array($payments), 502, 'PayMongo returned invalid payment details.');
        $paid = collect($payments)->contains(fn ($entry): bool => data_get($entry, 'attributes.status', data_get($entry, 'status')) === 'paid');
        if ($paid) {
            $this->confirmPaidSession($session, $request->user()->user_id);
        } elseif (data_get($session, 'attributes.status') === 'expired') {
            DB::transaction(function () use ($payment, $checkout): void {
                $current = DB::table('payments')->where('payment_id', $payment->payment_id)->lockForUpdate()->first();
                if ($current->payment_status === 'Paid') {
                    return;
                }
                DB::table('paymongo_checkouts')->where('id', $checkout->id)->where('status', '!=', 'paid')->update(['status' => 'expired', 'updated_at' => now()]);
                DB::table('payments')->where('payment_id', $payment->payment_id)->update(['payment_status' => 'Pending', 'updated_at' => now()]);
            });
        }
        $status = DB::table('payments')->where('payment_id', $payment->payment_id)->value('payment_status');

        return response()->json(['payment_status' => $status, 'message' => $status === 'Paid' ? 'Payment confirmed by PayMongo.'
            : (data_get($session, 'attributes.status') === 'expired' ? 'This checkout has expired. You can start a new test checkout.' : 'PayMongo has not confirmed payment yet.')]);
    }

    public function webhook(Request $request)
    {
        $secret = config('paymongo.webhook_secret');
        abort_if(config('paymongo.livemode'), 503, 'Live payments are disabled.');
        abort_unless(is_string($secret) && $secret !== '', 503);
        $fields = [];
        foreach (explode(',', (string) $request->header('Paymongo-Signature')) as $piece) {
            [$name, $value] = array_pad(explode('=', trim($piece), 2), 2, '');
            $fields[trim($name)] = trim($value);
        }
        $timestamp = $fields['t'] ?? '';
        $sig = $fields[config('paymongo.livemode') ? 'li' : 'te'] ?? '';
        abort_unless(ctype_digit($timestamp) && abs(time() - (int) $timestamp) <= 300, 401);
        $expected = hash_hmac('sha256', $timestamp.'.'.$request->getContent(), $secret);
        abort_unless($sig && hash_equals($expected, $sig), 401);

        $body = $request->json()->all();
        $event = data_get($body, 'data.attributes.type') ?: data_get($body, 'data.type');
        if ($event !== 'checkout_session.payment.paid') {
            return response()->json(['ok' => true]);
        }
        $isLive = data_get($body, 'data.attributes.livemode', data_get($body, 'data.livemode'));
        abort_unless($isLive === false, 400);
        $session = data_get($body, 'data.attributes.data') ?: data_get($body, 'data.data');
        $this->confirmPaidSession(is_array($session) ? $session : []);

        return response()->json(['ok' => true]);
    }

    private function confirmPaidSession(array $session, ?int $actorId = null): void
    {
        if (array_key_exists('livemode', $session['attributes'] ?? [])) {
            abort_unless($session['attributes']['livemode'] === false, 422, 'Live checkout sessions are not allowed.');
        }
        $id = data_get($session, 'id');
        abort_unless(is_string($id) && str_starts_with($id, 'cs_'), 422, 'Invalid checkout session ID.');

        $payments = data_get($session, 'attributes.payments', []);
        $paid = collect(is_array($payments) ? $payments : [])->first(
            fn ($entry) => data_get($entry, 'attributes.status') === 'paid' || data_get($entry, 'status') === 'paid'
        );
        abort_unless($paid, 422, 'A paid payment was not present in the checkout event.');
        $paymentId = data_get($paid, 'id');
        $paidAmount = data_get($paid, 'attributes.amount', data_get($paid, 'amount'));
        $currency = data_get($paid, 'attributes.currency', data_get($paid, 'currency'));
        $paymentMode = data_get($paid, 'attributes.livemode', data_get($paid, 'livemode'));
        abort_unless(is_string($paymentId) && str_starts_with($paymentId, 'pay_') && is_int($paidAmount) && $currency === 'PHP' && $paymentMode === false, 422);
        $providerPaidAt = data_get($paid, 'attributes.paid_at', data_get($paid, 'paid_at'));
        $paidAt = is_int($providerPaidAt) && $providerPaidAt > 0 && $providerPaidAt <= time() + 300
            ? CarbonImmutable::createFromTimestampUTC($providerPaidAt) : now();

        $stored = DB::table('paymongo_checkouts')->where('session_id', $id)->first();
        abort_unless($stored, 404, 'Unknown checkout session.');
        DB::transaction(function () use ($id, $paymentId, $paidAmount, $session, $stored, $actorId, $paidAt): void {
            $payment = DB::table('payments')->where('payment_id', $stored->payment_id)->lockForUpdate()->first();
            abort_unless($payment, 404);
            $checkout = DB::table('paymongo_checkouts')->where('id', $stored->id)->where('session_id', $id)->lockForUpdate()->first();
            abort_unless($checkout, 404, 'Unknown checkout session.');
            abort_unless(data_get($session, 'attributes.reference_number') === $checkout->reference_number,
                422, 'Checkout reference mismatch.');
            abort_unless($payment->currency === 'PHP' && $payment->payment_provider === 'PayMongo' && $payment->payment_method === 'online', 422);
            abort_unless((int) round((float) $payment->amount * 100) === (int) $paidAmount, 422, 'Amount mismatch.');
            if (in_array($payment->payment_status, ['Paid', 'Refunded'], true)) {
                abort_unless($checkout->status === 'paid' && $checkout->provider_payment_id === $paymentId, 409, 'Payment identity mismatch.');

                return;
            }
            DB::table('paymongo_checkouts')->where('id', $checkout->id)->update([
                'status' => 'paid', 'provider_payment_id' => $paymentId,
                'paid_at' => $paidAt, 'updated_at' => now(),
            ]);
            DB::table('payments')->where('payment_id', $payment->payment_id)->update([
                'payment_status' => 'Paid', 'paid_at' => $paidAt, 'updated_at' => now(),
            ]);
            DB::table('payment_transactions')->insert([
                'payment_id' => $payment->payment_id,
                'transaction_reference' => $paymentId, 'transaction_type' => 'payment',
                'amount' => $payment->amount, 'transaction_status' => 'Succeeded',
                'provider_response_reference' => $id, 'recorded_by' => $actorId, 'processed_at' => $paidAt,
                'created_at' => now(), 'updated_at' => now(),
            ]);
            $booking = DB::table('service_requests')->where('request_id', $payment->request_id)->first();
            $recipients = [DB::table('client_profiles')->where('client_id', $booking->client_id)->value('user_id'),
                DB::table('worker_profiles')->where('worker_id', $booking->worker_id)->value('user_id')];
            foreach ($recipients as $recipient) {
                Notification::create(['user_id' => $recipient, 'notification_type' => 'payment', 'title' => 'Test payment confirmed',
                    'message' => 'PayMongo confirmed payment for request #'.$payment->request_id.'.', 'related_request_id' => $payment->request_id]);
            }
        });

    }
}
