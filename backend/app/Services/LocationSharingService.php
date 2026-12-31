<?php

namespace App\Services;

use App\Events\DriverLocationRemoved;
use App\Events\DriverLocationUpdated;
use App\Events\LiveLocationRemoved;
use App\Events\LiveLocationUpdated;
use App\Events\UserLocationRemoved;
use App\Events\UserLocationUpdated;
use App\Models\LiveLocation;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Redis;
use Throwable;

class LocationSharingService
{
    public function enable(User $account, array $position): array
    {
        [$user, $location, $changed] = DB::transaction(function () use ($account, $position): array {
            $user = User::query()->lockForUpdate()->findOrFail($account->id);
            $this->ensureDriverApproved($user);
            $user->sharing_enabled = true;
            $user->save();

            [$location, $changed] = $this->storePosition($user, $position);

            return [$user, $location, $changed];
        }, 5);

        if ($changed) {
            $marker = $this->marker($user, $location);
            $this->cacheLiveLocation($marker);
            $this->publish(new LiveLocationUpdated($marker));
            if ($user->role === 'driver') {
                $this->publish(new DriverLocationUpdated($this->adminDriverPayload($user, $location)));
            } else {
                $this->publish(new UserLocationUpdated($this->adminUserPayload($user, $location)));
            }
        }

        return [
            'sharing_enabled' => true,
            'location' => $this->marker($user, $location),
            'received_at' => $location->heartbeat_at->toIso8601String(),
        ];
    }

    public function update(User $account, array $position): array
    {
        [$user, $location, $changed] = DB::transaction(function () use ($account, $position): array {
            $user = User::query()->lockForUpdate()->findOrFail($account->id);
            $this->ensureDriverApproved($user);

            abort_unless($user->sharing_enabled, 409, 'Location sharing is OFF.');

            [$location, $changed] = $this->storePosition($user, $position);

            return [$user, $location, $changed];
        }, 5);

        if ($changed) {
            $marker = $this->marker($user, $location);
            $this->cacheLiveLocation($marker);
            $this->publish(new LiveLocationUpdated($marker));
            if ($user->role === 'driver') {
                $this->publish(new DriverLocationUpdated($this->adminDriverPayload($user, $location)));
            } else {
                $this->publish(new UserLocationUpdated($this->adminUserPayload($user, $location)));
            }
        }

        return [
            'sharing_enabled' => true,
            'location' => $this->marker($user, $location),
            'received_at' => $location->heartbeat_at->toIso8601String(),
        ];
    }

    public function disable(User $account): array
    {
        [$user, $hadPresence] = DB::transaction(function () use ($account): array {
            $user = User::query()->lockForUpdate()->findOrFail($account->id);
            $location = LiveLocation::query()->where('user_id', $user->id)->lockForUpdate()->first();
            $hadPresence = $user->sharing_enabled || $location !== null;

            if ($hadPresence) {
                $user->sharing_enabled = false;
                $user->location_revision++;
                $user->save();
                $location?->delete();
            }

            return [$user, $hadPresence];
        }, 5);

        if ($hadPresence) {
            $this->removeCachedLiveLocation($user->public_id);
            $this->publish(new LiveLocationRemoved($user->public_id, (int) $user->location_revision));
            if ($user->role === 'driver') {
                $this->publish(new DriverLocationRemoved($user->public_id, (int) $user->location_revision));
            } else {
                $this->publish(new UserLocationRemoved($user->public_id, (int) $user->location_revision));
            }
        }

        return ['sharing_enabled' => false];
    }

    public function heartbeat(User $account): void
    {
        DB::transaction(function () use ($account): void {
            $user = User::query()->lockForUpdate()->findOrFail($account->id);
            $this->ensureDriverApproved($user);
            abort_unless($user->sharing_enabled, 409, 'Location sharing is OFF.');

            $location = LiveLocation::query()->where('user_id', $user->id)->lockForUpdate()->first();
            abort_if($location === null, 409, 'No current location is published.');

            $location->heartbeat_at = now();
            $location->save();
        }, 5);
    }

