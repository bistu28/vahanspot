<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('diagnostic_pairing_codes', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('created_by')->constrained('users')->cascadeOnDelete();
            $table->string('code_hash', 64)->unique();
            $table->timestamp('expires_at')->index();
            $table->timestamp('used_at')->nullable();
            $table->timestamps();
        });

        Schema::create('diagnostic_devices', function (Blueprint $table): void {
            $table->id();
            $table->uuid('device_uuid')->unique();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('name', 120);
            $table->string('model', 120)->nullable();
            $table->string('android_version', 40)->nullable();
            $table->string('app_version', 40)->nullable();
            $table->string('credential_hash', 64)->nullable()->index();
            $table->timestamp('credential_expires_at')->nullable();
            $table->timestamp('last_seen_at')->nullable()->index();
            $table->uuid('last_session_id')->nullable()->index();
            $table->timestamp('revoked_at')->nullable();
            $table->timestamps();
        });

        Schema::create('diagnostic_events', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('device_id')->constrained('diagnostic_devices')->cascadeOnDelete();
            $table->uuid('session_id')->index();
            $table->string('event_type', 80)->index();
            $table->json('payload')->nullable();
            $table->timestamp('occurred_at')->index();
            $table->timestamp('created_at')->useCurrent();
            $table->index(['device_id', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('diagnostic_events');
        Schema::dropIfExists('diagnostic_devices');
        Schema::dropIfExists('diagnostic_pairing_codes');
    }
};
