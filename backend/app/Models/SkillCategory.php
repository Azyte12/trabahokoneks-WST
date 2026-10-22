<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class SkillCategory extends Model
{
    use HasFactory;

    protected $primaryKey = 'category_id';

    protected $fillable = [
        'category_name',
        'description',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'is_active' => 'boolean',
        ];
    }

    public function workerSkills()
    {
        return $this->hasMany(
            WorkerSkill::class,
            'category_id',
            'category_id'
        );
    }

    public function workers()
    {
        return $this->belongsToMany(
            WorkerProfile::class,
            'worker_skills',
            'category_id',
            'worker_id',
            'category_id',
            'worker_id'
        )->withPivot(
            'worker_skill_id',
            'years_experience'
        )->withTimestamps();
    }

    public function serviceRequests()
    {
        return $this->hasMany(
            ServiceRequest::class,
            'category_id',
            'category_id'
        );
    }
}
