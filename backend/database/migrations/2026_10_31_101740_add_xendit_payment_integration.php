<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('payment_checkouts', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('payment_id')->constrained('payments', 'payment_id')->restrictOnDelete();
            $table->string('provider', 30);
            $table->string('reference_number', 120)->unique();
            $table->string('session_id', 120)->nullable()->unique();
            $table->text('checkout_url')->nullable();
            $table->string('status', 20)->default('creating');
            $table->string('provider_payment_id', 120)->nullable()->unique();
            $table->string('payment_request_id', 120)->nullable();
            $table->string('business_id', 120)->nullable();
            $table->string('api_key_fingerprint', 64)->nullable();
            $table->timestamp('paid_at')->nullable();
            $table->timestamps();
            $table->index(['payment_id', 'status']);
        });
        // Retain the original provider and all financial identifiers as historical evidence.
        DB::table('paymongo_checkouts')->orderBy('id')->chunkById(100, function ($rows): void {
            foreach ($rows as $row) {
                DB::table('payment_checkouts')->insert((array) $row + ['provider' => 'PayMongo']);
            }
        });
        Schema::table('worker_payout_accounts', function (Blueprint $table): void {
            $table->string('street_line_1', 255)->nullable();
            $table->string('city', 100)->nullable();
        });
        Schema::table('worker_payout_attempts', function (Blueprint $table): void {
            $table->string('provider', 30)->default('PayMongo');
            $table->string('business_id', 120)->nullable();
            $table->string('api_key_fingerprint', 64)->nullable();
            $table->text('recipient_snapshot')->nullable();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('worker_payout_attempts', function (Blueprint $table): void {
            $table->dropColumn(['provider', 'business_id', 'api_key_fingerprint', 'recipient_snapshot']);
        });
        Schema::table('worker_payout_accounts', function (Blueprint $table): void {
            $table->dropColumn(['street_line_1', 'city']);
        });
        Schema::dropIfExists('payment_checkouts');
    }
};
