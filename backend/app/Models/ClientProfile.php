<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class ClientProfile extends Model
{
    use HasFactory;

    protected $primaryKey = 'client_id';

    protected $fillable = [
        'user_id',
        'address_barangay',
        'default_latitude',
        'default_longitude',
    ];

    protected function casts(): array
    {
        return [
            'default_latitude' => 'decimal:8',
            'default_longitude' => 'decimal:8',
        ];
    }

    public function user()
    {
        return $this->belongsTo(
            User::class,
            'user_id',
            'user_id'
        );
    }

    public function serviceLocations()
    {
        return $this->hasMany(
            ServiceLocation::class,
            'client_id',
            'client_id'
        );
    }

    public function serviceRequests()
    {
        return $this->hasMany(
            ServiceRequest::class,
            'client_id',
            'client_id'
        );
    }

    public function reviews()
    {
        return $this->hasMany(
            RatingsReview::class,
            'client_id',
            'client_id'
        );
    }
}
