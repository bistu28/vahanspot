<?php

namespace Tests\Feature;

use App\Models\LiveLocation;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Tests\TestCase;

class LocationSharingTest extends TestCase
{
    use RefreshDatabase;

    public function test_both_roles_can_register(): void
    {
        foreach (['user', 'driver'] as $role) {
            $email = "{$role}@example.test";

            $this->postJson('/api/v1/auth/register', [
                'name' => ucfirst($role),
                'email' => $email,
                'role' => $role,
                'password' => 'correct-horse-battery',
                'password_confirmation' => 'correct-horse-battery',
            ])->assertCreated()->assertJsonPath('account.role', $role);

        }
    }

    public function test_password_login_and_authenticated_logout_work(): void
    {
        $account = User::factory()->create([
            'email' => 'login@example.test',
            'password' => 'correct-horse-battery',
        ]);

        $this->postJson('/api/v1/auth/login', [
            'email' => 'login@example.test',
            'password' => 'correct-horse-battery',
        ])->assertOk()->assertJsonPath('account.role', 'user');

        $this->actingAs($account, 'web')->postJson('/api/v1/auth/logout')->assertOk();
    }

    public function test_live_map_returns_only_minimal_current_markers_for_both_roles(): void
    {
        $user = User::factory()->create(['role' => 'user', 'email' => 'viewer@example.test']);
        $driver = User::factory()->create([
            'role' => 'driver',
            'email' => 'driver@example.test',
            'vehicle_name' => 'tracker',
            'vehicle_reg_number' => 'AS-11-DC-4821',
            'vehicle_type' => 'Public Transport',
            'driver_approval_status' => 'approved',
        ]);

        $this->actingAs($user)->postJson('/api/v1/location/enable', $this->position(47.6, -122.3))->assertOk();
        $this->actingAs($driver)->postJson('/api/v1/location/enable', $this->position(40.7, -74.0))->assertOk();

        $this->getJson('/api/v1/locations/live')
            ->assertOk()
            ->assertJsonCount(2, 'locations')
            ->assertJsonFragment(['role' => 'user'])
            ->assertJsonFragment([
                'role' => 'driver',
                'vehicle_name' => 'tracker',
                'vehicle_reg_number' => 'AS-11-DC-4821',
                'vehicle_type' => 'Public Transport',
            ])
            ->assertJsonMissingPath('locations.0.email');

        $this->getJson('/api/v1/locations/live?west=-130&east=-110&south=40&north=55')
            ->assertOk()
            ->assertJsonCount(1, 'locations')
            ->assertJsonPath('locations.0.role', 'user');
    }

    public function test_registered_vehicle_choices_reach_live_and_broadcast_markers(): void
    {
        Event::fake([\App\Events\LiveLocationUpdated::class]);

        foreach (['tracker', 'auto', 'maximo'] as $vehicleChoice) {
            $email = "{$vehicleChoice}@example.test";
            $this->postJson('/api/v1/auth/register', [
                'name' => ucfirst($vehicleChoice),
                'email' => $email,
                'role' => 'driver',
                'password' => 'correct-horse-battery',
                'password_confirmation' => 'correct-horse-battery',
                'vehicle_name' => $vehicleChoice,
                'vehicle_type' => 'Public Transport',
            ])
                ->assertCreated()
                ->assertJsonPath('account.vehicle_name', $vehicleChoice)
                ->assertJsonPath('account.vehicle_type', 'Public Transport');

            $driver = User::query()->where('email', $email)->firstOrFail();
            $this->assertSame('pending', $driver->driver_approval_status);
            $this->assertDatabaseHas('users', [
                'id' => $driver->id,
                'vehicle_name' => $vehicleChoice,
                'vehicle_type' => 'Public Transport',
            ]);

            $driver->driver_approval_status = 'approved';
            $driver->save();

            $this->actingAs($driver)
                ->postJson('/api/v1/location/enable', $this->position())
                ->assertOk();
        }

        $liveMarkers = $this->getJson('/api/v1/locations/live')->assertOk();
        foreach (['tracker', 'auto', 'maximo'] as $vehicleChoice) {
            $liveMarkers->assertJsonFragment([
                'role' => 'driver',
                'vehicle_name' => $vehicleChoice,
                'vehicle_type' => 'Public Transport',
            ]);
            Event::assertDispatched(\App\Events\LiveLocationUpdated::class, fn ($event): bool =>
                $event->broadcastWith()['vehicle_name'] === $vehicleChoice
                && $event->broadcastWith()['vehicle_type'] === 'Public Transport');
        }
    }

