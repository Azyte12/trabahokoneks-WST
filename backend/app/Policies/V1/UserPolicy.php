<?php

namespace App\Policies\V1;

use App\Models\User;
use App\Permissions\V1\Abilities;

class UserPolicy
{
    public function viewAny(User $actor): bool
    {
        return $actor->tokenCan(Abilities::ReadUsers);
    }

    public function view(User $actor, User $target): bool
    {
        return $this->viewAny($actor);
    }

    public function create(User $actor): bool
    {
        return $actor->tokenCan(Abilities::CreateUser);
    }

    public function update(User $actor, User $target): bool
    {
        return $this->mutable($actor, $target) && $actor->tokenCan(Abilities::UpdateUser);
    }

    public function replace(User $actor, User $target): bool
    {
        return $this->mutable($actor, $target) && $actor->tokenCan(Abilities::ReplaceUser);
    }

    public function delete(User $actor, User $target): bool
    {
        return $this->mutable($actor, $target) && $actor->tokenCan(Abilities::DeleteUser);
    }

    private function mutable(User $actor, User $target): bool
    {
        return (int) $actor->user_id !== (int) $target->user_id && in_array($target->role, ['client', 'worker'], true);
    }
}
