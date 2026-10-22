<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class ServiceRequestStatusLog extends Model
{
    use HasFactory;

    protected $table = 'service_request_status_logs';

    protected $primaryKey = 'status_log_id';

    const UPDATED_AT = null;

    protected $fillable = [
        'request_id',
        'changed_by',
        'old_status',
        'new_status',
        'remarks',
    ];

    public function serviceRequest()
    {
        return $this->belongsTo(
            ServiceRequest::class,
            'request_id',
            'request_id'
        );
    }

    public function changedBy()
    {
        return $this->belongsTo(
            User::class,
            'changed_by',
            'user_id'
        );
    }
}
