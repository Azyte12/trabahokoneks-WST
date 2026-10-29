<?php

namespace App\Permissions\V1;

use App\Models\User;

final class Abilities
{
    public const CreateCategory = 'category:create';

    public const UpdateCategory = 'category:update';

    public const ReplaceCategory = 'category:replace';

    public const DeleteCategory = 'category:delete';

    public const CreateWorkerSkill = 'worker-skill:create';

    public const CreateOwnWorkerSkill = 'worker-skill:own:create';

    public const UpdateWorkerSkill = 'worker-skill:update';

    public const UpdateOwnWorkerSkill = 'worker-skill:own:update';

    /** @return list<string> */
    public static function getAbilities(User $user): array
    {
        if ($user->account_status !== 'active') {
            return [];
        }

        return match ($user->role) {
            'admin' => [self::CreateCategory, self::UpdateCategory, self::ReplaceCategory, self::DeleteCategory, self::CreateWorkerSkill, self::UpdateWorkerSkill],
            'worker' => [self::CreateOwnWorkerSkill, self::UpdateOwnWorkerSkill],
            default => [],
        };
    }
}
