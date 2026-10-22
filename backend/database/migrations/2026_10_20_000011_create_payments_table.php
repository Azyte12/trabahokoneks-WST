<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payments', function (Blueprint $table) {
            $table->id('payment_id');
            $table->foreignId('request_id')->unique()->constrained('service_requests', 'request_id')->restrictOnDelete();
            $table->enum('payment_method', ['cash', 'online']);
            $table->string('payment_provider', 50)->nullable(); // e.g. GCash, Maya
            $table->decimal('amount', 10, 2);
            $table->char('currency', 3)->default('PHP');
            $table->enum('payment_status', ['Pending', 'Processing', 'Paid', 'Failed', 'Refunded'])->default('Pending');
            $table->timestamp('paid_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('payments');
    }
};
