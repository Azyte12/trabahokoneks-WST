<?php

namespace Database\Factories;

use App\Models\User;
use App\Models\WorkerProfile;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<WorkerProfile> */
class WorkerProfileFactory extends Factory
{
    protected $model = WorkerProfile::class;

    public function definition(): array
    {
        return [
            'user_id' => User::factory()->state(['role' => 'worker']),
            'verification_status' => 'Pending',
            'operating_radius_km' => fake()->randomFloat(2, 5, 20),
            'base_rate' => fake()->numberBetween(350, 1200),
            'latitude' => fake()->randomFloat(6, 12.74, 12.77),
            'longitude' => fake()->randomFloat(6, 121.47, 121.51),
            'is_available' => true,
            'bio' => 'Fictional demonstration worker',
            'years_experience' => fake()->numberBetween(0, 15),
        ];
    }
}