    public function expireStale(): int
    {
        $cutoff = now()->subSeconds(max(30, (int) config('location.ttl_seconds', 300)));
        $accountIds = LiveLocation::query()
            ->where('heartbeat_at', '<=', $cutoff)
            ->pluck('user_id');
        $removed = 0;

        foreach ($accountIds as $accountId) {
            $eventData = DB::transaction(function () use ($accountId, $cutoff): ?array {
                $user = User::query()->lockForUpdate()->find($accountId);
                if ($user === null) {
                    return null;
                }

                $location = LiveLocation::query()
                    ->where('user_id', $user->id)
                    ->lockForUpdate()
                    ->first();

                if ($location === null || $location->heartbeat_at->gt($cutoff)) {
                    return null;
                }

                $user->sharing_enabled = false;
                $user->location_revision++;
                $user->save();
                $location->delete();

                return [$user->public_id, (int) $user->location_revision, $user->role];
            }, 5);

            if ($eventData !== null) {
                [$publicId, $seq, $role] = $eventData;
                $this->removeCachedLiveLocation($publicId);
                $this->publish(new LiveLocationRemoved($publicId, $seq));
                if ($role === 'driver') {
                    $this->publish(new DriverLocationRemoved($publicId, $seq));
                } else {
                    $this->publish(new UserLocationRemoved($publicId, $seq));
                }
                $removed++;
            }
        }

        return $removed;
    }

    private function cacheLiveLocation(array $marker): void
    {
        try {
            $ttl = max(30, (int) config('location.ttl_seconds', 120));
            $redis = Redis::connection();
            $redis->setex(
                'vahanspot:live_locations:' . $marker['id'],
                $ttl,
                json_encode($marker, JSON_UNESCAPED_SLASHES),
            );
            $redis->geoadd(
                'vahanspot:live_locations:geo',
                (float) $marker['longitude'],
                (float) $marker['latitude'],
                $marker['id'],
            );
        } catch (Throwable $exception) {
            Log::warning('Redis live-location cache update failed', [
                'account_id' => $marker['id'],
            ]);
        }
    }

    private function removeCachedLiveLocation(string $publicId): void
    {
        try {
            $redis = Redis::connection();
            $redis->del('vahanspot:live_locations:' . $publicId);
            $redis->zrem('vahanspot:live_locations:geo', $publicId);
        } catch (Throwable $exception) {
            Log::warning('Redis live-location cache removal failed', [
                'account_id' => $publicId,
            ]);
        }
    }

    private function storePosition(User $user, array $position): array
    {
        $observedAt = Carbon::parse($position['observed_at']);
        $location = LiveLocation::query()->where('user_id', $user->id)->lockForUpdate()->first();

        if ($location !== null && $location->observed_at->greaterThanOrEqualTo($observedAt)) {
            $location->heartbeat_at = now();
            if (isset($position['speed'])) $location->speed = $position['speed'];
            if (isset($position['bearing'])) $location->bearing = $position['bearing'];
            if (isset($position['device_info'])) $location->device_info = $position['device_info'];
            $location->save();

            return [$location, false];
        }

        $user->location_revision++;
        $user->save();

        $location ??= new LiveLocation;
        $location->user()->associate($user);
        $location->fill([
            'latitude' => $position['latitude'],
            'longitude' => $position['longitude'],
            'accuracy' => $position['accuracy'] ?? null,
            'speed' => $position['speed'] ?? null,
            'bearing' => $position['bearing'] ?? null,
            'device_info' => $position['device_info'] ?? null,
            'altitude' => $position['altitude'] ?? null,
            'tracking_session_id' => $position['tracking_session_id'] ?? null,
            'observed_at' => $observedAt,
            'heartbeat_at' => now(),
            'sequence' => $user->location_revision,
        ]);
        $location->save();

        return [$location, true];
    }

