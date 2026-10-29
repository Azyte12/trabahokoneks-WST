<?php

namespace App\Policies\V1;

use App\Models\User;
use App\Models\WorkerProfile;
use App\Models\WorkerSkill;
use App\Permissions\V1\Abilities;

class WorkerSkillPolicy
{
    public function view(User $user, WorkerSkill $skill): bool
    {
        return $this->viewProfile($user, $skill->worker);
    }

    public function viewProfile(User $user, WorkerProfile $worker): bool
    {
        return $user->account_status === 'active' && ($user->role === 'admin'
            || ($user->role === 'worker' && (int) $worker->user_id === (int) $user->user_id));
    }

    public function create(User $user, ?WorkerProfile $worker = null): bool
    {
        return ($worker === null || ($worker->user->role === 'worker' && $worker->user->account_status === 'active'))
            && ($user->tokenCan(Abilities::CreateWorkerSkill)
                || ($user->tokenCan(Abilities::CreateOwnWorkerSkill) && ($worker === null || (int) $worker->user_id === (int) $user->user_id)));
    }

    public function update(User $user, WorkerSkill $skill): bool
    {
        return $skill->worker->user->role === 'worker' && $skill->worker->user->account_status === 'active'
            && ($user->tokenCan(Abilities::UpdateWorkerSkill)
                || ($user->tokenCan(Abilities::UpdateOwnWorkerSkill) && (int) $skill->worker->user_id === (int) $user->user_id));
    }

    public function replace(User $user, WorkerSkill $skill): bool
    {
        return $skill->worker->user->role === 'worker' && $skill->worker->user->account_status === 'active'
            && $user->tokenCan(Abilities::ReplaceWorkerSkill);
    }

    public function delete(User $user, WorkerSkill $skill): bool
    {
        return $skill->worker->user->role === 'worker' && $skill->worker->user->account_status === 'active'
            && ($user->tokenCan(Abilities::DeleteWorkerSkill)
                || ($user->tokenCan(Abilities::DeleteOwnWorkerSkill) && (int) $skill->worker->user_id === (int) $user->user_id));
    }
}
