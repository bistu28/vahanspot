<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\LiveLocation;
use App\Models\User;
use App\Services\LocationSharingService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AdminMonitoringController extends Controller
{
    public function stats(): JsonResponse
    {
        $cutoffOnline = now()->subSeconds(60);

        $totalUsers = User::query()->where('role', 'user')->count();
        $trackingUsers = User::query()->where('role', 'user')->where('sharing_enabled', true)->count();
        $onlineUsers = User::query()
            ->where('role', 'user')
            ->where('sharing_enabled', true)
            ->whereHas('liveLocation', fn ($q) => $q->where('heartbeat_at', '>=', $cutoffOnline))
            ->count();

        $totalDrivers = User::query()->where('role', 'driver')->count();
        $onlineDrivers = User::query()
            ->where('role', 'driver')
            ->where('sharing_enabled', true)
            ->whereHas('liveLocation', fn ($q) => $q->where('heartbeat_at', '>=', $cutoffOnline))
            ->count();

        $availableDrivers = User::query()
            ->where('role', 'driver')
            ->where('sharing_enabled', true)
            ->where('driver_status', 'available')
            ->whereHas('liveLocation', fn ($q) => $q->where('heartbeat_at', '>=', $cutoffOnline))
            ->count();

        $busyDrivers = User::query()
            ->where('role', 'driver')
            ->where('driver_status', 'busy')
            ->count();

        $offlineDrivers = max(0, $totalDrivers - $onlineDrivers);
        $pendingDrivers = User::query()
            ->where('role', 'driver')
            ->where(fn ($q) => $q->whereNull('driver_approval_status')->orWhere('driver_approval_status', 'pending'))
            ->count();
        $rejectedDrivers = User::query()
            ->where('role', 'driver')
            ->where('driver_approval_status', 'rejected')
            ->count();

        return response()->json([
            'users' => [
                'total' => $totalUsers,
                'online' => $onlineUsers,
                'tracking' => $trackingUsers,
                'offline' => max(0, $totalUsers - $onlineUsers),
            ],
            'drivers' => [
                'total' => $totalDrivers,
                'online' => $onlineDrivers,
                'available' => $availableDrivers,
                'busy' => $busyDrivers,
                'offline' => $offlineDrivers,
                'pending' => $pendingDrivers,
                'rejected' => $rejectedDrivers,
            ],
            'server_time' => now()->toIso8601String(),
        ]);
    }

    public function liveUsers(Request $request): JsonResponse
    {
        $cutoffOnline = now()->subSeconds(60);
        $since = $request->query('since') ? Carbon::parse($request->query('since')) : null;

        $query = User::query()
            ->where('role', 'user')
            ->with(['liveLocation']);

        if ($since !== null) {
            $query->where(function ($q) use ($since): void {
                $q->where('updated_at', '>=', $since)
                    ->orWhereHas('liveLocation', fn ($lq) => $lq->where('heartbeat_at', '>=', $since));
            });
        }

        $users = $query->orderBy('name')->get()->map(function (User $user) use ($cutoffOnline): array {
            $location = $user->liveLocation;
            $hasLocation = $location !== null;
            $isOnline = $user->sharing_enabled && $hasLocation && $location->heartbeat_at->gte($cutoffOnline);
            $isStale = $hasLocation && !$isOnline;
            $speed = $location?->speed !== null ? (float) $location->speed : 0.0;

            $statusText = match (true) {
                !$user->sharing_enabled => 'Sharing Paused',
                !$hasLocation => 'No GPS Fix',
                $isOnline && $speed > 2.0 => 'Moving (' . round($speed) . ' km/h)',
                $isOnline => 'Stationary (Online)',
                $isStale => 'Offline (Last Known GPS)',
                default => 'Offline',
            };

            return [
                'id' => $user->public_id,
                'user_id' => $user->public_id,
                'name' => $user->name,
                'email' => $user->email,
                'phone' => $user->phone ?? '+91 98765 43210',
                'avatar' => $user->avatar,
                'role' => 'user',
                'sharing_enabled' => (bool) $user->sharing_enabled,
                'is_online' => $isOnline,
                'is_stale' => $isStale,
                'has_location' => $hasLocation,
                'activity_status' => $statusText,
                'device_info' => $location?->device_info ?? 'Android App / Web GPS',
                'latitude' => $location ? (float) $location->latitude : null,
                'longitude' => $location ? (float) $location->longitude : null,
                'accuracy' => $location?->accuracy !== null ? (float) $location->accuracy : 8.0,
                'speed' => $speed,
                'bearing' => $location?->bearing !== null ? (float) $location->bearing : 0.0,
                'observed_at' => $location ? $location->observed_at->toIso8601String() : null,
                'heartbeat_at' => $location ? $location->heartbeat_at->toIso8601String() : null,
                'sequence' => $location ? (int) $location->sequence : 0,
            ];
        });

        return response()->json([
            'users' => $users,
            'server_time' => now()->toIso8601String(),
        ]);
    }

    public function liveDrivers(Request $request): JsonResponse
    {
        $cutoffOnline = now()->subSeconds(60);
        $since = $request->query('since') ? Carbon::parse($request->query('since')) : null;

        $query = User::query()
            ->where('role', 'driver')
            ->with(['liveLocation']);

        if ($since !== null) {
            $query->where(function ($q) use ($since): void {
                $q->where('updated_at', '>=', $since)
                    ->orWhereHas('liveLocation', fn ($lq) => $lq->where('heartbeat_at', '>=', $since));
            });
        }

        $drivers = $query->orderBy('name')->get()->map(function (User $driver) use ($cutoffOnline): array {
            $location = $driver->liveLocation;
            $hasLocation = $location !== null;
            $isOnline = $driver->sharing_enabled && $hasLocation && $location->heartbeat_at->gte($cutoffOnline);
            $isStale = $hasLocation && !$isOnline;
            $speed = $location?->speed !== null ? (float) $location->speed : 0.0;

            $driverStatus = $driver->driver_status ?? ($isOnline ? 'available' : 'offline');

            return [
                'id' => $driver->public_id,
                'driver_id' => $driver->public_id,
                'name' => $driver->name,
                'email' => $driver->email,
                'phone' => $driver->phone ?? '+91 91234 56789',
                'avatar' => $driver->avatar,
                'role' => 'driver',
                'vehicle_name' => $driver->vehicle_name ?? 'Fleet Vehicle',
                'vehicle_reg_number' => $driver->vehicle_reg_number ?? 'DL-01-V-0001',
                'vehicle_type' => $driver->vehicle_type ?? 'Transport Vehicle',
                'aadhaar_masked' => $driver->maskedAadhaar(),
                'has_aadhaar_document' => $driver->hasAadhaarDocument(),
                'aadhaar_document_name' => $driver->aadhaar_document_name,
                'aadhaar_document_mime' => $driver->aadhaar_document_mime,
                'driver_approval_status' => $driver->driver_approval_status ?? 'pending',
                'approved_at' => $driver->approved_at?->toIso8601String(),
                'rejection_reason' => $driver->rejection_reason,
                'driver_status' => $driverStatus,
                'current_trip_status' => $driver->current_trip_status ?? ($speed > 2.0 ? 'En route • In Transit' : 'Standby / Idle'),
                'sharing_enabled' => (bool) $driver->sharing_enabled,
                'is_online' => $isOnline,
                'is_stale' => $isStale,
                'has_location' => $hasLocation,
                'device_info' => $location?->device_info ?? 'Android App / GPS Beacon',
                'latitude' => $location ? (float) $location->latitude : null,
                'longitude' => $location ? (float) $location->longitude : null,
                'accuracy' => $location?->accuracy !== null ? (float) $location->accuracy : 6.0,
                'speed' => $speed,
                'bearing' => $location?->bearing !== null ? (float) $location->bearing : 0.0,
                'observed_at' => $location ? $location->observed_at->toIso8601String() : null,
                'heartbeat_at' => $location ? $location->heartbeat_at->toIso8601String() : null,
                'sequence' => $location ? (int) $location->sequence : 0,
            ];
        });

        return response()->json([
            'drivers' => $drivers,
            'server_time' => now()->toIso8601String(),
        ]);
    }

    public function aadhaarDocument(string $driverPublicId): StreamedResponse
    {
        $driver = User::query()
            ->where('public_id', $driverPublicId)
            ->where('role', 'driver')
            ->firstOrFail();

        if (! $driver->hasAadhaarDocument() || ! Storage::disk('local')->exists($driver->aadhaar_document_path)) {
            abort(404, 'Aadhaar document not found.');
        }

        $safeName = preg_replace('/[^A-Za-z0-9._-]/', '_', (string) ($driver->aadhaar_document_name ?: 'aadhaar-document'));
        $mime = $driver->aadhaar_document_mime ?: 'application/octet-stream';

        return Storage::disk('local')->response($driver->aadhaar_document_path, $safeName, [
            'Content-Type' => $mime,
            'Content-Disposition' => 'inline; filename="' . $safeName . '"',
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store, max-age=0',
        ]);
    }

    public function approveDriver(Request $request, string $driverPublicId): JsonResponse
    {
        $driver = User::query()
            ->where('public_id', $driverPublicId)
            ->where('role', 'driver')
            ->firstOrFail();

        $driver->driver_approval_status = 'approved';
        $driver->approved_at = now();
        $driver->approved_by = $request->user()->id;
        $driver->rejection_reason = null;
        $driver->save();

        return response()->json([
            'driver_id' => $driver->public_id,
            'driver_approval_status' => $driver->driver_approval_status,
            'approved_at' => $driver->approved_at->toIso8601String(),
            'rejection_reason' => null,
            'message' => 'Driver approved and can now go live.',
        ]);
    }

    public function rejectDriver(Request $request, string $driverPublicId, LocationSharingService $locations): JsonResponse
    {
        $validated = $request->validate([
            'reason' => ['nullable', 'string', 'max:255'],
        ]);

        $driver = User::query()
            ->where('public_id', $driverPublicId)
            ->where('role', 'driver')
            ->firstOrFail();

        $driver->driver_approval_status = 'rejected';
        $driver->approved_at = null;
        $driver->approved_by = $request->user()->id;
        $driver->rejection_reason = isset($validated['reason']) && trim($validated['reason']) !== ''
            ? trim($validated['reason'])
            : null;
        $driver->save();

        // Immediately remove the driver from live map if currently sharing
        $locations->disable($driver);

        return response()->json([
            'driver_id' => $driver->public_id,
            'driver_approval_status' => $driver->driver_approval_status,
            'approved_at' => null,
            'rejection_reason' => $driver->rejection_reason,
            'message' => 'Driver rejected and cannot go live.',
        ]);
    }
}
