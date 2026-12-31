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
        Schema::table('users', function (Blueprint $table) {
            $table->string('vehicle_name', 150)->nullable()->after('role');
            $table->string('vehicle_reg_number', 50)->nullable()->after('vehicle_name');
            $table->string('vehicle_type', 100)->nullable()->after('vehicle_reg_number');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['vehicle_name', 'vehicle_reg_number', 'vehicle_type']);
        });
    }
};
