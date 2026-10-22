<?php

namespace Database\Factories;

use App\Models\ClientProfile;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<ClientProfile> */
class ClientProfileFactory extends Factory
{
    protected $model = ClientProfile::class;

    public function definition(): array
    {
        return [
            'user_id' => User::factory()->state(['role' => 'client']),
            'address_barangay' => fake()->randomElement(['Poblacion', 'Labasan', 'Formon']),
            'default_latitude' => fake()->randomFloat(6, 12.74, 12.77),
            'default_longitude' => fake()->randomFloat(6, 121.47, 121.51),
        ];
    }
}
