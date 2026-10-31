<?php

namespace App\Models;

use App\Http\Filters\V1\QueryFilter;
use App\Permissions\V1\Abilities;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Facades\Auth;
use PHPOpenSourceSaver\JWTAuth\Contracts\JWTSubject;
use PHPOpenSourceSaver\JWTAuth\Exceptions\JWTException;

class User extends Authenticatable implements JWTSubject
{
    use HasFactory, Notifiable;

    public function scopeFilter(Builder $builder, QueryFilter $filters): Builder
    {
        return $filters->apply($builder);
    }

    public function getJWTIdentifier(): int
    {
        return (int) $this->getKey();
    }

    public function getJWTCustomClaims(): array
    {
        return ['ver' => (int) $this->api_token_version, 'abilities' => Abilities::getAbilities($this)];
    }

    public function tokenCan(string $ability): bool
    {
        if (Auth::getDefaultDriver() !== 'api' || ! in_array($ability, Abilities::getAbilities($this), true)) {
            return false;
        }

        try {
            $payload = Auth::guard('api')->payload();
            $abilities = $payload->get('abilities') ?? [];

            return (string) $payload->get('sub') === (string) $this->getKey()
                && $payload->get('ver') === (int) $this->api_token_version
                && is_array($abilities) && array_is_list($abilities)
                && count(array_filter($abilities, 'is_string')) === count($abilities)
                && in_array($ability, $abilities, true);
        } catch (JWTException) {
            return false;
        }
    }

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
        'profile_photo_path',
        'password_hash',
        'remember_token',
        'api_token_version',
    ];

    protected $appends = ['avatar_url'];

    public function getAvatarUrlAttribute(): ?string
    {
        return $this->profile_photo_path
            ? route(request()->routeIs('api.mobile.v1.*') ? 'api.mobile.v1.profile-photos.show' : 'profile-photos.show', ['user' => $this->user_id, 'v' => substr(hash('sha256', $this->profile_photo_path), 0, 16)])
            : null;
    }

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password_hash' => 'hashed',
            'api_token_version' => 'integer',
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
