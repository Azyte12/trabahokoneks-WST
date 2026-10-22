<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payment_transactions', function (Blueprint $table) {
            $table->id('transaction_id');
            $table->foreignId('payment_id')->constrained('payments', 'payment_id')->restrictOnDelete();
            $table->string('transaction_reference', 150)->nullable()->unique();
            $table->enum('transaction_type', ['payment', 'refund']);
            $table->decimal('amount', 10, 2);
            $table->enum('transaction_status', ['Pending', 'Processing', 'Succeeded', 'Failed']);
            $table->string('provider_response_reference', 150)->nullable();
            $table->foreignId('recorded_by')->nullable()->constrained('users', 'user_id')->nullOnDelete();
            $table->timestamp('processed_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('payment_transactions');
    }
};