    public function test_location_sharing_off_removes_presence_and_rejects_later_updates(): void
    {
        $account = User::factory()->create();
        $this->actingAs($account)->postJson('/api/v1/location/enable', $this->position())->assertOk();

        $this->postJson('/api/v1/location/disable')->assertOk()->assertJsonPath('sharing_enabled', false);
        $this->assertDatabaseMissing('live_locations', ['user_id' => $account->id]);
        $this->assertDatabaseHas('users', ['id' => $account->id, 'sharing_enabled' => false]);

        $this->postJson('/api/v1/location/update', $this->position(48.0, -122.0))->assertStatus(409);
        $this->getJson('/api/v1/locations/live')->assertJsonCount(0, 'locations');
    }

    public function test_location_updates_accept_native_gps_metadata_and_return_server_receipt_time(): void
    {
        $account = User::factory()->create([
            'role' => 'driver',
            'driver_approval_status' => 'approved',
        ]);
        $sessionId = (string) \Illuminate\Support\Str::uuid();
        $payload = $this->position() + [
            'speed' => 12.4,
            'bearing' => 275.0,
            'altitude' => 426.8,
            'device_info' => 'VahanSpot Android test device',
            'tracking_session_id' => $sessionId,
        ];

        $this->actingAs($account)
            ->postJson('/api/v1/location/enable', $payload)
            ->assertOk()
            ->assertJsonPath('sharing_enabled', true)
            ->assertJsonStructure(['received_at']);

        $this->assertDatabaseHas('live_locations', [
            'user_id' => $account->id,
            'speed' => 12.4,
            'bearing' => 275.0,
            'altitude' => 426.8,
            'tracking_session_id' => $sessionId,
            'device_info' => 'VahanSpot Android test device',
        ]);
    }

    public function test_invalid_coordinates_and_forged_account_ids_cannot_publish_for_another_account(): void
    {
        $owner = User::factory()->create([
            'role' => 'driver',
            'driver_approval_status' => 'approved',
        ]);
        $attacker = User::factory()->create(['role' => 'user']);

        $this->actingAs($owner)->postJson('/api/v1/location/enable', $this->position(20.0, 30.0))->assertOk();
        $this->actingAs($attacker)->postJson('/api/v1/location/enable', $this->position(10.0, 15.0))->assertOk();
        $this->postJson('/api/v1/location/update', $this->position(11.0, 16.0) + ['user_id' => $owner->id])->assertUnprocessable();
        $this->postJson('/api/v1/location/update', $this->position(11.0, 16.0, now()->addSecond()))->assertOk();

        $this->assertDatabaseHas('live_locations', ['user_id' => $owner->id, 'latitude' => 20.0, 'longitude' => 30.0]);
        $this->assertDatabaseHas('live_locations', ['user_id' => $attacker->id, 'latitude' => 11.0, 'longitude' => 16.0]);

        $this->postJson('/api/v1/location/update', $this->position(91.0, 16.0))->assertUnprocessable();
    }

    public function test_expired_presence_is_removed_and_sharing_is_turned_off(): void
    {
        config(['location.ttl_seconds' => 120]);
        $account = User::factory()->create();
        $this->actingAs($account)->postJson('/api/v1/location/enable', $this->position())->assertOk();
        LiveLocation::query()->where('user_id', $account->id)->update(['heartbeat_at' => now()->subSeconds(180)]);

        $this->artisan('locations:expire')->assertSuccessful();

        $this->assertDatabaseMissing('live_locations', ['user_id' => $account->id]);
        $this->assertDatabaseHas('users', ['id' => $account->id, 'sharing_enabled' => false]);
    }

    public function test_broadcasts_contain_only_marker_fields_and_revisioned_removals(): void
    {
        Event::fake([
            \App\Events\LiveLocationUpdated::class,
            \App\Events\LiveLocationRemoved::class,
        ]);
        $account = User::factory()->create([
            'role' => 'driver',
            'driver_approval_status' => 'approved',
        ]);
        $this->actingAs($account)->postJson('/api/v1/location/enable', $this->position())->assertOk();

        Event::assertDispatched(\App\Events\LiveLocationUpdated::class, fn ($event): bool =>
            array_keys($event->broadcastWith()) === ['id', 'role', 'name', 'vehicle_name', 'vehicle_reg_number', 'vehicle_type', 'latitude', 'longitude', 'observed_at', 'sequence']);

        $this->postJson('/api/v1/location/disable')->assertOk();
        Event::assertDispatched(\App\Events\LiveLocationRemoved::class, fn ($event): bool =>
            $event->broadcastWith() === ['id' => $account->public_id, 'sequence' => 2]);
    }

