<?php

namespace Tests\Feature;

use App\Events\DriverLocationUpdated;
use App\Events\UserLocationUpdated;
use App\Models\LiveLocation;
use App\Models\User;
use App\Services\LocationSharingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Tests\TestCase;

class AdminMonitoringTest extends TestCase
{
    use RefreshDatabase;

    public function test_unauthenticated_request_is_denied(): void
    {
        $this->getJson('/api/v1/admin/stats')->assertUnauthorized();
        $this->getJson('/api/v1/admin/users/live')->assertUnauthorized();
        $this->getJson('/api/v1/admin/drivers/live')->assertUnauthorized();
    }

    public function test_non_admin_roles_are_forbidden(): void
    {
        $regularUser = User::factory()->create(['role' => 'user']);
        $driver = User::factory()->create(['role' => 'driver']);

        $this->actingAs($regularUser, 'sanctum')->getJson('/api/v1/admin/stats')->assertForbidden();
        $this->actingAs($regularUser, 'sanctum')->getJson('/api/v1/admin/users/live')->assertForbidden();
        $this->actingAs($regularUser, 'sanctum')->getJson('/api/v1/admin/drivers/live')->assertForbidden();

        $this->actingAs($driver, 'sanctum')->getJson('/api/v1/admin/stats')->assertForbidden();
        $this->actingAs($driver, 'sanctum')->getJson('/api/v1/admin/users/live')->assertForbidden();
        $this->actingAs($driver, 'sanctum')->getJson('/api/v1/admin/drivers/live')->assertForbidden();
    }

    public function test_admin_can_retrieve_live_stats(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);

        // Create 2 users and 2 drivers
        $user1 = User::factory()->create(['role' => 'user', 'sharing_enabled' => true]);
        LiveLocation::create([
            'user_id' => $user1->id,
            'latitude' => 26.1445,
            'longitude' => 91.7362,
            'accuracy' => 5.0,
            'speed' => 3.5,
            'bearing' => 90.0,
            'observed_at' => now(),
            'heartbeat_at' => now(),
            'sequence' => 1,
        ]);

        $user2 = User::factory()->create(['role' => 'user', 'sharing_enabled' => false]);

        $driver1 = User::factory()->create([
            'role' => 'driver',
            'driver_status' => 'available',
            'sharing_enabled' => true,
            'vehicle_name' => 'Tata Ace',
            'vehicle_reg_number' => 'AS-01-EE-9012',
            'vehicle_type' => 'Mini Truck',
        ]);
        LiveLocation::create([
            'user_id' => $driver1->id,
            'latitude' => 26.1550,
            'longitude' => 91.7500,
            'accuracy' => 4.5,
            'speed' => 28.0,
            'bearing' => 180.0,
            'observed_at' => now(),
            'heartbeat_at' => now(),
            'sequence' => 1,
        ]);

