<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('reports', function (Blueprint $table) {
            $table->id('report_id');
            $table->foreignId('request_id')->nullable()->constrained('service_requests', 'request_id')->nullOnDelete();
            $table->foreignId('reported_by')->constrained('users', 'user_id')->restrictOnDelete();
            $table->foreignId('reported_user_id')->constrained('users', 'user_id')->restrictOnDelete();
            $table->string('report_category', 50);
            $table->text('description');
            $table->enum('report_status', ['Open', 'Under Review', 'Resolved', 'Dismissed'])->default('Open');
            $table->foreignId('resolved_by')->nullable()->constrained('users', 'user_id')->nullOnDelete();
            $table->text('resolution_notes')->nullable();
            $table->timestamp('resolved_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('reports');
    }
};
