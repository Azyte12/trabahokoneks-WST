<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class RatingsReview extends Model
{
    use HasFactory;

    protected $table = 'ratings_reviews';

    protected $primaryKey = 'review_id';

    protected $fillable = [
        'request_id',
        'client_id',
        'worker_id',
        'rating_score',
        'review_comment',
    ];

    protected function casts(): array
    {
        return [
            'rating_score' => 'integer',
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
}
