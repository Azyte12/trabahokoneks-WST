<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Report extends Model
{
    use HasFactory;

    protected $primaryKey = 'report_id';

    protected $fillable = [
        'request_id',
        'reported_by',
        'reported_user_id',
        'report_category',
        'description',
        'report_status',
        'resolved_by',
        'resolution_notes',
        'resolved_at',
    ];

    protected function casts(): array
    {
        return [
            'resolved_at' => 'datetime',
        ];
    }

    public function serviceRequest()
    {
        return $this->belongsTo(
            ServiceRequest::class,
            'request_id',
            'request_id'
        );
    }

    public function reporter()
    {
        return $this->belongsTo(
            User::class,
            'reported_by',
            'user_id'
        );
    }

    public function reportedUser()
    {
        return $this->belongsTo(
            User::class,
            'reported_user_id',
            'user_id'
        );
    }

    public function resolver()
    {
        return $this->belongsTo(
            User::class,
            'resolved_by',
            'user_id'
        );
    }
}
