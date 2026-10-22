<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class WorkerSkill extends Model
{
    use HasFactory;

    protected $primaryKey = 'worker_skill_id';

    protected $fillable = [
        'worker_id',
        'category_id',
        'years_experience',
    ];

    protected function casts(): array
    {
        return [
            'years_experience' => 'integer',
        ];
    }

    public function worker()
    {
        return $this->belongsTo(
            WorkerProfile::class,
            'worker_id',
            'worker_id'
        );
    }

    public function category()
    {
        return $this->belongsTo(
            SkillCategory::class,
            'category_id',
            'category_id'
        );
    }
}
