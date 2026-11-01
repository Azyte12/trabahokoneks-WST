<?php

namespace App\Support;

use App\Models\Notification;
use App\Models\User;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

class WorkerPayoutService
{
    public function __construct(private XenditTransfers $transfers, private XenditClient $xendit) {}

    public function eligible(object $payment, object $job): void
    {
        abort_unless($job->status === 'Completed' && $payment->payment_status === 'Paid' && $payment->payment_method === 'online' && in_array($payment->payment_provider, ['PayMongo', 'Xendit'], true) && $payment->currency === 'PHP', 422, 'A completed job with a confirmed online payment is required.');
        $checkout = DB::table('payment_checkouts')->where('provider', $payment->payment_provider)->where('payment_id', $payment->payment_id)->where('status', 'paid')->whereNotNull('provider_payment_id')->first();
        abort_unless($checkout && DB::table('payment_transactions')->where('payment_id', $payment->payment_id)->where('transaction_reference', $checkout->provider_payment_id)->where('transaction_type', 'payment')->where('transaction_status', 'Succeeded')->where('amount', $payment->amount)->exists(), 422, 'The original payment must have a verified provider transaction.');
        abort_if(DB::table('payment_transactions')->where('payment_id', $payment->payment_id)->where('transaction_type', 'refund')->whereIn('transaction_status', ['Pending', 'Processing', 'Succeeded'])->exists(), 409, 'A refund exists for this payment. Resolve it before requesting or sending a payout.');
        abort_if(DB::table('reports')->where('request_id', $job->request_id)->whereIn('report_status', ['Open', 'Under Review'])->exists(), 409, 'Resolve the booking report before requesting or sending a payout.');
        $worker = DB::table('worker_profiles as w')->join('users as u', 'u.user_id', '=', 'w.user_id')->where('w.worker_id', $job->worker_id)->first(['w.verification_status', 'u.account_status']);
        abort_unless($worker && $worker->verification_status === 'Verified' && $worker->account_status === 'active', 422, 'The Worker must have an active, verified profile.');
    }

    public function request(int $paymentId, int $workerId, ?int $expectedAccountRevision = null): object
    {
        return DB::transaction(function () use ($paymentId, $workerId, $expectedAccountRevision): object {
            $payment = DB::table('payments')->where('payment_id', $paymentId)->lockForUpdate()->first();
            abort_unless($payment, 404);
            $job = DB::table('service_requests')->where('request_id', $payment->request_id)->where('worker_id', $workerId)->first();
            abort_unless($job, 404);
            $this->eligible($payment, $job);
            $account = DB::table('worker_payout_accounts')->where('worker_id', $workerId)->lockForUpdate()->first();
            abort_unless($account && $account->verification_status === 'Verified', 422, 'Register your GCash account and have it reviewed before requesting a payout.');
            abort_if($expectedAccountRevision !== null && (int) $account->revision !== $expectedAccountRevision, 409, 'Your receiving account changed. Close and reopen the payout details before confirming.');
            $this->transfers->recipient($account);
            $existing = DB::table('worker_payouts')->where('payment_id', $paymentId)->lockForUpdate()->first();
            if ($existing && ! in_array($existing->status, ['Cancelled', 'Failed'], true)) {
                return $existing;
            }
            $amount = (int) round((float) $payment->amount * 100);
            abort_unless($amount >= 100 && $amount <= 5000000, 422, 'GCash payouts support PHP 1.00 to PHP 50,000.00 per booking.');
            $values = ['worker_id' => $workerId, 'payout_account_id' => $account->id, 'account_revision' => $account->revision,
                'account_name' => $account->account_name, 'account_number' => $account->account_number, 'amount_centavos' => $amount,
                'currency' => 'PHP', 'livemode' => false, 'status' => 'Requested', 'last_error' => null, 'updated_at' => now()];
            if ($existing) {
                DB::table('worker_payouts')->where('id', $existing->id)->update($values);
                $id = $existing->id;
            } else {
                $id = DB::table('worker_payouts')->insertGetId($values + ['payment_id' => $paymentId, 'created_at' => now()]);
            }

            return DB::table('worker_payouts')->find($id);
        });
    }

