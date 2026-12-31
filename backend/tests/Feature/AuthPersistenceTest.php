<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AuthPersistenceTest extends TestCase
{
    use RefreshDatabase;

    public function test_login_returns_bearer_and_refresh_tokens(): void
    {
        $user = User::factory()->create([
            'email' => 'driver-token@example.test',
            'role' => 'driver',
            'password' => 'secret-password-123',
        ]);

        $response = $this->postJson('/api/v1/auth/login', [
            'email' => 'driver-token@example.test',
            'password' => 'secret-password-123',
            'role' => 'driver',
        ]);

        $response->assertOk()
            ->assertJsonPath('account.role', 'driver')
            ->assertJsonStructure([
                'account' => ['id', 'name', 'email', 'role'],
                'token',
                'refresh_token',
                'token_type',
                'expires_at',
            ]);

        $token = $response->json('token');
        $refreshToken = $response->json('refresh_token');

        // Verify Bearer token works for protected route without cookies or CSRF
        $meResponse = $this->withHeader('Authorization', "Bearer {$token}")
            ->getJson('/api/v1/auth/me');

        $meResponse->assertOk()
            ->assertJsonPath('account.email', 'driver-token@example.test');

        // Verify Refresh Token works to obtain a new token pair
        $refreshResponse = $this->postJson('/api/v1/auth/refresh', [
            'refresh_token' => $refreshToken,
        ]);

        $refreshResponse->assertOk()
            ->assertJsonStructure([
                'account',
                'token',
                'refresh_token',
                'token_type',
                'expires_at',
            ]);

        $newToken = $refreshResponse->json('token');
        $this->assertNotEquals($token, $newToken);

        // Verify old refresh token is revoked
        $invalidRefresh = $this->postJson('/api/v1/auth/refresh', [
            'refresh_token' => $refreshToken,
        ]);
        $invalidRefresh->assertStatus(401);
    }

    public function test_bearer_token_can_publish_location(): void
    {
        $user = User::factory()->create(['role' => 'user']);
        $token = $user->createToken('test-token')->plainTextToken;

        $response = $this->withHeader('Authorization', "Bearer {$token}")
            ->postJson('/api/v1/location/enable', [
                'latitude' => 28.6139,
                'longitude' => 77.2090,
                'accuracy' => 10.0,
                'observed_at' => now()->toIso8601String(),
            ]);

        $response->assertOk()
            ->assertJsonPath('sharing_enabled', true);

        $this->assertDatabaseHas('live_locations', [
            'user_id' => $user->id,
            'latitude' => 28.6139,
            'longitude' => 77.2090,
        ]);
    }
}

