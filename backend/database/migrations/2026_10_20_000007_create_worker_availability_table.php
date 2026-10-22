<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('worker_availability', function (Blueprint $table) {
            $table->id('availability_id');
            $table->foreignId('worker_id')->constrained('worker_profiles', 'worker_id')->cascadeOnDelete();
            $table->unsignedTinyInteger('day_of_week'); // 0=Sunday, 6=Saturday
            $table->time('start_time');
            $table->time('end_time');
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->index(['worker_id', 'day_of_week']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('worker_availability');
    }
};
