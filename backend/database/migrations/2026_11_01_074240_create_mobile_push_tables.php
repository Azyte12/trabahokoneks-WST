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
        Schema::create('mobile_push_revocations', function (Blueprint $table) {
            $table->id();
            $table->uuid('installation_id');
            $table->uuid('binding_id');
            $table->char('installation_secret_hash', 64);
            $table->timestamp('created_at');
            $table->unique(['installation_id', 'binding_id'], 'mobile_push_revocation_unique');
        });
        Schema::create('mobile_push_devices', function (Blueprint $table) {
            $table->id();
            $table->uuid('installation_id')->unique();
            $table->char('installation_secret_hash', 64);
            $table->foreignId('user_id')->constrained('users', 'user_id')->cascadeOnDelete();
            $table->uuid('binding_id')->unique();
            $table->uuid('project_id');
            $table->text('expo_token');
            $table->char('token_hash', 64)->unique();
            $table->unsignedBigInteger('auth_version');
            $table->unsignedBigInteger('baseline_notification_id')->default(0);
            $table->boolean('enabled')->default(false);
            $table->timestamp('last_seen_at')->nullable();
            $table->timestamps();
        });
        Schema::create('mobile_push_deliveries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('device_id')->constrained('mobile_push_devices')->cascadeOnDelete();
            $table->foreignId('notification_id')->constrained('notifications', 'notification_id')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained('users', 'user_id')->cascadeOnDelete();
            $table->uuid('binding_id');
            $table->string('status', 20)->default('Pending');
            $table->unsignedTinyInteger('attempts')->default(0);
            $table->timestamp('available_at');
            $table->timestamp('claimed_at')->nullable();
            $table->string('ticket_id')->nullable()->unique();
            $table->timestamp('receipt_due_at')->nullable();
            $table->string('last_error', 64)->nullable();
            $table->timestamps();
            $table->unique(['device_id', 'notification_id', 'binding_id'], 'mobile_push_delivery_unique');
            $table->index(['status', 'available_at']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('mobile_push_deliveries');
        Schema::dropIfExists('mobile_push_devices');
        Schema::dropIfExists('mobile_push_revocations');
    }
};