    public function adminUserPayload(User $user, LiveLocation $location): array
    {
        $isOnline = $user->sharing_enabled && $location->heartbeat_at->diffInSeconds(now()) < 60;
        $speed = $location->speed !== null ? (float) $location->speed : 0.0;

        return [
            'id' => $user->public_id,
            'user_id' => $user->public_id,
            'name' => $user->name,
            'email' => $user->email,
            'phone' => $user->phone ?? '+91 98765 43210',
            'avatar' => $user->avatar,
            'role' => $user->role,
            'latitude' => (float) $location->latitude,
            'longitude' => (float) $location->longitude,
            'accuracy' => $location->accuracy !== null ? (float) $location->accuracy : 8.5,
            'speed' => $speed,
            'bearing' => $location->bearing !== null ? (float) $location->bearing : 0.0,
            'device_info' => $location->device_info ?? 'Android App (High Accuracy)',
            'observed_at' => $location->observed_at->toIso8601String(),
            'heartbeat_at' => $location->heartbeat_at->toIso8601String(),
            'sequence' => (int) $location->sequence,
            'is_online' => $isOnline,
            'sharing_enabled' => (bool) $user->sharing_enabled,
            'activity_status' => $speed > 2.0 ? 'Moving (' . round($speed) . ' km/h)' : 'Stationary',
        ];
    }

    public function adminDriverPayload(User $user, LiveLocation $location): array
    {
        $isOnline = $user->sharing_enabled && $location->heartbeat_at->diffInSeconds(now()) < 60;
        $speed = $location->speed !== null ? (float) $location->speed : 0.0;

        return [
            'id' => $user->public_id,
            'driver_id' => $user->public_id,
            'name' => $user->name,
            'email' => $user->email,
            'phone' => $user->phone ?? '+91 91234 56789',
            'avatar' => $user->avatar,
            'role' => $user->role,
            'vehicle_name' => $user->vehicle_name ?? 'Fleet Vehicle',
            'vehicle_reg_number' => $user->vehicle_reg_number ?? 'DL-01-V-0001',
            'vehicle_type' => $user->vehicle_type ?? 'Transport Vehicle',
            'driver_status' => $user->driver_status ?? ($isOnline ? 'available' : 'offline'),
            'current_trip_status' => $user->current_trip_status ?? ($speed > 2.0 ? 'En route • Moving' : 'Standby / Idle'),
            'latitude' => (float) $location->latitude,
            'longitude' => (float) $location->longitude,
            'accuracy' => $location->accuracy !== null ? (float) $location->accuracy : 6.0,
            'speed' => $speed,
            'bearing' => $location->bearing !== null ? (float) $location->bearing : 0.0,
            'device_info' => $location->device_info ?? 'Android GPS Unit',
            'observed_at' => $location->observed_at->toIso8601String(),
            'heartbeat_at' => $location->heartbeat_at->toIso8601String(),
            'sequence' => (int) $location->sequence,
            'is_online' => $isOnline,
            'sharing_enabled' => (bool) $user->sharing_enabled,
        ];
    }

    private function marker(User $user, LiveLocation $location): array
    {
        return [
            'id' => $user->public_id,
            'role' => $user->role,
            'name' => $user->name,
            'vehicle_name' => $user->vehicle_name,
            'vehicle_reg_number' => $user->vehicle_reg_number,
            'vehicle_type' => $user->vehicle_type,
            'latitude' => (float) $location->latitude,
            'longitude' => (float) $location->longitude,
            'observed_at' => $location->observed_at->toIso8601String(),
            'sequence' => (int) $location->sequence,
        ];
    }

    private function ensureDriverApproved(User $user): void
    {
        if ($user->isApprovedDriver()) {
            return;
        }

        $message = $user->driver_approval_status === 'rejected'
            ? 'Your driver account was rejected by an admin and cannot go live.'
            : 'Your driver account is pending admin approval before you can go live.';

        abort(403, $message);
    }

    private function publish(object $event): void
    {
        try {
            event($event);
        } catch (Throwable) {
            Log::warning('A live-map event could not be delivered; clients will refresh from the API.');
        }
    }
}
