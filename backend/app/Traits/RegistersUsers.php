<?php

namespace App\Traits;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

trait RegistersUsers
{
    /**
     * @param  array{full_name: string, email: string, password: string, role: string, contact_number: string}  $data
     */
    protected function registerUser(array $data): User
    {
        return DB::transaction(function () use ($data): User {
            $user = User::create([
                'full_name' => $data['full_name'], 'email' => $data['email'],
                'password_hash' => Hash::make($data['password']), 'role' => $data['role'],
                'contact_number' => $data['contact_number'], 'account_status' => 'active',
            ]);
            if ($user->role === 'client') {
                $user->clientProfile()->create();
            } else {
                $user->workerProfile()->create(['verification_status' => 'Pending', 'is_available' => false]);
            }

            return $user;
        });
    }
}
