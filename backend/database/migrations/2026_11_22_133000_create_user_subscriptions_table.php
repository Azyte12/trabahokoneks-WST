<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->string('subscription_plan', 20)->default('free')->after('account_status');
            $table->timestamp('subscription_started_at')->nullable()->after('subscription_plan');
            $table->timestamp('subscription_expires_at')->nullable()->after('subscription_started_at');
        });

        Schema::create('subscription_transactions', function (Blueprint $table): void {
            $table->id('subscription_transaction_id');
            $table->unsignedBigInteger('user_id');
            $table->string('plan_code', 40);
            $table->string('billing_cycle', 20)->default('monthly');
            $table->decimal('amount', 10, 2);
            $table->string('payment_method', 40)->default('GCash');
            $table->string('reference_number', 64)->unique();
            $table->string('status', 20)->default('Paid');
            $table->timestamps();

            $table->foreign('user_id')->references('user_id')->on('users')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('subscription_transactions');

        Schema::table('users', function (Blueprint $table): void {
            $table->dropColumn(['subscription_plan', 'subscription_started_at', 'subscription_expires_at']);
        });
    }
};
