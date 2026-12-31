<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class DeviceDiagnosticsTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_pairs_device_and_device_credentials_ingest_sanitized_events(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $this->actingAs($admin, 'sanctum')->postJson('/api/v1/admin/diagnostics/pairing-codes')->assertOk();
        $pairing = DB::table('diagnostic_pairing_codes')->first();
        $code = '12345678';
        DB::table('diagnostic_pairing_codes')->where('id', $pairing->id)->update(['code_hash' => hash('sha256', $code)]);

        $paired = $this->actingAs($admin, 'sanctum')->postJson('/api/v1/diagnostics/pair', [
            'code' => $code, 'name' => 'Test phone', 'model' => 'Pixel', 'android_version' => '16', 'app_version' => '1.2.0-debug',
        ])->assertCreated()->assertJsonStructure(['device_id', 'device_token', 'session_id', 'expires_at'])->json();

        $this->withToken($paired['device_token'])->postJson('/api/v1/diagnostics/device/events', [
            'session_id' => $paired['session_id'],
            'events' => [[
                'type' => 'api.response', 'occurred_at' => now()->toIso8601String(),
                'payload' => ['status' => 400, 'latitude' => 24.5, 'longitude' => 92.7, 'authorization' => 'secret', 'response_body' => 'Nginx 400 Request Header Or Cookie Too Large'],
            ]],
        ])->assertOk()->assertJsonPath('accepted', 1);

        $this->actingAs($admin, 'sanctum')->getJson('/api/v1/admin/diagnostics/devices/'.$paired['device_id'].'/events')
            ->assertOk()->assertJsonPath('events.0.type', 'api.response')
            ->assertJsonMissingPath('events.0.payload.latitude')->assertJsonMissingPath('events.0.payload.longitude')
            ->assertJsonMissingPath('events.0.payload.authorization')
            ->assertJsonPath('events.0.payload.status', 400);
    }

    public function test_pairing_code_is_one_time_and_diagnostic_credential_can_disconnect(): void
    {
        $user = User::factory()->create(['role' => 'user']);
        DB::table('diagnostic_pairing_codes')->insert([
            'created_by' => $user->id, 'code_hash' => hash('sha256', '87654321'), 'expires_at' => now()->addMinutes(5), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $paired = $this->actingAs($user, 'sanctum')->postJson('/api/v1/diagnostics/pair', ['code' => '87654321', 'name' => 'Phone'])->assertCreated()->json();
        $this->actingAs($user, 'sanctum')->postJson('/api/v1/diagnostics/pair', ['code' => '87654321', 'name' => 'Phone'])->assertUnprocessable();
        $this->withToken($paired['device_token'])->postJson('/api/v1/diagnostics/device/disconnect')->assertOk();
        $this->withToken($paired['device_token'])->postJson('/api/v1/diagnostics/device/events', [
            'session_id' => $paired['session_id'], 'events' => [['type' => 'test', 'occurred_at' => now()->toIso8601String()]],
        ])->assertUnauthorized();
    }
}
