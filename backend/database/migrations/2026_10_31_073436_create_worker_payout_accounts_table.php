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
        Schema::create('worker_payout_accounts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('worker_id')->unique()->constrained('worker_profiles', 'worker_id')->restrictOnDelete();
            $table->string('provider', 20)->default('GCash');
            $table->string('account_name', 150);
            $table->text('account_number');
            $table->unsignedInteger('revision')->default(1);
            $table->string('verification_status', 20)->default('Pending');
            $table->foreignId('reviewed_by')->nullable()->constrained('users', 'user_id')->nullOnDelete();
            $table->timestamp('reviewed_at')->nullable();
            $table->string('review_notes', 1000)->nullable();
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('worker_payout_accounts');
    }
};
