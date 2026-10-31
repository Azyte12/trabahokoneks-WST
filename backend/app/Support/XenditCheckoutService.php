<?php

namespace App\Support;

use App\Models\Notification;
use Carbon\CarbonImmutable;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class XenditCheckoutService
{
    public function __construct(private XenditClient $xendit) {}

    public function checkout(object $booking): string
    {
        $this->xendit->client();
        [$checkout, $created] = DB::transaction(function () use ($booking): array {
            $job = DB::table('service_requests')->where('request_id', $booking->request_id)->lockForUpdate()->first();
            abort_unless($job->status === 'Completed' && in_array($job->quote_status, ['Legacy', 'Accepted'], true), 422, 'Complete the job and accept its quote before paying.');
            abort_unless($this->cents((float) $job->total_amount) >= 100, 422, 'Amount must be at least PHP 1.00.');
            $payment = DB::table('payments')->where('request_id', $job->request_id)->lockForUpdate()->first();
            if (! $payment) {
                $id = DB::table('payments')->insertGetId(['request_id' => $job->request_id,
                    'payment_method' => 'online', 'payment_provider' => 'Xendit', 'amount' => $job->total_amount,
                    'currency' => 'PHP', 'payment_status' => 'Pending', 'created_at' => now(), 'updated_at' => now()], 'payment_id');
                $payment = DB::table('payments')->where('payment_id', $id)->first();
            }
            abort_unless($payment->payment_method === 'online' && $payment->currency === 'PHP', 409, 'This historical payment requires review before a new checkout.');
            abort_if(in_array($payment->payment_status, ['Paid', 'Refunded'], true), 409, 'This booking is already paid or refunded.');
            abort_unless($this->cents((float) $payment->amount) === $this->cents((float) $job->total_amount), 409, 'Booking total does not match the payment record.');
            $active = DB::table('payment_checkouts')->where('payment_id', $payment->payment_id)
                ->whereIn('status', ['creating', 'active'])->latest('id')->lockForUpdate()->first();
            abort_if($active && $active->provider !== 'Xendit', 409, 'An unresolved checkout from the previous provider exists. Contact support before another payment.');
            if ($active) {
                return [$active, false];
            }
            abort_if($payment->payment_provider !== 'Xendit' && $payment->payment_status === 'Processing', 409, 'An earlier provider payment needs reconciliation before switching checkout.');
            DB::table('payments')->where('payment_id', $payment->payment_id)->update(['payment_provider' => 'Xendit', 'updated_at' => now()]);
            $id = DB::table('payment_checkouts')->insertGetId(['payment_id' => $payment->payment_id, 'provider' => 'Xendit',
                'reference_number' => 'HAN-'.$job->request_id.'-'.Str::random(24), 'api_key_fingerprint' => $this->xendit->fingerprint(),
                'status' => 'creating', 'created_at' => now(), 'updated_at' => now()]);

            return [DB::table('payment_checkouts')->find($id), true];
        });
        abort_unless($checkout->api_key_fingerprint === $this->xendit->fingerprint(), 409, 'Restore the Xendit test key used to create this checkout before reconciliation.');
        if (! $created) {
            abort_unless($checkout->session_id, 409, 'Checkout creation outcome is unknown. Contact support before starting another payment.');
            $this->refresh($checkout->payment_id);
            $checkout = DB::table('payment_checkouts')->find($checkout->id);
            abort_unless($checkout->status === 'active' && $this->xendit->checkoutUrl($checkout->checkout_url), 409, 'Checkout was completed or closed. Refresh payment records.');

            return $checkout->checkout_url;
        }
        $payment = DB::table('payments')->where('payment_id', $checkout->payment_id)->first();
        $payload = ['reference_id' => $checkout->reference_number, 'session_type' => 'PAY', 'mode' => 'PAYMENT_LINK',
            'amount' => (float) $payment->amount, 'currency' => 'PHP', 'country' => 'PH', 'capture_method' => 'AUTOMATIC',
            'allow_save_payment_method' => 'DISABLED', 'allowed_payment_channels' => config('xendit.channels'),
            'description' => 'Hanaply service request #'.$booking->request_id,
            'metadata' => ['hanaply_checkout_reference' => $checkout->reference_number]];
        $frontend = rtrim((string) config('xendit.frontend_url'), '/');
        if (filter_var($frontend, FILTER_VALIDATE_URL) && parse_url($frontend, PHP_URL_SCHEME) === 'https') {
            $payload['success_return_url'] = $frontend.'/client/payments?checkout=returned&request_id='.$booking->request_id;
            $payload['cancel_return_url'] = $frontend.'/client/payments?checkout=cancelled&request_id='.$booking->request_id;
        }
        try {
            $response = $this->xendit->client()->post('https://api.xendit.co/sessions', $payload);
        } catch (ConnectionException) {
            abort(502, 'Checkout outcome is unknown. Contact support before starting another payment.');
        }
        if (! $response->successful()) {
            if ($response->clientError() && ! in_array($response->status(), [408, 409, 429], true)) {
                DB::table('payment_checkouts')->where('id', $checkout->id)->where('status', 'creating')->update(['status' => 'failed', 'updated_at' => now()]);
            }
            $code = $response->json('error_code');
            if ($response->status() === 403 && $code === 'REQUEST_FORBIDDEN_ERROR') {
                abort(503, 'The Xendit test key needs payment collection / Payment Sessions write permission. Contact the platform administrator.');
            }
            abort(502, 'Xendit could not create checkout. Check account permissions and reconcile uncertain requests before retrying.');
        }
        $session = $response->json();
        $this->validateSession($checkout, $payment, $session);
        abort_unless(($session['status'] ?? null) === 'ACTIVE' && $this->xendit->checkoutUrl($session['payment_link_url'] ?? null), 502, 'Unexpected Xendit sandbox checkout response. Reconcile before retrying.');
        DB::transaction(function () use ($checkout, $session): void {
            $payment = DB::table('payments')->where('payment_id', $checkout->payment_id)->lockForUpdate()->first();
            DB::table('payment_checkouts')->where('id', $checkout->id)->where('status', 'creating')->update([
                'session_id' => $session['payment_session_id'], 'business_id' => $session['business_id'],
                'checkout_url' => $session['payment_link_url'], 'payment_request_id' => $session['payment_request_id'] ?? null,
                'status' => 'active', 'updated_at' => now()]);
            if (! in_array($payment->payment_status, ['Paid', 'Refunded'], true)) {
                DB::table('payments')->where('payment_id', $payment->payment_id)->update(['payment_status' => 'Processing', 'updated_at' => now()]);
            }
        });

        return $session['payment_link_url'];
    }

    public function refresh(int $paymentId, ?int $actorId = null): string
    {
        $payment = DB::table('payments')->where('payment_id', $paymentId)->first();
        abort_unless($payment, 404);
        if (in_array($payment->payment_status, ['Paid', 'Refunded'], true)) {
            return $payment->payment_status;
        }
        abort_unless($payment->payment_provider === 'Xendit' && $payment->payment_method === 'online', 409, 'This historical payment requires reconciliation with its original provider.');
        $checkout = DB::table('payment_checkouts')->where('payment_id', $paymentId)->where('provider', 'Xendit')->latest('id')->first();
        abort_unless($checkout && $checkout->session_id, 409, 'No verifiable checkout is available. Contact support before another payment.');
        abort_unless($checkout->api_key_fingerprint === $this->xendit->fingerprint(), 409, 'Restore the Xendit test key used to create this checkout before reconciliation.');
        try {
            $response = $this->xendit->client()->get('https://api.xendit.co/sessions/'.rawurlencode($checkout->session_id));
            abort_unless($response->successful(), 502, 'Xendit could not verify this checkout. Payment status is unchanged.');
            $session = $response->json();
            $this->validateSession($checkout, $payment, $session);
            $proof = null;
            if (($session['status'] ?? null) === 'COMPLETED') {
                $providerId = $session['payment_id'] ?? null;
                abort_unless(is_string($providerId) && preg_match('/^py-[a-zA-Z0-9-]{10,100}$/', $providerId), 502, 'Completed checkout is missing payment proof.');
                $result = $this->xendit->client()->withHeaders(['api-version' => '2024-11-11'])
                    ->get('https://api.xendit.co/v3/payments/'.rawurlencode($providerId));
                abort_unless($result->successful(), 502, 'Xendit could not verify the underlying payment. Status is unchanged.');
                $proof = $result->json();
                $this->validatePayment($session, $proof, $payment);
            }
        } catch (ConnectionException) {
            abort(502, 'Xendit could not be reached. Payment status is unchanged.');
        }
        DB::transaction(function () use ($checkout, $session, $proof, $paymentId, $actorId): void {
            $payment = DB::table('payments')->where('payment_id', $paymentId)->lockForUpdate()->first();
            $current = DB::table('payment_checkouts')->where('id', $checkout->id)->lockForUpdate()->first();
            if (in_array($payment->payment_status, ['Paid', 'Refunded'], true)) {
                if ($proof !== null) {
                    abort_unless($current->provider_payment_id === $proof['payment_id'], 409, 'Payment identity mismatch.');
                }

                return;
            }
            if ($proof !== null) {
                $paidAt = $this->paidAt($proof);
                DB::table('payment_checkouts')->where('id', $current->id)->update(['status' => 'paid', 'provider_payment_id' => $proof['payment_id'],
                    'payment_request_id' => $proof['payment_request_id'], 'paid_at' => $paidAt, 'updated_at' => now()]);
                DB::table('payments')->where('payment_id', $paymentId)->update(['payment_status' => 'Paid', 'paid_at' => $paidAt, 'updated_at' => now()]);
                DB::table('payment_transactions')->insert(['payment_id' => $paymentId, 'transaction_reference' => $proof['payment_id'],
                    'transaction_type' => 'payment', 'amount' => $payment->amount, 'transaction_status' => 'Succeeded',
                    'provider_response_reference' => $checkout->session_id, 'recorded_by' => $actorId, 'processed_at' => $paidAt, 'created_at' => now(), 'updated_at' => now()]);
                $job = DB::table('service_requests')->where('request_id', $payment->request_id)->first();
                foreach ([DB::table('client_profiles')->where('client_id', $job->client_id)->value('user_id'), DB::table('worker_profiles')->where('worker_id', $job->worker_id)->value('user_id')] as $recipient) {
                    Notification::create(['user_id' => $recipient, 'notification_type' => 'payment', 'title' => 'Test payment confirmed',
                        'message' => 'Xendit confirmed payment for request #'.$job->request_id.'.', 'related_request_id' => $job->request_id]);
                }
            } elseif (in_array($session['status'], ['EXPIRED', 'CANCELED'], true)) {
                DB::table('payment_checkouts')->where('id', $current->id)->where('status', '!=', 'paid')->update(['status' => 'expired', 'updated_at' => now()]);
                DB::table('payments')->where('payment_id', $paymentId)->update(['payment_status' => 'Pending', 'updated_at' => now()]);
            }
        });

        return DB::table('payments')->where('payment_id', $paymentId)->value('payment_status');
    }

    public function webhook(array $data): void
    {
        $sessionId = $data['payment_session_id'] ?? null;
        $reference = $data['reference_id'] ?? data_get($data, 'metadata.hanaply_checkout_reference');
        $query = DB::table('payment_checkouts')->where('provider', 'Xendit');
        if (is_string($sessionId)) {
            $query->where('session_id', $sessionId);
        } elseif (is_string($reference)) {
            $query->where('reference_number', $reference);
        } else {
            return;
        }
        $checkout = $query->first();
        if ($checkout && $checkout->session_id) {
            $this->refresh($checkout->payment_id);
        }
    }

    private function validateSession(object $checkout, object $payment, mixed $session): void
    {
        abort_unless(is_array($session) && is_string($session['payment_session_id'] ?? null)
            && preg_match('/^ps-[a-zA-Z0-9-]{10,100}$/', $session['payment_session_id'])
            && (! $checkout->session_id || $checkout->session_id === $session['payment_session_id'])
            && ($session['reference_id'] ?? null) === $checkout->reference_number
            && ($session['session_type'] ?? null) === 'PAY' && ($session['mode'] ?? null) === 'PAYMENT_LINK'
            && ($session['currency'] ?? null) === 'PHP' && ($session['country'] ?? null) === 'PH'
            && $this->cents($session['amount'] ?? null) === $this->cents((float) $payment->amount)
            && is_string($session['business_id'] ?? null) && $session['business_id'] !== ''
            && (! $checkout->business_id || $checkout->business_id === $session['business_id'])
            && (! array_key_exists('livemode', $session) || $session['livemode'] === false)
            && in_array($session['status'] ?? null, ['ACTIVE', 'COMPLETED', 'EXPIRED', 'CANCELED'], true), 502, 'Xendit checkout details did not match the saved test payment.');
    }

    private function validatePayment(array $session, mixed $proof, object $payment): void
    {
        abort_unless(is_array($proof) && ($proof['payment_id'] ?? null) === $session['payment_id']
            && ($proof['business_id'] ?? null) === $session['business_id']
            && is_string($session['payment_request_id'] ?? null) && ($proof['payment_request_id'] ?? null) === $session['payment_request_id']
            && ($proof['status'] ?? null) === 'SUCCEEDED' && ($proof['type'] ?? null) === 'PAY'
            && ($proof['currency'] ?? null) === 'PHP' && ($proof['country'] ?? null) === 'PH'
            && (! array_key_exists('livemode', $proof) || $proof['livemode'] === false)
            && $this->cents($proof['request_amount'] ?? null) === $this->cents((float) $payment->amount)
            && is_array($proof['captures'] ?? null) && count($proof['captures']) > 0, 502, 'Xendit payment proof did not match the checkout.');
        $captured = 0;
        foreach ($proof['captures'] as $capture) {
            $amount = $this->cents($capture['capture_amount'] ?? null);
            abort_unless($amount > 0, 502, 'Invalid captured payment amount.');
            $captured += $amount;
        }
        abort_unless($captured === $this->cents((float) $payment->amount), 502, 'Captured amount did not match the booking.');
    }

    private function cents(mixed $amount): int
    {
        return (is_int($amount) || is_float($amount)) && is_finite((float) $amount) && $amount >= 0 ? (int) round($amount * 100) : -1;
    }

    private function paidAt(array $proof): CarbonImmutable
    {
        try {
            $date = CarbonImmutable::parse($proof['captures'][0]['capture_timestamp'] ?? $proof['updated'] ?? 'now');

            return $date->lessThanOrEqualTo(now()->addMinutes(5)) ? $date->utc() : CarbonImmutable::now();
        } catch (\Throwable) {
            return CarbonImmutable::now();
        }
    }
}
