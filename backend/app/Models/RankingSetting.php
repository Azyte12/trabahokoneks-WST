<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class RankingSetting extends Model
{
    use HasFactory;

    protected $primaryKey = 'ranking_setting_id';

    protected $fillable = [
        'rating_weight',
        'distance_weight',
        'completed_jobs_weight',
        'experience_weight',
        'is_active',
        'updated_by',
    ];

    protected function casts(): array
    {
        return [
            'rating_weight' => 'decimal:2',
            'distance_weight' => 'decimal:2',
            'completed_jobs_weight' => 'decimal:2',
            'experience_weight' => 'decimal:2',
            'is_active' => 'boolean',
        ];
    }

    public function updatedBy()
    {
        return $this->belongsTo(
            User::class,
            'updated_by',
            'user_id'
        );
    }
}
