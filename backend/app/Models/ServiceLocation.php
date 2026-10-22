<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class ServiceLocation extends Model
{
    use HasFactory;

    protected $primaryKey = 'location_id';

    protected $fillable = [
        'client_id',
        'address_label',
        'address_details',
        'barangay',
        'municipality',
        'province',
        'latitude',
        'longitude',
        'is_default',
    ];

    protected function casts(): array
    {
        return [
            'latitude' => 'decimal:8',
            'longitude' => 'decimal:8',
            'is_default' => 'boolean',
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

    public function serviceRequests()
    {
        return $this->hasMany(
            ServiceRequest::class,
            'location_id',
            'location_id'
        );
    }
}
