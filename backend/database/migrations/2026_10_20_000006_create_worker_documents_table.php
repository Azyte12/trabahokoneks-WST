<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('worker_documents', function (Blueprint $table) {
            $table->id('document_id');
            $table->foreignId('worker_id')->constrained('worker_profiles', 'worker_id')->cascadeOnDelete();
            $table->string('document_type', 50);
            $table->string('file_path');
            $table->enum('review_status', ['Pending', 'Approved', 'Rejected', 'Needs Review'])->default('Pending');
            $table->foreignId('reviewed_by')->nullable()->constrained('users', 'user_id')->nullOnDelete();
            $table->timestamp('reviewed_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('worker_documents');
    }
};
