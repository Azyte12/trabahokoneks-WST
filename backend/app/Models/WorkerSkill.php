<?php

namespace App\Models;

use App\Http\Filters\V1\QueryFilter;
use Illuminate\Database\Eloquent\Builder;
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

    public function scopeFilter(Builder $builder, QueryFilter $filters): Builder
    {
        return $filters->apply($builder);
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
