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
        Schema::table('service_requests', function (Blueprint $table) {
            $table->string('quote_status', 25)->default('Legacy');
            $table->decimal('quoted_amount', 10, 2)->nullable();
            $table->text('quote_notes')->nullable();
            $table->timestamp('quote_accepted_at')->nullable();
            $table->unsignedInteger('quote_version')->default(0);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('service_requests', function (Blueprint $table) {
            $table->dropColumn(['quote_status', 'quoted_amount', 'quote_notes', 'quote_accepted_at', 'quote_version']);
        });
    }
};
