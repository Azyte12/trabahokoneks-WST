<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class WorkerDocument extends Model
{
    use HasFactory;

    protected $primaryKey = 'document_id';

    protected $fillable = [
        'worker_id',
        'document_type',
        'file_path',
        'review_status',
        'reviewed_by',
        'reviewed_at',
        'client_upload_id',
        'upload_sha256',
    ];

    protected $hidden = ['client_upload_id', 'upload_sha256'];

    protected function casts(): array
    {
        return [
            'reviewed_at' => 'datetime',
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

    public function reviewer()
    {
        return $this->belongsTo(
            User::class,
            'reviewed_by',
            'user_id'
        );
    }
}
