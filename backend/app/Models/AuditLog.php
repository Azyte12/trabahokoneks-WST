<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class AuditLog extends Model
{
    use HasFactory;

    protected $primaryKey = 'log_id';

    const UPDATED_AT = null;

    protected $fillable = [
        'admin_id',
        'action_type',
        'target_type',
        'target_id',
        'description',
    ];

    public function admin()
    {
        return $this->belongsTo(
            User::class,
            'admin_id',
            'user_id'
        );
    }
}
