<?php

namespace App\Support;

use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Crypt;

class XenditTransfers
{
    public function __construct(private XenditClient $xendit) {}

    public function readiness(): array
    {
        return ['provider' => 'Xendit', 'test_mode' => $this->xendit->configured(),
            'enabled' => (bool) config('xendit.payouts.enabled'),
            'ready' => $this->xendit->configured() && config('xendit.payouts.enabled')];
    }

    public function client(): PendingRequest
    {
        abort_unless($this->readiness()['ready'], 503, 'Configure a Xendit development secret key and enable sandbox payouts. Live transfers are disabled.');

        return $this->xendit->client()->withHeaders(['api-version' => '2025-09-01']);
    }

    public function recipient(object $account): array
    {
        $names = preg_split('/\s+/', trim($account->account_name), 2);
        abort_unless(count($names) === 2 && filled($account->street_line_1) && filled($account->city), 422, 'Complete the receiving account holder name and address, then request Admin review.');

        return ['type' => 'INDIVIDUAL', 'given_name' => $names[0], 'surname' => $names[1], 'relationship' => 'SUPPLIER',
            'address' => ['country' => 'PH', 'street_line_1' => $account->street_line_1, 'city' => $account->city],
            'account_details' => ['currency' => 'PHP', 'account_country' => 'PH', 'account_holder_name' => $account->account_name,
                'account_number' => Crypt::decryptString($account->account_number), 'routing_type_1' => 'WALLET', 'routing_value_1' => 'PH_GCASH']];
    }

    public function create(object $payout, object $attempt): Response
    {
        abort_unless($attempt->provider === 'Xendit' && $attempt->api_key_fingerprint === $this->xendit->fingerprint(), 409, 'Restore the original Xendit test key before reconciling this payout.');

        return $this->client()->withHeaders(['idempotency-key' => $attempt->reference_number])->post('https://api.xendit.co/v3/payouts', [
            'reference_id' => $attempt->reference_number,
            'recipient' => json_decode(Crypt::decryptString($attempt->recipient_snapshot), true, flags: JSON_THROW_ON_ERROR),
            'payout_details' => ['source_currency' => 'PHP', 'source_amount' => (int) $attempt->amount_centavos, 'destination_currency' => 'PHP'],
            'source_of_fund' => 'BUSINESS_REVENUE', 'purpose_code' => 'OTHER', 'description' => 'Hanaply worker payout '.$payout->id,
        ]);
    }

    public function retrieve(string $id): Response
    {
        abort_unless(preg_match('/^po-[a-fA-F0-9-]{36}$/', $id), 422, 'Invalid Xendit payout identifier.');

        return $this->client()->get('https://api.xendit.co/v3/payouts/'.rawurlencode($id));
    }
}
