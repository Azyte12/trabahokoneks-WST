<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class WorkerAvailability extends Model
{
    use HasFactory;

    protected $table = 'worker_availability';

    protected $primaryKey = 'availability_id';

    protected $fillable = [
        'worker_id',
        'day_of_week',
        'start_time',
        'end_time',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'day_of_week' => 'integer',
            'is_active' => 'boolean',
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
}
