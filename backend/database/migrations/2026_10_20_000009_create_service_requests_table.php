<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('service_requests', function (Blueprint $table) {
            $table->id('request_id');
            $table->foreignId('client_id')->constrained('client_profiles', 'client_id')->restrictOnDelete();
            $table->foreignId('worker_id')->constrained('worker_profiles', 'worker_id')->restrictOnDelete();
            $table->unsignedInteger('category_id');
            $table->foreign('category_id')->references('category_id')->on('skill_categories')->restrictOnDelete();
            $table->foreignId('location_id')->nullable()->constrained('service_locations', 'location_id')->nullOnDelete();
            $table->text('job_description');
            $table->string('service_address'); // Snapshot for booking history
            $table->decimal('service_latitude', 10, 8)->nullable();
            $table->decimal('service_longitude', 11, 8)->nullable();
            $table->dateTime('scheduled_date');
            $table->enum('status', ['Pending', 'Accepted', 'In Progress', 'Completed', 'Declined', 'Cancelled'])->default('Pending');
            $table->decimal('total_amount', 10, 2);
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();
            $table->index(['worker_id', 'scheduled_date']);
            $table->index(['client_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('service_requests');
    }
};