    public function send(int $payoutId, User $admin, string $reason): object
    {
        $this->transfers->client();
        $record = DB::table('worker_payouts')->find($payoutId);
        abort_unless($record, 404);
        [$payout, $attempt] = DB::transaction(function () use ($record, $admin, $reason): array {
            $payment = DB::table('payments')->where('payment_id', $record->payment_id)->lockForUpdate()->first();
            $job = DB::table('service_requests')->where('request_id', $payment->request_id)->first();
            $account = DB::table('worker_payout_accounts')->where('id', $record->payout_account_id)->lockForUpdate()->first();
            $payout = DB::table('worker_payouts')->where('id', $record->id)->lockForUpdate()->first();
            abort_unless(in_array($payout->status, ['Requested', 'Failed'], true), 409, 'This payout is already sent, in progress, or requires reconciliation.');
            abort_unless($account && $account->verification_status === 'Verified' && (int) $account->revision === (int) $payout->account_revision && $account->account_name === $payout->account_name && Crypt::decryptString($account->account_number) === Crypt::decryptString($payout->account_number), 409, 'The receiving account changed. Cancel this request and have the Worker request it again after review.');
            $this->eligible($payment, $job);
            abort_unless(! $payout->livemode && (int) $payout->amount_centavos === (int) round((float) $payment->amount * 100) && (int) $payout->amount_centavos >= 100 && (int) $payout->amount_centavos <= 5000000, 422, 'Payout amount or environment does not match the original payment.');
            $previous = DB::table('worker_payout_attempts')->where('payout_id', $payout->id)->latest('attempt_number')->first();
            abort_if($previous && $previous->status !== 'Failed', 409, 'The previous transfer has not been verified as failed. Reconcile it before sending again.');
            $number = (int) $payout->attempt_count + 1;
            $recipient = $this->transfers->recipient($account);
            $id = DB::table('worker_payout_attempts')->insertGetId(['payout_id' => $payout->id, 'attempt_number' => $number,
                'reference_number' => 'HANP'.$payout->id.'A'.$number.'R'.Str::random(20), 'source_name' => 'Xendit sandbox balance',
                'source_number' => Crypt::encryptString(''), 'status' => 'Creating', 'initiated_by' => $admin->user_id,
                'provider' => 'Xendit', 'api_key_fingerprint' => $this->xendit->fingerprint(),
                'recipient_snapshot' => Crypt::encryptString(json_encode($recipient, JSON_THROW_ON_ERROR)),
                'destination_name' => $payout->account_name, 'destination_number' => $payout->account_number, 'amount_centavos' => $payout->amount_centavos,
                'reason' => $reason, 'created_at' => now(), 'updated_at' => now()]);
            DB::table('worker_payouts')->where('id', $payout->id)->update(['status' => 'Sending', 'attempt_count' => $number, 'last_error' => null, 'updated_at' => now()]);
            $this->audit($admin->user_id, 'payout_send', $payout->id, 'Sandbox transfer attempt '.$number.'; '.$reason);

            return [$payout, DB::table('worker_payout_attempts')->find($id)];
        });
        try {
            $response = $this->transfers->create($payout, $attempt);
        } catch (ConnectionException) {
            $this->unknown($attempt->id);
            abort(502, 'Transfer outcome is unknown. Do not send again; reconcile the existing attempt.');
        }
        if (! $response->successful()) {
            $code = $response->json('error_code');
            $duplicate = $code === 'DUPLICATE_ERROR';
            if ($response->clientError() && ! in_array($response->status(), [408, 409, 429], true) && ! $duplicate) {
                $this->reject($attempt->id, is_string($code) && preg_match('/^[a-zA-Z0-9_]{1,100}$/', $code) ? $code : 'provider_rejected');
                abort(422, 'Xendit rejected the transfer. Check the recipient details, sandbox balance, and API permissions before retrying.');
            }
            $this->unknown($attempt->id);
            abort(502, 'Transfer outcome is unknown. Reconcile before another attempt.');
        }
        $transferId = $response->json('payout_id');
        if (is_string($transferId) && preg_match('/^po-[a-fA-F0-9-]{36}$/', $transferId)) {
            DB::table('worker_payout_attempts')->where('id', $attempt->id)->update(['transfer_id' => $transferId, 'updated_at' => now()]);
        }
        try {
            $this->applyTransfer($attempt->id, $response->json());
        } catch (Throwable $exception) {
            $this->unknown($attempt->id);
            throw $exception;
        }

        return DB::table('worker_payouts')->find($payout->id);
    }

    public function refresh(int $payoutId, ?string $transferId = null): object
    {
        $payout = DB::table('worker_payouts')->find($payoutId);
        abort_unless($payout, 404);
        $attempt = DB::table('worker_payout_attempts')->where('payout_id', $payoutId)->latest('attempt_number')->first();
        abort_unless($attempt, 422, 'No transfer has been initiated.');
        abort_unless($attempt->provider === 'Xendit', 409, 'This historical payout requires reconciliation with its original provider.');
        abort_unless($attempt->api_key_fingerprint === $this->xendit->fingerprint(), 409, 'Restore the original Xendit test key before reconciling this payout.');
        $id = $attempt->transfer_id ?: $transferId;
        abort_unless($id, 409, 'The outcome is unknown. Locate the existing payout in Xendit using its reference and provide its payout ID. Do not send another payout.');
        try {
            $response = $this->transfers->retrieve($id);
        } catch (ConnectionException) {
            abort(502, 'Xendit could not be reached. Payout status is unchanged.');
        }
        abort_unless($response->successful(), 502, 'Xendit could not verify this transfer. Do not send another payout.');
        abort_unless($response->json('payout_id') === $id, 502, 'Xendit returned a different payout identifier.');
        $this->applyTransfer($attempt->id, $response->json());

        return DB::table('worker_payouts')->find($payoutId);
    }

