<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('paymongo_checkouts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('payment_id')->constrained('payments', 'payment_id')->restrictOnDelete();
            $table->string('reference_number', 120)->unique();
            $table->string('session_id', 120)->nullable()->unique();
            $table->text('checkout_url')->nullable();
            $table->enum('status', ['creating', 'active', 'paid', 'failed', 'expired'])->default('creating');
            $table->string('provider_payment_id', 120)->nullable()->unique();
            $table->timestamp('paid_at')->nullable();
            $table->timestamps();
            $table->index(['payment_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('paymongo_checkouts');
    }
};
