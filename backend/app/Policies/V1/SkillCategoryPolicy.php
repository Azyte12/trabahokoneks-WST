<?php

namespace App\Policies\V1;

use App\Models\SkillCategory;
use App\Models\User;
use Illuminate\Auth\Access\Response;

class SkillCategoryPolicy
{
    /**
     * Determine whether the user can view any models.
     */
    public function viewAny(User $user): bool
    {
        return $user->account_status === 'active' && in_array($user->role, ['client', 'worker', 'admin'], true);
    }

    /**
     * Determine whether the user can view the model.
     */
    public function view(User $user, SkillCategory $skillCategory): Response
    {
        if (! $this->viewAny($user)) {
            return Response::deny();
        }

        return $user->role === 'admin' || $skillCategory->is_active
            ? Response::allow() : Response::denyAsNotFound();
    }

    /**
     * Determine whether the user can create models.
     */
    public function create(User $user): bool
    {
        return $user->account_status === 'active' && $user->role === 'admin';
    }

    /**
     * Determine whether the user can update the model.
     */
    public function update(User $user, SkillCategory $skillCategory): bool
    {
        return $this->create($user);
    }

    public function replace(User $user, SkillCategory $skillCategory): bool
    {
        return $this->create($user);
    }

    /**
     * Determine whether the user can delete the model.
     */
    public function delete(User $user, SkillCategory $skillCategory): bool
    {
        return $this->create($user);
    }

    /**
     * Determine whether the user can restore the model.
     */
    public function restore(User $user, SkillCategory $skillCategory): bool
    {
        return false;
    }

    /**
     * Determine whether the user can permanently delete the model.
     */
    public function forceDelete(User $user, SkillCategory $skillCategory): bool
    {
        return false;
    }
}
