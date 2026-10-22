<?php

namespace Database\Factories;

use App\Models\SkillCategory;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<SkillCategory> */
class SkillCategoryFactory extends Factory
{
    protected $model = SkillCategory::class;

    public function definition(): array
    {
        return [
            'category_name' => 'Demo Skill '.fake()->unique()->bothify('????-#####'),
            'description' => 'Fictional test service category',
            'is_active' => true,
        ];
    }
}
