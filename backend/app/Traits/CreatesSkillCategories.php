<?php

namespace App\Traits;

use App\Models\SkillCategory;
use App\Models\User;
use Illuminate\Support\Facades\DB;

trait CreatesSkillCategories
{
    /** @param array{category_name: string, description?: ?string, is_active: bool|int|string} $attributes */
    protected function createSkillCategory(User $admin, array $attributes, string $reason): SkillCategory
    {
        abort_unless($admin->role === 'admin' && $admin->account_status === 'active', 403);

        return DB::transaction(function () use ($admin, $attributes, $reason): SkillCategory {
            $category = SkillCategory::create([
                'category_name' => $attributes['category_name'],
                'description' => $attributes['description'] ?? null,
                'is_active' => $attributes['is_active'],
            ]);
            DB::table('audit_logs')->insert([
                'admin_id' => $admin->user_id, 'action_type' => 'service_category', 'target_type' => 'skill_category',
                'target_id' => $category->category_id, 'description' => 'Created '.$category->category_name.'; '.$reason, 'created_at' => now(),
            ]);

            return $category;
        });
    }
}
