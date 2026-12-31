<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            if (!Schema::hasColumn('users', 'vehicle_name')) {
                $table->string('vehicle_name', 100)->nullable()->after('current_trip_status');
            }
            if (!Schema::hasColumn('users', 'vehicle_reg_number')) {
                $table->string('vehicle_reg_number', 50)->nullable()->after('vehicle_name');
            }
            if (!Schema::hasColumn('users', 'vehicle_type')) {
                $table->string('vehicle_type', 50)->nullable()->after('vehicle_reg_number');
            }
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['vehicle_name', 'vehicle_reg_number', 'vehicle_type']);
        });
    }
};
