<?php

namespace Database\Factories;

use App\Models\WorkerProfile;
use App\Models\WorkerSkill;
use App\Models\SkillCategory;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<WorkerSkill> */
class WorkerSkillFactory extends Factory
{
    protected $model = WorkerSkill::class;

    public function definition(): array
    {
        return [
            'worker_id' => WorkerProfile::factory(),
            'category_id' => SkillCategory::factory(),
            'years_experience' => fake()->numberBetween(0, 15),
        ];
    }
}
