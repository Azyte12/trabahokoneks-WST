<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('worker_skills', function (Blueprint $table) {
            $table->id('worker_skill_id');
            $table->foreignId('worker_id')->constrained('worker_profiles', 'worker_id')->cascadeOnDelete();
            $table->unsignedInteger('category_id');
            $table->foreign('category_id')->references('category_id')->on('skill_categories')->restrictOnDelete();
            $table->unsignedInteger('years_experience')->nullable();
            $table->timestamps();
            $table->unique(['worker_id', 'category_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('worker_skills');
    }
};
