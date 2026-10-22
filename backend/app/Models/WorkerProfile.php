<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class WorkerProfile extends Model
{
    use HasFactory;

    protected $primaryKey = 'worker_id';

    protected $fillable = [
        'user_id',
        'verification_status',
        'operating_radius_km',
        'base_rate',
        'latitude',
        'longitude',
        'is_available',
        'bio',
        'years_experience',
    ];

    protected function casts(): array
    {
        return [
            'operating_radius_km' => 'decimal:2',
            'base_rate' => 'decimal:2',
            'latitude' => 'decimal:8',
            'longitude' => 'decimal:8',
            'is_available' => 'boolean',
            'years_experience' => 'integer',
        ];
    }

    public function user()
    {
        return $this->belongsTo(
            User::class,
            'user_id',
            'user_id'
        );
    }

    public function workerSkills()
    {
        return $this->hasMany(
            WorkerSkill::class,
            'worker_id',
            'worker_id'
        );
    }

    public function skillCategories()
    {
        return $this->belongsToMany(
            SkillCategory::class,
            'worker_skills',
            'worker_id',
            'category_id',
            'worker_id',
            'category_id'
        )->withPivot(
            'worker_skill_id',
            'years_experience'
        )->withTimestamps();
    }

    public function documents()
    {
        return $this->hasMany(
            WorkerDocument::class,
            'worker_id',
            'worker_id'
        );
    }

    public function availabilitySchedules()
    {
        return $this->hasMany(
            WorkerAvailability::class,
            'worker_id',
            'worker_id'
        );
    }

    public function serviceRequests()
    {
        return $this->hasMany(
            ServiceRequest::class,
            'worker_id',
            'worker_id'
        );
    }

    public function reviews()
    {
        return $this->hasMany(
            RatingsReview::class,
            'worker_id',
            'worker_id'
        );
    }
}
