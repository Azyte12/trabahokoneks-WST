<?php

namespace App\Permissions\V1;

use App\Models\User;

final class Abilities
{
    public const CreateCategory = 'category:create';

    public const UpdateCategory = 'category:update';

    public const ReplaceCategory = 'category:replace';

    public const DeleteCategory = 'category:delete';

    /** @return list<string> */
    public static function getAbilities(User $user): array
    {
        if ($user->account_status !== 'active' || $user->role !== 'admin') {
            return [];
        }

        return [self::CreateCategory, self::UpdateCategory, self::ReplaceCategory, self::DeleteCategory];
    }
}
