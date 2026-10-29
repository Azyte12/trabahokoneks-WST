<?php

namespace App\Traits;

use App\Models\User;
use App\Models\WorkerProfile;
use App\Models\WorkerSkill;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

trait ChangesWorkerSkills
{
    /** @param array<string, mixed> $attributes */
    protected function createWorkerSkill(User $actor, int $workerId, array $attributes, ?string $reason): WorkerSkill
    {
        return DB::transaction(function () use ($actor, $workerId, $attributes, $reason): WorkerSkill {
            $worker = WorkerProfile::query()->lockForUpdate()->findOrFail($workerId);
            Gate::forUser($actor)->authorize('create', [WorkerSkill::class, $worker]);
            $skill = $worker->workerSkills()->create($attributes);
            $this->skillChanged($actor, $worker, $skill, 'Created', $reason);

            return $skill;
        });
    }

    /** @param array<string, mixed> $attributes */
    protected function updateWorkerSkill(User $actor, WorkerSkill $skill, array $attributes, ?string $reason, string $ability = 'update'): WorkerSkill
    {
        return DB::transaction(function () use ($actor, $skill, $attributes, $reason, $ability): WorkerSkill {
            $worker = WorkerProfile::query()->lockForUpdate()->findOrFail($skill->worker_id);
            $current = $worker->workerSkills()->lockForUpdate()->findOrFail($skill->worker_skill_id);
            Gate::forUser($actor)->authorize($ability, $current);
            $current->fill($attributes);
            if ($current->isDirty()) {
                $current->save();
                $this->skillChanged($actor, $worker, $current, $ability === 'replace' ? 'Replaced' : 'Updated', $reason);
            }

            return $current;
        });
    }

    protected function deleteWorkerSkill(User $actor, WorkerSkill $skill, ?string $reason): void
    {
        DB::transaction(function () use ($actor, $skill, $reason): void {
            $worker = WorkerProfile::query()->lockForUpdate()->findOrFail($skill->worker_id);
            $current = $worker->workerSkills()->lockForUpdate()->findOrFail($skill->worker_skill_id);
            Gate::forUser($actor)->authorize('delete', $current);
            $current->delete();
            $this->skillChanged($actor, $worker, $current, 'Deleted', $reason);
        });
    }

    private function skillChanged(User $actor, WorkerProfile $worker, WorkerSkill $skill, string $action, ?string $reason): void
    {
        $worker->update(['verification_status' => 'Pending', 'is_available' => false]);
        if ($actor->role === 'admin') {
            DB::table('audit_logs')->insert(['admin_id' => $actor->user_id, 'action_type' => 'worker_skill', 'target_type' => 'worker_skill',
                'target_id' => $skill->worker_skill_id, 'description' => $action.' skill for Worker #'.$worker->worker_id.'; '.$reason, 'created_at' => now()]);
        }
    }
}