    public function webhook(array $resource): void
    {
        $transferId = $resource['payout_id'] ?? null;
        $reference = $resource['reference_id'] ?? null;
        if (! is_string($transferId) || ! preg_match('/^po-[a-fA-F0-9-]{36}$/', $transferId)) {
            return;
        }
        $attempt = DB::table('worker_payout_attempts')->where('provider', 'Xendit')->where('transfer_id', $transferId)->first();
        if (! $attempt && is_string($reference)) {
            $attempt = DB::table('worker_payout_attempts')->where('provider', 'Xendit')->where('reference_number', $reference)->first();
        }
        if ($attempt) {
            $latest = DB::table('worker_payout_attempts')->where('payout_id', $attempt->payout_id)->latest('attempt_number')->value('id');
            if ((int) $latest === (int) $attempt->id) {
                $this->refresh($attempt->payout_id, $transferId);
            }
        }
    }

    private function applyTransfer(int $attemptId, mixed $transfer): void
    {
        abort_unless(is_array($transfer), 502, 'Invalid Xendit payout response. Reconciliation is required.');
        DB::transaction(function () use ($attemptId, $transfer): void {
            $initial = DB::table('worker_payout_attempts')->find($attemptId);
            $payout = DB::table('worker_payouts')->where('id', $initial->payout_id)->lockForUpdate()->first();
            $attempt = DB::table('worker_payout_attempts')->where('id', $attemptId)->lockForUpdate()->first();
            $recipient = json_decode(Crypt::decryptString($attempt->recipient_snapshot), true, flags: JSON_THROW_ON_ERROR);
            $sameName = fn (mixed $first, string $second): bool => is_string($first) && mb_strtolower(trim(preg_replace('/\s+/', ' ', $first))) === mb_strtolower(trim(preg_replace('/\s+/', ' ', $second)));
            $states = ['ACCEPTED' => 'Pending', 'PENDING_COMPLIANCE_ASSESSMENT' => 'Pending', 'ROUTING' => 'Pending',
                'REQUESTED' => 'Pending', 'READY' => 'Pending', 'LOCKED' => 'Pending',
                'FAILED' => 'Failed', 'REJECTED' => 'Failed', 'EXPIRED' => 'Failed', 'CANCELLED' => 'Failed',
                'SUCCEEDED' => 'Succeeded', 'REVERSED' => 'Reversed'];
            $valid = $attempt->provider === 'Xendit' && ! $payout->livemode
                && $attempt->api_key_fingerprint === $this->xendit->fingerprint()
                && (! array_key_exists('livemode', $transfer) || $transfer['livemode'] === false)
                && is_string($transfer['payout_id'] ?? null) && preg_match('/^po-[a-fA-F0-9-]{36}$/', $transfer['payout_id'])
                && (! $attempt->transfer_id || $attempt->transfer_id === $transfer['payout_id'])
                && ($transfer['reference_id'] ?? null) === $attempt->reference_number
                && is_string($transfer['business_id'] ?? null) && $transfer['business_id'] !== ''
                && (! $attempt->business_id || $attempt->business_id === $transfer['business_id'])
                && ($transfer['source_currency'] ?? null) === 'PHP' && ($transfer['destination_currency'] ?? null) === 'PHP'
                && is_int($transfer['destination_amount'] ?? null) && $transfer['destination_amount'] === (int) $attempt->amount_centavos
                && (! array_key_exists('source_amount', $transfer) || (is_int($transfer['source_amount']) && $transfer['source_amount'] === (int) $attempt->amount_centavos))
                && data_get($transfer, 'recipient.account_details.currency') === 'PHP'
                && data_get($transfer, 'recipient.account_details.account_country') === 'PH'
                && data_get($transfer, 'recipient.account_details.routing_type_1') === 'WALLET'
                && data_get($transfer, 'recipient.account_details.routing_value_1') === 'PH_GCASH'
                && data_get($transfer, 'recipient.account_details.account_number') === Crypt::decryptString($attempt->destination_number)
                && $sameName(data_get($transfer, 'recipient.account_details.account_holder_name'), $attempt->destination_name)
                && $sameName(data_get($transfer, 'recipient.given_name'), $recipient['given_name'])
                && $sameName(data_get($transfer, 'recipient.surname'), $recipient['surname'])
                && data_get($transfer, 'recipient.address.country') === 'PH'
                && data_get($transfer, 'recipient.address.street_line_1') === $recipient['address']['street_line_1']
                && data_get($transfer, 'recipient.address.city') === $recipient['address']['city']
                && isset($states[$transfer['status'] ?? '']);
            abort_unless($valid, 502, 'Xendit payout details did not match the saved transfer. Reconcile before sending again.');
            $status = $states[$transfer['status']];
            if (in_array($attempt->status, ['Succeeded', 'Failed', 'Reversed'], true) && $status === 'Pending') {
                return;
            }
            if ($attempt->status === 'Reversed' && $status === 'Succeeded') {
                return;
            }
            abort_if(in_array($attempt->status, ['Succeeded', 'Failed', 'Reversed'], true)
                && $attempt->status !== $status && ! ($attempt->status === 'Succeeded' && $status === 'Reversed'),
                409, 'Xendit returned a conflicting final payout status. Contact support.');
            if ($attempt->status === $status && $attempt->transfer_id) {
                return;
            }
            DB::table('worker_payout_attempts')->where('id', $attemptId)->update(['transfer_id' => $transfer['payout_id'],
                'business_id' => $transfer['business_id'], 'status' => $status,
                'provider_reference' => is_string($transfer['processor_reference'] ?? null) ? Str::limit($transfer['processor_reference'], 150, '') : null,
                'error_code' => is_string($transfer['failure_code'] ?? null) ? Str::limit($transfer['failure_code'], 100, '') : null,
                'processed_at' => $status === 'Pending' ? null : now(), 'updated_at' => now()]);
            $latest = DB::table('worker_payout_attempts')->where('payout_id', $payout->id)->latest('attempt_number')->value('id');
            if ((int) $latest !== $attemptId) {
                return;
            }
            $newStatus = $status === 'Pending' ? 'Processing' : $status;
            $changed = $payout->status !== $newStatus;
            DB::table('worker_payouts')->where('id', $payout->id)->update(['status' => $newStatus,
                'received_at' => $status === 'Succeeded' ? now() : null,
                'last_error' => in_array($status, ['Failed', 'Reversed'], true) ? 'Xendit confirmed the payout was '.strtolower($status).'. Review its provider reference before any further action.' : null,
                'updated_at' => now()]);
            if ($changed && $status !== 'Pending') {
                $userId = DB::table('worker_profiles')->where('worker_id', $payout->worker_id)->value('user_id');
                Notification::create(['user_id' => $userId, 'notification_type' => 'payout',
                    'title' => $status === 'Succeeded' ? 'Sandbox payout received' : 'Sandbox payout '.strtolower($status),
                    'message' => $status === 'Succeeded' ? 'Xendit confirmed the test payout to your GCash receiving account. No real funds moved.' : 'Xendit reported the sandbox payout as '.strtolower($status).'. Your Client payment remains recorded.',
                    'related_request_id' => DB::table('payments')->where('payment_id', $payout->payment_id)->value('request_id')]);
                $this->audit($attempt->initiated_by, 'payout_'.strtolower($status), $payout->id, 'Provider-verified sandbox payout '.$transfer['payout_id']);
            }
        });
    }

