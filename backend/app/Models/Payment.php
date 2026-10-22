<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Payment extends Model
{
    use HasFactory;

    protected $primaryKey = 'payment_id';

    protected $fillable = [
        'request_id',
        'payment_method',
        'payment_provider',
        'amount',
        'currency',
        'payment_status',
        'paid_at',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'paid_at' => 'datetime',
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

    public function transactions()
    {
        return $this->hasMany(
            PaymentTransaction::class,
            'payment_id',
            'payment_id'
        );
    }
}
