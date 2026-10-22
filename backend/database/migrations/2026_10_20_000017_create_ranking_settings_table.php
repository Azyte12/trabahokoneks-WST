<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ranking_settings', function (Blueprint $table) {
            $table->id('ranking_setting_id');
            $table->decimal('rating_weight', 5, 2)->default(40.00);
            $table->decimal('distance_weight', 5, 2)->default(30.00);
            $table->decimal('completed_jobs_weight', 5, 2)->default(20.00);
            $table->decimal('experience_weight', 5, 2)->default(10.00);
            $table->boolean('is_active')->default(true);
            $table->foreignId('updated_by')->nullable()->constrained('users', 'user_id')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ranking_settings');
    }
};