    private function unknown(int $attemptId): void
    {
        DB::transaction(function () use ($attemptId): void {
            $attempt = DB::table('worker_payout_attempts')->find($attemptId);
            DB::table('worker_payout_attempts')->where('id', $attemptId)->whereIn('status', ['Creating', 'Unknown'])->update(['status' => 'Unknown', 'updated_at' => now()]);
            DB::table('worker_payouts')->where('id', $attempt->payout_id)->whereIn('status', ['Sending', 'Reconciliation Required'])->update(['status' => 'Reconciliation Required', 'last_error' => 'Transfer outcome is unknown. Reconcile the existing attempt before retrying.', 'updated_at' => now()]);
        });
    }

    private function reject(int $attemptId, string $code): void
    {
        DB::transaction(function () use ($attemptId, $code): void {
            $attempt = DB::table('worker_payout_attempts')->find($attemptId);
            DB::table('worker_payout_attempts')->where('id', $attemptId)->where('status', 'Creating')->update(['status' => 'Failed', 'error_code' => $code, 'processed_at' => now(), 'updated_at' => now()]);
            DB::table('worker_payouts')->where('id', $attempt->payout_id)->where('status', 'Sending')->update(['status' => 'Failed', 'last_error' => 'Xendit rejected the transfer. Check recipient details, sandbox balance, and API permissions.', 'updated_at' => now()]);
        });
    }

    public function audit(?int $adminId, string $action, int $id, string $description, string $targetType = 'worker_payout'): void
    {
        if ($adminId) {
            DB::table('audit_logs')->insert(['admin_id' => $adminId, 'action_type' => $action, 'target_type' => $targetType, 'target_id' => $id, 'description' => $description, 'created_at' => now()]);
        }
    }
}
