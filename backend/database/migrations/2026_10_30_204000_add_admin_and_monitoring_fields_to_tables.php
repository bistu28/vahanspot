<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            if (!Schema::hasColumn('users', 'phone')) {
                $table->string('phone', 30)->nullable()->after('email');
            }
            if (!Schema::hasColumn('users', 'avatar')) {
                $table->string('avatar', 255)->nullable()->after('name');
            }
            if (!Schema::hasColumn('users', 'driver_status')) {
                $table->string('driver_status', 30)->default('available')->after('role');
            }
            if (!Schema::hasColumn('users', 'current_trip_status')) {
                $table->string('current_trip_status', 150)->nullable()->after('driver_status');
            }
        });

        Schema::table('live_locations', function (Blueprint $table) {
            if (!Schema::hasColumn('live_locations', 'speed')) {
                $table->decimal('speed', 8, 2)->nullable()->after('accuracy');
            }
            if (!Schema::hasColumn('live_locations', 'bearing')) {
                $table->decimal('bearing', 8, 2)->nullable()->after('speed');
            }
            if (!Schema::hasColumn('live_locations', 'device_info')) {
                $table->string('device_info', 255)->nullable()->after('bearing');
            }
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['phone', 'avatar', 'driver_status', 'current_trip_status']);
        });

        Schema::table('live_locations', function (Blueprint $table) {
            $table->dropColumn(['speed', 'bearing', 'device_info']);
        });
    }
};
