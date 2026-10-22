<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ratings_reviews', function (Blueprint $table) {
            $table->id('review_id');
            $table->foreignId('request_id')->unique()->constrained('service_requests', 'request_id')->restrictOnDelete();
            $table->foreignId('client_id')->constrained('client_profiles', 'client_id')->restrictOnDelete();
            $table->foreignId('worker_id')->constrained('worker_profiles', 'worker_id')->restrictOnDelete();
            $table->unsignedTinyInteger('rating_score'); // Validate 1..5 in Laravel
            $table->text('review_comment')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ratings_reviews');
    }
};
