<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            if (!Schema::hasColumn('users', 'driver_approval_status')) {
                $table->string('driver_approval_status', 20)->default('pending')->index()->after('driver_status');
            }
            if (!Schema::hasColumn('users', 'approved_at')) {
                $table->timestamp('approved_at')->nullable()->after('driver_approval_status');
            }
            if (!Schema::hasColumn('users', 'approved_by')) {
                $table->foreignId('approved_by')->nullable()->after('approved_at')->constrained('users')->nullOnDelete();
            }
            if (!Schema::hasColumn('users', 'rejection_reason')) {
                $table->string('rejection_reason', 255)->nullable()->after('approved_by');
            }
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            if (Schema::hasColumn('users', 'approved_by')) {
                $table->dropConstrainedForeignId('approved_by');
            }
            $columns = array_filter([
                Schema::hasColumn('users', 'driver_approval_status') ? 'driver_approval_status' : null,
                Schema::hasColumn('users', 'approved_at') ? 'approved_at' : null,
                Schema::hasColumn('users', 'rejection_reason') ? 'rejection_reason' : null,
            ]);
            if ($columns !== []) {
                $table->dropColumn($columns);
            }
        });
    }
};
