<?php

namespace App\Support;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

class MobilePushDelivery
{
    public function __construct(private MobilePushRegistry $devices) {}

    private function current(object $delivery): ?object
    {
        return DB::table('mobile_push_devices as d')->join('users as u', 'u.user_id', '=', 'd.user_id')
            ->join('notifications as n', 'n.notification_id', '=', DB::raw((string) (int) $delivery->notification_id))
            ->where('d.id', $delivery->device_id)->where('d.binding_id', $delivery->binding_id)->where('d.user_id', $delivery->user_id)
            ->where('d.enabled', true)->where('u.account_status', 'active')->whereIn('u.role', ['client', 'worker'])
            ->whereColumn('d.auth_version', 'u.api_token_version')->whereColumn('n.user_id', 'd.user_id')->where('n.is_read', false)
            ->where('d.project_id', config('mobile-push.project_id'))->select('d.*')->first();
    }

    public function prepare(): void
    {
        DB::table('mobile_push_devices as d')->join('users as u', 'u.user_id', '=', 'd.user_id')->where('d.enabled', true)
            ->where('u.account_status', 'active')->whereIn('u.role', ['client', 'worker'])->whereColumn('d.auth_version', 'u.api_token_version')
            ->where('d.project_id', config('mobile-push.project_id'))->select('d.*')->orderBy('d.id')->chunkById(100, function ($devices): void {
                foreach ($devices as $device) {
                    $ids = DB::table('notifications as n')->where('n.user_id', $device->user_id)->where('n.is_read', false)
                        ->where('n.notification_id', '>', $device->baseline_notification_id)->where('n.created_at', '>=', now()->subDay())
                        ->whereNotExists(function ($query) use ($device): void {
                            $query->selectRaw('1')->from('mobile_push_deliveries as p')->whereColumn('p.notification_id', 'n.notification_id')
                                ->where('p.device_id', $device->id)->where('p.binding_id', $device->binding_id);
                        })->orderBy('n.notification_id')->limit(100)->pluck('n.notification_id');
                    foreach ($ids as $id) {
                        DB::table('mobile_push_deliveries')->insertOrIgnore(['device_id' => $device->id, 'notification_id' => $id, 'user_id' => $device->user_id,
                            'binding_id' => $device->binding_id, 'status' => 'Pending', 'available_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
                    }
                }
            }, 'd.id', 'id');
    }

    private function client(): PendingRequest
    {
        $request = Http::acceptJson()->asJson()->connectTimeout(3)->timeout(8);
        $token = config('mobile-push.access_token');

        return is_string($token) && $token !== '' ? $request->withToken($token) : $request;
    }

    private function state(int $id, string $status, ?string $error = null, array $values = []): void
    {
        DB::table('mobile_push_deliveries')->where('id', $id)->whereIn('status', ['Claimed', 'Ticketed'])
            ->update($values + ['status' => $status, 'last_error' => $error, 'updated_at' => now()]);
    }

    private function reject(object $delivery, string $code): void
    {
        $known = ['DeviceNotRegistered', 'MessageTooBig', 'MessageRateExceeded', 'MismatchSenderId', 'InvalidCredentials', 'UNAUTHORIZED'];
        $code = in_array($code, $known, true) ? $code : 'ProviderError';
        $this->state($delivery->id, 'Failed', $code);
        if ($code === 'DeviceNotRegistered') {
            DB::table('mobile_push_devices')->where('id', $delivery->device_id)->where('binding_id', $delivery->binding_id)->update(['enabled' => false, 'updated_at' => now()]);
            DB::table('mobile_push_deliveries')->where('device_id', $delivery->device_id)->where('binding_id', $delivery->binding_id)->where('status', 'Pending')->update(['status' => 'Cancelled', 'updated_at' => now()]);
        }
    }

    private function send(int $id): void
    {
        $delivery = DB::transaction(function () use ($id): ?object {
            $row = DB::table('mobile_push_deliveries')->where('id', $id)->where('status', 'Pending')->lockForUpdate()->first();
            if (! $row || $row->available_at > now()->toDateTimeString()) {
                return null;
            }
            if (! $this->current($row)) {
                DB::table('mobile_push_deliveries')->where('id', $id)->update(['status' => 'Cancelled', 'updated_at' => now()]);

                return null;
            }
            DB::table('mobile_push_deliveries')->where('id', $id)->update(['status' => 'Claimed', 'attempts' => $row->attempts + 1, 'claimed_at' => now(), 'updated_at' => now()]);
            $row->attempts++;

            return $row;
        });
        if (! $delivery) {
            return;
        }
        $device = $this->current($delivery);
        if (! $device) {
            $this->state($id, 'Cancelled');

            return;
        }
        try {
            $response = $this->client()->post('https://exp.host/--/api/v2/push/send', [
                'to' => Crypt::decryptString($device->expo_token), 'title' => 'Hanaply', 'body' => 'You have an update. Open Hanaply to view it.',
                'sound' => 'default', 'channelId' => 'hanaply-updates', 'ttl' => 3600,
                'data' => ['kind' => 'hanaply_notification', 'version' => 1, 'notification_id' => (int) $delivery->notification_id, 'user_id' => (int) $delivery->user_id, 'binding_id' => $delivery->binding_id],
            ]);
        } catch (ConnectionException) {
            $this->state($id, 'Uncertain', 'ConnectionOutcomeUnknown');

            return;
        }
        if ($response->status() === 429 && $delivery->attempts < 3) {
            $this->state($id, 'Pending', 'RateLimited', ['available_at' => now()->addSeconds(30 * $delivery->attempts)]);

            return;
        }
        if (! $response->successful()) {
            $this->state($id, $response->serverError() ? 'Uncertain' : 'Failed', 'ProviderHttpError');

            return;
        }
        $ticket = $response->json('data');
        if (is_array($ticket) && array_is_list($ticket)) {
            $ticket = count($ticket) === 1 ? $ticket[0] : null;
        }
        if (is_array($ticket) && ($ticket['status'] ?? null) === 'error') {
            $this->reject($delivery, (string) data_get($ticket, 'details.error', 'ProviderError'));
        } elseif (is_array($ticket) && ($ticket['status'] ?? null) === 'ok' && is_string($ticket['id'] ?? null) && Str::isUuid($ticket['id'])) {
            if (DB::table('mobile_push_deliveries')->where('ticket_id', $ticket['id'])->where('id', '!=', $id)->exists()) {
                $this->state($id, 'Uncertain', 'DuplicateTicket');
            } else {
                $this->state($id, 'Ticketed', values: ['ticket_id' => $ticket['id'], 'receipt_due_at' => now()->addMinutes(15)]);
            }
        } else {
            $this->state($id, 'Uncertain', 'InvalidTicket');
        }
    }

    private function receipts(): void
    {
        $rows = DB::table('mobile_push_deliveries')->where('status', 'Ticketed')->where('receipt_due_at', '<=', now())->whereNotNull('ticket_id')->orderBy('id')->limit(100)->get();
        if ($rows->isEmpty()) {
            return;
        }
        try {
            $response = $this->client()->post('https://exp.host/--/api/v2/push/getReceipts', ['ids' => $rows->pluck('ticket_id')->all()]);
        } catch (ConnectionException) {
            return;
        }
        if (! $response->successful()) {
            return;
        }
        foreach ($rows as $row) {
            $receipt = $response->json('data.'.$row->ticket_id);
            if (($receipt['status'] ?? null) === 'ok') {
                $this->state($row->id, 'Confirmed');
            } elseif (($receipt['status'] ?? null) === 'error') {
                $this->reject($row, (string) data_get($receipt, 'details.error', 'ProviderError'));
            } elseif ($row->claimed_at < now()->subDay()->toDateTimeString()) {
                $this->state($row->id, 'Uncertain', 'ReceiptUnavailable');
            } else {
                $this->state($row->id, 'Ticketed', values: ['receipt_due_at' => now()->addMinutes(5)]);
            }
        }
    }

    public function run(int $limit = 25): bool
    {
        if (! $this->devices->ready()) {
            return false;
        }
        DB::table('mobile_push_deliveries')->where('status', 'Claimed')->where('claimed_at', '<', now()->subMinutes(2))->update(['status' => 'Uncertain', 'last_error' => 'WorkerInterrupted', 'updated_at' => now()]);
        $this->prepare();
        $start = microtime(true);
        $this->receipts();
        foreach (DB::table('mobile_push_deliveries')->where('status', 'Pending')->where('available_at', '<=', now())->orderBy('id')->limit($limit)->pluck('id') as $id) {
            if (microtime(true) - $start > 45) {
                break;
            }
            $this->send($id);
        }

        return true;
    }
}
