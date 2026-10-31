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
        Schema::create('worker_payouts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('payment_id')->unique()->constrained('payments', 'payment_id')->restrictOnDelete();
            $table->foreignId('worker_id')->constrained('worker_profiles', 'worker_id')->restrictOnDelete();
            $table->foreignId('payout_account_id')->constrained('worker_payout_accounts')->restrictOnDelete();
            $table->unsignedInteger('account_revision');
            $table->string('account_name', 150);
            $table->text('account_number');
            $table->unsignedBigInteger('amount_centavos');
            $table->char('currency', 3)->default('PHP');
            $table->boolean('livemode')->default(false);
            $table->string('status', 30)->default('Requested')->index();
            $table->unsignedInteger('attempt_count')->default(0);
            $table->timestamp('received_at')->nullable();
            $table->string('last_error', 1000)->nullable();
            $table->timestamps();
        });
        Schema::create('worker_payout_attempts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('payout_id')->constrained('worker_payouts')->restrictOnDelete();
            $table->unsignedInteger('attempt_number');
            $table->unique(['payout_id', 'attempt_number']);
            $table->string('reference_number', 100)->unique();
            $table->string('batch_id', 100)->nullable()->unique();
            $table->string('transfer_id', 100)->nullable()->unique();
            $table->string('source_name', 150);
            $table->text('source_number');
            $table->string('status', 20)->default('Creating')->index();
            $table->foreignId('initiated_by')->constrained('users', 'user_id')->restrictOnDelete();
            $table->string('reason', 1000);
            $table->string('error_code', 100)->nullable();
            $table->string('provider_reference', 150)->nullable();
            $table->timestamp('processed_at')->nullable();
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('worker_payout_attempts');
        Schema::dropIfExists('worker_payouts');
    }
};
