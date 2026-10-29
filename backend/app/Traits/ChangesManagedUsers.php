<?php

namespace App\Traits;

use App\Models\Notification;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Hash;

trait ChangesManagedUsers
{
    /** @param array<string, mixed> $attributes */
    protected function changeManagedUser(User $actor, User $target, array $attributes, string $reason, bool $replace): User
    {
        return DB::transaction(function () use ($actor, $target, $attributes, $reason, $replace): User {
            $user = User::query()->lockForUpdate()->findOrFail($target->user_id);
            Gate::forUser($actor)->authorize($replace ? 'replace' : 'update', $user);
            $oldName = $user->full_name;
            $oldStatus = $user->account_status;
            $password = $attributes['password'] ?? null;
            unset($attributes['password']);
            $user->fill($attributes);
            $credentialsChanged = $user->isDirty('email');
            if ($credentialsChanged) {
                $user->email_verified_at = null;
            }
            if ($password !== null && ! Hash::check($password, $user->password_hash)) {
                $user->password_hash = Hash::make($password);
                $credentialsChanged = true;
            }
            $revoke = $credentialsChanged || $user->isDirty('account_status');
            if ($revoke) {
                $user->forceFill(['api_token_version' => (int) $user->api_token_version + 1, 'remember_token' => null]);
            }
            if (! $user->isDirty()) {
                return $user;
            }
            $user->save();
            if ($revoke) {
                DB::table('sessions')->where('user_id', $user->user_id)->delete();
            }
            if ($user->role === 'worker') {
                $worker = $user->workerProfile()->firstOrCreate([], ['verification_status' => 'Pending', 'is_available' => false]);
                $worker = $user->workerProfile()->lockForUpdate()->firstOrFail();
                if ($oldName !== $user->full_name) {
                    $worker->verification_status = 'Pending';
                    $worker->is_available = false;
                }
                if ($user->account_status !== 'active') {
                    $worker->is_available = false;
                }
                $worker->save();
            }
            if ($oldStatus !== $user->account_status) {
                Notification::create(['user_id' => $user->user_id, 'notification_type' => 'account', 'title' => 'Account status updated',
                    'message' => $user->account_status.': '.$reason]);
            }
            $this->auditManagedUser($actor, $user, $replace ? 'Replaced' : 'Updated', $reason);

            return $user;
        });
    }

    protected function auditManagedUser(User $actor, User $target, string $action, string $reason): void
    {
        DB::table('audit_logs')->insert(['admin_id' => $actor->user_id, 'action_type' => 'user_management', 'target_type' => 'user',
            'target_id' => $target->user_id, 'description' => $action.' '.$target->full_name.'; '.$reason, 'created_at' => now()]);
    }

    protected function userHasRecords(User $user): bool
    {
        foreach (['notifications' => ['user_id'], 'saved_workers' => ['user_id'], 'booking_messages' => ['sender_id'],
            'reports' => ['reported_by', 'reported_user_id', 'resolved_by'], 'audit_logs' => ['admin_id'],
            'ranking_settings' => ['updated_by'], 'payment_transactions' => ['recorded_by'],
            'worker_documents' => ['reviewed_by'], 'service_request_status_logs' => ['changed_by']] as $table => $columns) {
            foreach ($columns as $column) {
                if (DB::table($table)->where($column, $user->user_id)->exists()) {
                    return true;
                }
            }
        }
        $client = $user->clientProfile()->lockForUpdate()->first();
        if ($client && (trim((string) $client->address_barangay) !== '' || $client->default_latitude !== null || $client->default_longitude !== null
            || $client->serviceLocations()->exists() || $client->serviceRequests()->exists() || $client->reviews()->exists())) {
            return true;
        }
        $worker = $user->workerProfile()->lockForUpdate()->first();
        if ($worker && ($worker->verification_status !== 'Pending' || $worker->is_available || trim((string) $worker->bio) !== ''
            || (float) $worker->base_rate !== 0.0 || (float) $worker->operating_radius_km !== 10.0 || $worker->years_experience !== null
            || $worker->latitude !== null || $worker->longitude !== null || $worker->workerSkills()->exists() || $worker->documents()->exists()
            || $worker->availabilitySchedules()->exists() || $worker->serviceRequests()->exists() || $worker->reviews()->exists()
            || DB::table('saved_workers')->where('worker_id', $worker->worker_id)->exists())) {
            return true;
        }

        return false;
    }
}
