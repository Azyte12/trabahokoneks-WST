<?php

namespace Database\Factories;

use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Facades\Hash;

/** @extends Factory<User> */
class UserFactory extends Factory
{
    protected $model = User::class;

    public function definition(): array
    {
        return [
            'full_name' => fake()->name(),
            'email' => fake()->unique()->safeEmail(),
            'email_verified_at' => now(),
            'password_hash' => Hash::make('DemoOnly!ChangeMe2026'),
            'role' => 'client',
            'contact_number' => '09'.fake()->numerify('#########'),
            'account_status' => 'active',
            'remember_token' => null,
        ];
    }
}
