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
        Schema::table('booking_messages', function (Blueprint $table) {
            $table->uuid('client_message_id')->nullable();
            $table->unique(['request_id', 'sender_id', 'client_message_id'], 'booking_messages_client_id_unique');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('booking_messages', function (Blueprint $table) {
            $table->dropUnique('booking_messages_client_id_unique');
            $table->dropColumn('client_message_id');
        });
    }
};
