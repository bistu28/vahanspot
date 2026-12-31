<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('live_locations', function (Blueprint $table): void {
            $table->double('altitude')->nullable();
            $table->uuid('tracking_session_id')->nullable()->index();
        });
    }

    public function down(): void
    {
        Schema::table('live_locations', function (Blueprint $table): void {
            $table->dropIndex(['tracking_session_id']);
            $table->dropColumn(['altitude', 'tracking_session_id']);
        });
    }
};
