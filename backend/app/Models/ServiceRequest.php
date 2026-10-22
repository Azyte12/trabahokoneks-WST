<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class ServiceRequest extends Model
{
    use HasFactory;

    protected $primaryKey = 'request_id';

    protected $fillable = [
        'client_id',
        'worker_id',
        'category_id',
        'location_id',
        'job_description',
        'service_address',
        'service_latitude',
        'service_longitude',
        'scheduled_date',
        'status',
        'total_amount',
        'completed_at',
    ];

    protected function casts(): array
    {
        return [
            'service_latitude' => 'decimal:8',
            'service_longitude' => 'decimal:8',
            'scheduled_date' => 'datetime',
            'total_amount' => 'decimal:2',
            'completed_at' => 'datetime',
        ];
    }

    public function client()
    {
        return $this->belongsTo(
            ClientProfile::class,
            'client_id',
            'client_id'
        );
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

    public function location()
    {
        return $this->belongsTo(
            ServiceLocation::class,
            'location_id',
            'location_id'
        );
    }

    public function statusLogs()
    {
        return $this->hasMany(
            ServiceRequestStatusLog::class,
            'request_id',
            'request_id'
        );
    }

    public function payment()
    {
        return $this->hasOne(
            Payment::class,
            'request_id',
            'request_id'
        );
    }

    public function review()
    {
        return $this->hasOne(
            RatingsReview::class,
            'request_id',
            'request_id'
        );
    }

    public function reports()
    {
        return $this->hasMany(
            Report::class,
            'request_id',
            'request_id'
        );
    }

    public function notifications()
    {
        return $this->hasMany(
            Notification::class,
            'related_request_id',
            'request_id'
        );
    }
}

