<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('worker_documents', function (Blueprint $table) {
            $table->uuid('client_upload_id')->nullable();
            $table->char('upload_sha256', 64)->nullable();
            $table->unique(['worker_id', 'client_upload_id'], 'worker_documents_upload_unique');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('worker_documents', function (Blueprint $table) {
            $table->dropUnique('worker_documents_upload_unique');
            $table->dropColumn(['client_upload_id', 'upload_sha256']);
        });
    }
};