        $response = $this->actingAs($admin, 'sanctum')->getJson('/api/v1/admin/stats');
        $response->assertOk()
            ->assertJsonPath('users.total', 2)
            ->assertJsonPath('users.online', 1)
            ->assertJsonPath('users.tracking', 1)
            ->assertJsonPath('users.offline', 1)
            ->assertJsonPath('drivers.total', 1)
            ->assertJsonPath('drivers.online', 1)
            ->assertJsonPath('drivers.available', 1)
            ->assertJsonPath('drivers.offline', 0);
    }

    public function test_admin_can_retrieve_live_users_with_telematics_and_phone(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);

        $user = User::factory()->create([
            'name' => 'Test User',
            'email' => 'testuser@example.test',
            'role' => 'user',
            'phone' => '+91 98765 43210',
            'sharing_enabled' => true,
        ]);

        LiveLocation::create([
            'user_id' => $user->id,
            'latitude' => 26.1445,
            'longitude' => 91.7362,
            'accuracy' => 5.2,
            'speed' => 12.4,
            'bearing' => 45.0,
            'device_info' => 'Android App v1.2',
            'observed_at' => now(),
            'heartbeat_at' => now(),
            'sequence' => 2,
        ]);

        $response = $this->actingAs($admin, 'sanctum')->getJson('/api/v1/admin/users/live');
        $response->assertOk()
            ->assertJsonCount(1, 'users')
            ->assertJsonPath('users.0.name', 'Test User')
            ->assertJsonPath('users.0.phone', '+91 98765 43210')
            ->assertJsonPath('users.0.latitude', 26.1445)
            ->assertJsonPath('users.0.longitude', 91.7362)
            ->assertJsonPath('users.0.speed', 12.4)
            ->assertJsonPath('users.0.bearing', 45)
            ->assertJsonPath('users.0.device_info', 'Android App v1.2')
            ->assertJsonPath('users.0.is_online', true);
    }

    public function test_admin_can_retrieve_live_drivers_with_vehicle_details(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);

        $driver = User::factory()->create([
            'name' => 'Rajesh Sharma',
            'email' => 'driver@example.test',
            'role' => 'driver',
            'phone' => '+91 98540 12345',
            'vehicle_name' => 'Mahindra Bolero Maxi Truck',
            'vehicle_reg_number' => 'AS-11-DC-4821',
            'vehicle_type' => 'Pickup Truck',
            'aadhaar_number' => '987654321098',
            'aadhaar_document_path' => 'aadhaar-kyc/sample.png',
            'aadhaar_document_name' => 'sample.png',
            'aadhaar_document_mime' => 'image/png',
            'driver_status' => 'available',
            'current_trip_status' => 'Standby • Ready for Dispatch',
            'sharing_enabled' => true,
        ]);

        LiveLocation::create([
            'user_id' => $driver->id,
            'latitude' => 26.1445,
            'longitude' => 91.7362,
            'accuracy' => 4.8,
            'speed' => 22.0,
            'bearing' => 90.0,
            'device_info' => 'Android App Tracker',
            'observed_at' => now(),
            'heartbeat_at' => now(),
            'sequence' => 5,
        ]);

        $response = $this->actingAs($admin, 'sanctum')->getJson('/api/v1/admin/drivers/live');
        $response->assertOk()
            ->assertJsonCount(1, 'drivers')
            ->assertJsonPath('drivers.0.name', 'Rajesh Sharma')
            ->assertJsonPath('drivers.0.phone', '+91 98540 12345')
            ->assertJsonPath('drivers.0.vehicle_name', 'Mahindra Bolero Maxi Truck')
            ->assertJsonPath('drivers.0.vehicle_reg_number', 'AS-11-DC-4821')
            ->assertJsonPath('drivers.0.vehicle_type', 'Pickup Truck')
            ->assertJsonPath('drivers.0.aadhaar_masked', 'XXXX-XXXX-1098')
            ->assertJsonPath('drivers.0.has_aadhaar_document', true)
            ->assertJsonPath('drivers.0.aadhaar_document_name', 'sample.png')
            ->assertJsonMissingPath('drivers.0.aadhaar_number')
            ->assertJsonMissingPath('drivers.0.aadhaar_document_path')
            ->assertJsonPath('drivers.0.driver_status', 'available')
            ->assertJsonPath('drivers.0.speed', 22)
            ->assertJsonPath('drivers.0.bearing', 90)
            ->assertJsonPath('drivers.0.is_online', true);
    }

    public function test_location_updates_broadcast_to_admin_channels(): void
    {
        Event::fake([UserLocationUpdated::class, DriverLocationUpdated::class]);

        $driver = User::factory()->create([
            'role' => 'driver',
            'driver_approval_status' => 'approved',
            'vehicle_name' => 'Tata Ace',
            'vehicle_reg_number' => 'AS-01-EE-9012',
            'vehicle_type' => 'Mini Truck',
        ]);

        $service = app(LocationSharingService::class);
        $service->enable($driver, [
            'latitude' => 26.1550,
            'longitude' => 91.7500,
            'accuracy' => 5.0,
            'speed' => 15.0,
            'bearing' => 120.0,
            'observed_at' => now()->toIso8601String(),
        ]);

        Event::assertDispatched(DriverLocationUpdated::class, function ($event) use ($driver) {
            $channels = $event->broadcastOn();
            $data = $event->broadcastWith();
            return $channels[0]->name === 'admin.drivers.live'
                && $event->broadcastAs() === 'driver.location.updated'
                && $data['id'] === $driver->public_id
                && $data['vehicle_reg_number'] === 'AS-01-EE-9012';
        });

        $user = User::factory()->create(['role' => 'user']);
        $service->enable($user, [
            'latitude' => 26.1400,
            'longitude' => 91.7300,
            'accuracy' => 6.0,
            'speed' => 5.0,
            'bearing' => 45.0,
            'observed_at' => now()->toIso8601String(),
        ]);

        Event::assertDispatched(UserLocationUpdated::class, function ($event) use ($user) {
            $channels = $event->broadcastOn();
            $data = $event->broadcastWith();
            return $channels[0]->name === 'admin.users.live'
                && $event->broadcastAs() === 'user.location.updated'
                && $data['id'] === $user->public_id;
        });
    }
}
