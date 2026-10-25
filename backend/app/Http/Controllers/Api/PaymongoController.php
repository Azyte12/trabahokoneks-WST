<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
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

        $key = config('paymongo.secret_key');
        abort_unless($key && str_starts_with($key, 'sk_test_') && !config('paymongo.livemode'),
            503, 'Test-mode PayMongo secret key is required. Live charges are disabled.');

        // Serialize checkout creation per booking to prevent double-charge opportunities.
        $checkout = DB::transaction(function () use ($job) {
            $payment = DB::table('payments')->where('request_id', $job->request_id)->lockForUpdate()->first();
            if (!$payment) {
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
            abort_if((int) round((float) $payment->amount * 100) !== (int) round((float) $job->total_amount * 100),
                409, 'Booking total does not match the payment record.');

            $active = DB::table('paymongo_checkouts')->where('payment_id', $payment->payment_id)
                ->whereIn('status', ['creating', 'active'])->orderByDesc('id')->lockForUpdate()->first();
            if ($active) return ['checkout' => $active, 'amount' => (float) $payment->amount, 'created' => false];

            $id = DB::table('paymongo_checkouts')->insertGetId([
                'payment_id' => $payment->payment_id,
                'reference_number' => 'HAN-' . $job->request_id . '-' . Str::random(20),
                'status' => 'creating', 'created_at' => now(), 'updated_at' => now(),
            ]);
            return ['checkout' => DB::table('paymongo_checkouts')->where('id', $id)->first(), 'amount' => (float) $payment->amount, 'created' => true];
        });

        $record = $checkout['checkout'];
        if ($record->status === 'active' && $record->checkout_url) {
            return response()->json(['checkout_url' => $record->checkout_url]);
        }
        if (!$checkout['created']) {
            return response()->json(['message' => 'A checkout is already being created. Try again after it is ready; do not start another payment.'], 409);
        }
        $url = rtrim(config('paymongo.frontend_url'), '/');
        $cents = (int) round($checkout['amount'] * 100);
        abort_unless($cents >= 100, 422, 'Amount must be at least PHP 1.00.');
        $result = Http::withBasicAuth($key, '')
            ->acceptJson()->timeout(20)->post('https://api.paymongo.com/v2/checkout_sessions', [
                'data' => ['attributes' => [
                    'line_items' => [[
                        'name' => 'Hanaply service request #' . $requestId,
                        'amount' => $cents, 'currency' => 'PHP', 'quantity' => 1,
                    ]],
                    'payment_method_types' => config('paymongo.methods'),
                    'success_url' => $url . '/client/payments?checkout=returned',
                    'cancel_url' => $url . '/client/payments?checkout=cancelled',
                    'reference_number' => $record->reference_number,
                ]],
            ]);

        if (!$result->successful()) {
            // Do not automatically create another session on an ambiguous network failure.
            return response()->json(['message' => 'PayMongo could not create checkout. Inspect server logs and reconcile before retrying.'], 502);
        }
        $sessionId = $result->json('data.id');
        $checkoutUrl = $result->json('data.attributes.checkout_url');
        abort_unless(is_string($sessionId) && str_starts_with($sessionId, 'cs_') &&
            is_string($checkoutUrl) && str_starts_with($checkoutUrl, 'https://checkout.paymongo.com/'),
            502, 'Unexpected PayMongo checkout response.');
        DB::table('paymongo_checkouts')->where('id', $record->id)->update([
            'session_id' => $sessionId, 'checkout_url' => $checkoutUrl,
            'status' => 'active', 'updated_at' => now(),
        ]);
        DB::table('payments')->where('payment_id', $record->payment_id)->update([
            'payment_status' => 'Processing', 'updated_at' => now(),
        ]);
        return response()->json(['checkout_url' => $checkoutUrl]);
    }

    public function webhook(Request $request)
    {
        $secret = config('paymongo.webhook_secret');
        abort_unless(is_string($secret) && $secret !== '', 503);
        $fields = [];
        foreach (explode(',', (string) $request->header('Paymongo-Signature')) as $piece) {
            [$name, $value] = array_pad(explode('=', trim($piece), 2), 2, '');
            $fields[trim($name)] = trim($value);
        }
        $timestamp = $fields['t'] ?? '';
        $sig = $fields[config('paymongo.livemode') ? 'li' : 'te'] ?? '';
        abort_unless(ctype_digit($timestamp) && abs(time() - (int) $timestamp) <= 300, 401);
        $expected = hash_hmac('sha256', $timestamp . '.' . $request->getContent(), $secret);
        abort_unless($sig && hash_equals($expected, $sig), 401);

        $body = $request->json()->all();
        $event = data_get($body, 'data.attributes.type') ?: data_get($body, 'data.type');
        if ($event !== 'checkout_session.payment.paid') return response()->json(['ok' => true]);
        $isLive = data_get($body, 'data.attributes.livemode', data_get($body, 'data.livemode', false));
        abort_unless((bool) $isLive === (bool) config('paymongo.livemode'), 400);
        $session = data_get($body, 'data.attributes.data') ?: data_get($body, 'data.data');
        $id = data_get($session, 'id');
        abort_unless(is_string($id) && str_starts_with($id, 'cs_'),422,'Invalid checkout session ID.');

        $payments = data_get($session, 'attributes.payments', []);
        $paid = collect(is_array($payments) ? $payments : [])->first(
            fn ($entry) => data_get($entry, 'attributes.status') === 'paid' || data_get($entry, 'status') === 'paid'
        );
        abort_unless($paid, 422, 'A paid payment was not present in the checkout event.');
        $paymentId = data_get($paid, 'id');
        $paidAmount = data_get($paid, 'attributes.amount', data_get($paid, 'amount'));
        abort_unless(is_string($paymentId) && is_numeric($paidAmount), 422);

        DB::transaction(function () use ($id, $paymentId, $paidAmount, $session) {
            $checkout = DB::table('paymongo_checkouts')->where('session_id', $id)->lockForUpdate()->first();
            abort_unless($checkout, 404, 'Unknown checkout session.');
            abort_unless(data_get($session, 'attributes.reference_number') === $checkout->reference_number,
                422, 'Checkout reference mismatch.');
            $payment = DB::table('payments')->where('payment_id', $checkout->payment_id)->lockForUpdate()->first();
            abort_unless($payment, 404);
            abort_unless((int) round((float) $payment->amount * 100) === (int) $paidAmount, 422, 'Amount mismatch.');
            if ($payment->payment_status === 'Paid') return; // idempotent webhook retry
            DB::table('paymongo_checkouts')->where('id', $checkout->id)->update([
                'status' => 'paid', 'provider_payment_id' => $paymentId,
                'paid_at' => now(), 'updated_at' => now(),
            ]);
            DB::table('payments')->where('payment_id', $payment->payment_id)->update([
                'payment_status' => 'Paid', 'paid_at' => now(), 'updated_at' => now(),
            ]);
            DB::table('payment_transactions')->insert([
                'payment_id' => $payment->payment_id,
                'transaction_reference' => $paymentId, 'transaction_type' => 'payment',
                'amount' => $payment->amount, 'transaction_status' => 'Succeeded',
                'provider_response_reference' => $id, 'processed_at' => now(),
                'created_at' => now(), 'updated_at' => now(),
            ]);
        });
        return response()->json(['ok' => true]);
    }
}
