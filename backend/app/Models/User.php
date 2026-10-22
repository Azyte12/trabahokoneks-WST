<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;

class User extends Authenticatable
{
    use HasFactory, Notifiable;

    protected $primaryKey = 'user_id';

    protected $fillable = [
        'full_name',
        'email',
        'password_hash',
        'role',
        'contact_number',
        'account_status',
    ];

    protected $hidden = [
        'password_hash',
        'remember_token',
    ];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password_hash' => 'hashed',
        ];
    }

    public function getAuthPasswordName()
    {
        return 'password_hash';
    }

    public function getAuthPassword()
    {
        return $this->password_hash;
    }

    public function clientProfile()
    {
        return $this->hasOne(
            ClientProfile::class,
            'user_id',
            'user_id'
        );
    }

    public function workerProfile()
    {
        return $this->hasOne(
            WorkerProfile::class,
            'user_id',
            'user_id'
        );
    }

    public function notifications()
    {
        return $this->hasMany(
            Notification::class,
            'user_id',
            'user_id'
        );
    }

    public function submittedReports()
    {
        return $this->hasMany(
            Report::class,
            'reported_by',
            'user_id'
        );
    }

    public function receivedReports()
    {
        return $this->hasMany(
            Report::class,
            'reported_user_id',
            'user_id'
        );
    }

    public function auditLogs()
    {
        return $this->hasMany(
            AuditLog::class,
            'admin_id',
            'user_id'
        );
    }

    public function rankingSettings()
    {
        return $this->hasMany(
            RankingSetting::class,
            'updated_by',
            'user_id'
        );
    }
}