    public function test_driver_registration_validates_encrypts_and_masks_aadhaar_kyc(): void
    {
        \Illuminate\Support\Facades\Storage::fake('local');

        $this->postJson('/api/v1/auth/register', [
            'name' => 'Bad Aadhaar Driver',
            'email' => 'bad-aadhaar@example.test',
            'role' => 'driver',
            'password' => 'correct-horse-battery',
            'password_confirmation' => 'correct-horse-battery',
            'aadhaar_number' => '12345',
        ])->assertUnprocessable()->assertJsonValidationErrors(['aadhaar_number']);

        $this->postJson('/api/v1/auth/register', [
            'name' => 'Bad File Driver',
            'email' => 'bad-file@example.test',
            'role' => 'driver',
            'password' => 'correct-horse-battery',
            'password_confirmation' => 'correct-horse-battery',
            'aadhaar_number' => '123456789012',
            'aadhaar_document' => \Illuminate\Http\UploadedFile::fake()->create('script.php', 10, 'application/x-php'),
        ])->assertUnprocessable()->assertJsonValidationErrors(['aadhaar_document']);

        $document = \Illuminate\Http\UploadedFile::fake()->image('aadhaar-front.png', 600, 400);

        $response = $this->post('/api/v1/auth/register', [
            'name' => 'KYC Driver',
            'email' => 'kyc-driver@example.test',
            'role' => 'driver',
            'password' => 'correct-horse-battery',
            'password_confirmation' => 'correct-horse-battery',
            'vehicle_name' => 'auto',
            'vehicle_reg_number' => 'AS-11-DC-4821',
            'vehicle_type' => 'Public Transport',
            'aadhaar_number' => '1234 5678 9012',
            'aadhaar_document' => $document,
        ], ['Accept' => 'application/json'])->assertCreated()
            ->assertJsonPath('account.aadhaar_masked', 'XXXX-XXXX-9012')
            ->assertJsonPath('account.has_aadhaar_document', true)
            ->assertJsonPath('account.driver_approval_status', 'pending')
            ->assertJsonMissingPath('account.aadhaar_number')
            ->assertJsonMissingPath('account.aadhaar_document_path');

        $driver = User::query()->where('email', 'kyc-driver@example.test')->firstOrFail();
        $rawStored = \Illuminate\Support\Facades\DB::table('users')
            ->where('id', $driver->id)
            ->value('aadhaar_number');
        $this->assertNotSame('123456789012', $rawStored);
        $this->assertSame('123456789012', $driver->aadhaar_number);
        $this->assertNotNull($driver->aadhaar_document_path);
        \Illuminate\Support\Facades\Storage::disk('local')->assertExists($driver->aadhaar_document_path);

        // Unapproved driver cannot go live
        $this->actingAs($driver)->postJson('/api/v1/location/enable', $this->position())
            ->assertForbidden();

        // Admin approves the driver; then driver can go live
        $admin = User::factory()->create(['role' => 'admin']);
        $this->actingAs($admin, 'sanctum')
            ->postJson("/api/v1/admin/drivers/{$driver->public_id}/approve")
            ->assertOk()
            ->assertJsonPath('driver_approval_status', 'approved');

        $driver->refresh();
        $this->actingAs($driver)->postJson('/api/v1/location/enable', $this->position())->assertOk();
        $this->getJson('/api/v1/locations/live')
            ->assertOk()
            ->assertJsonMissingPath('locations.0.aadhaar_number')
            ->assertJsonMissingPath('locations.0.aadhaar_masked')
            ->assertJsonMissingPath('locations.0.aadhaar_document_path');
        $this->assertNotEmpty($response->json('token'));

        // Non-admin cannot access Aadhaar document or approve drivers
        $this->actingAs($driver, 'sanctum')
            ->get("/api/v1/admin/drivers/{$driver->public_id}/aadhaar-document")
            ->assertForbidden();
        $this->actingAs($driver, 'sanctum')
            ->postJson("/api/v1/admin/drivers/{$driver->public_id}/approve")
            ->assertForbidden();

        // Admin can access Aadhaar document
        $this->actingAs($admin, 'sanctum')
            ->get("/api/v1/admin/drivers/{$driver->public_id}/aadhaar-document")
            ->assertOk()
            ->assertHeader('X-Content-Type-Options', 'nosniff');

        // Rejecting an approved live driver immediately takes them offline and blocks updates
        $this->actingAs($admin, 'sanctum')
            ->postJson("/api/v1/admin/drivers/{$driver->public_id}/reject", ['reason' => 'Blurry Aadhaar image'])
            ->assertOk()
            ->assertJsonPath('driver_approval_status', 'rejected')
            ->assertJsonPath('rejection_reason', 'Blurry Aadhaar image');
        $this->assertDatabaseMissing('live_locations', ['user_id' => $driver->id]);
        $this->actingAs($driver->fresh())->postJson('/api/v1/location/enable', $this->position())
            ->assertForbidden();
        $this->actingAs($driver->fresh())->postJson('/api/v1/location/update', $this->position())
            ->assertForbidden();
    }

    private function position(float $latitude = 47.6, float $longitude = -122.3, ?\Illuminate\Support\Carbon $observedAt = null): array
    {
        return [
            'latitude' => $latitude,
            'longitude' => $longitude,
            'accuracy' => 12.5,
            'observed_at' => ($observedAt ?? now())->toIso8601String(),
        ];
    }
}
