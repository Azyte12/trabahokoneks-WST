<?php

namespace App\Support;

use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class MobilePushRegistry
{
    public function ready(): bool
    {
        return config('mobile-push.enabled') && is_string(config('mobile-push.project_id')) && Str::isUuid(config('mobile-push.project_id'));
    }

    public function inspect(array $data): ?object
    {
        $device = DB::table('mobile_push_devices')->where('installation_id', $data['installation_id'])->first();
        abort_if($device && ! hash_equals($device->installation_secret_hash, hash('sha256', $data['installation_secret'])), 409, 'Device registration changed. Retry enabling notifications.');

        return $device;
    }

    public function register(User $actor, array $data): object
    {
        abort_unless($this->ready(), 503, 'Device notifications are not configured yet. Alerts are still available.');
        abort_unless($data['project_id'] === config('mobile-push.project_id'), 422, 'This Android build is not connected to device notifications.');

        return Cache::lock('mobile-push-installation:'.$data['installation_id'], 15)->block(5, fn () => DB::transaction(function () use ($actor, $data): object {
            $user = User::whereKey($actor->user_id)->lockForUpdate()->firstOrFail();
            abort_unless($user->account_status === 'active' && $user->api_token_version === $actor->api_token_version, 401);
            $device = DB::table('mobile_push_devices')->where('installation_id', $data['installation_id'])->lockForUpdate()->first();
            abort_if($device && ! hash_equals($device->installation_secret_hash, hash('sha256', $data['installation_secret'])), 409, 'Device registration changed. Retry enabling notifications.');
            abort_unless(($device->binding_id ?? null) === $data['expected_binding_id'], 409, 'Device registration changed. Retry enabling notifications.');
            abort_if(DB::table('mobile_push_revocations')->where('installation_id', $data['installation_id'])->where('binding_id', $data['registration_id'])
                ->where('installation_secret_hash', hash('sha256', $data['installation_secret']))->exists(), 409, 'Device registration was cancelled. Retry enabling notifications.');
            abort_if(DB::table('mobile_push_devices')->where('binding_id', $data['registration_id'])->exists(), 409, 'Device registration changed. Retry enabling notifications.');
            $hash = hash('sha256', $data['expo_push_token']);
            $other = DB::table('mobile_push_devices')->where('token_hash', $hash)->when($device, fn ($query) => $query->where('id', '!=', $device->id))->lockForUpdate()->first();
            abort_if($other && ((int) $other->user_id !== $user->user_id || $other->enabled), 409, 'This notification token is already registered on another installation.');
            if ($other) {
                DB::table('mobile_push_devices')->where('id', $other->id)->delete();
            }
            $same = $device && $device->enabled && (int) $device->user_id === $user->user_id && (int) $device->auth_version === $user->api_token_version
                && $device->project_id === $data['project_id'];
            $values = ['user_id' => $user->user_id, 'project_id' => $data['project_id'], 'expo_token' => Crypt::encryptString($data['expo_push_token']), 'token_hash' => $hash,
                'auth_version' => $user->api_token_version, 'enabled' => true, 'last_seen_at' => now(), 'updated_at' => now(),
                'binding_id' => $same && ! ($data['force_new_binding'] ?? false) ? $device->binding_id : $data['registration_id'],
                'baseline_notification_id' => $same ? $device->baseline_notification_id : (int) DB::table('notifications')->max('notification_id')];
            if ($device) {
                if (! $same || ($data['force_new_binding'] ?? false)) {
                    $this->cancel($device->id);
                }
                DB::table('mobile_push_devices')->where('id', $device->id)->update($values);
                $id = $device->id;
            } else {
                $id = DB::table('mobile_push_devices')->insertGetId($values + ['installation_id' => $data['installation_id'], 'installation_secret_hash' => hash('sha256', $data['installation_secret']), 'created_at' => now()]);
            }

            return DB::table('mobile_push_devices')->find($id);
        }));
    }

    public function disable(array $data): void
    {
        Cache::lock('mobile-push-installation:'.$data['installation_id'], 15)->block(5, fn () => DB::transaction(function () use ($data): void {
            $device = DB::table('mobile_push_devices')->where('installation_id', $data['installation_id'])->lockForUpdate()->first();
            $hash = hash('sha256', $data['installation_secret']);
            if ($device && ! hash_equals($device->installation_secret_hash, $hash)) {
                return;
            }
            foreach ($data['binding_ids'] as $binding) {
                DB::table('mobile_push_revocations')->insertOrIgnore(['installation_id' => $data['installation_id'], 'binding_id' => $binding, 'installation_secret_hash' => $hash, 'created_at' => now()]);
            }
            if (! $device || ! in_array($device->binding_id, $data['binding_ids'], true)) {
                return;
            }
            DB::table('mobile_push_devices')->where('id', $device->id)->update(['enabled' => false, 'binding_id' => (string) Str::uuid(), 'updated_at' => now()]);
            $this->cancel($device->id);
        }));
    }

    public function cancel(int $deviceId): void
    {
        DB::table('mobile_push_deliveries')->where('device_id', $deviceId)->whereIn('status', ['Pending', 'Claimed', 'Ticketed'])
            ->update(['status' => 'Cancelled', 'updated_at' => now()]);
    }
}
