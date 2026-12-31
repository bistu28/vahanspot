<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Location\LiveLocationsRequest;
use App\Http\Requests\Location\LocationPositionRequest;
use App\Models\LiveLocation;
use App\Services\LocationSharingService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

class LocationController extends Controller
{
    public function enable(LocationPositionRequest $request, LocationSharingService $locations): JsonResponse
    {
        return response()->json($locations->enable($request->user(), $request->validated()));
    }

    public function update(LocationPositionRequest $request, LocationSharingService $locations): JsonResponse
    {
        return response()->json($locations->update($request->user(), $request->validated()));
    }

    public function disable(Request $request, LocationSharingService $locations): JsonResponse
    {
        return response()->json($locations->disable($request->user()));
    }

    public function heartbeat(Request $request, LocationSharingService $locations): JsonResponse
    {
        $locations->heartbeat($request->user());

        return response()->json(['sharing_enabled' => true, 'received_at' => now()->toIso8601String()]);
    }

    public function live(LiveLocationsRequest $request): JsonResponse
    {
        $validated = $request->validated();

        $locations = LiveLocation::query()
            ->whereHas('user', fn ($query) => $query->where('sharing_enabled', true))
            ->where('heartbeat_at', '>=', now()->subSeconds(max(30, (int) config('location.ttl_seconds', 120))));

        if ($validated !== []) {
            $locations->whereBetween('latitude', [$validated['south'], $validated['north']]);

            if ($validated['west'] <= $validated['east']) {
                $locations->whereBetween('longitude', [$validated['west'], $validated['east']]);
            } else {
                $locations->where(function ($query) use ($validated): void {
                    $query->where('longitude', '>=', $validated['west'])
                        ->orWhere('longitude', '<=', $validated['east']);
                });
            }
        }

        $markers = $locations->with('user:id,public_id,name,role,vehicle_name,vehicle_reg_number,vehicle_type')
            ->get()
            ->map(fn (LiveLocation $location): array => [
                'id' => $location->user->public_id,
                'role' => $location->user->role,
                'name' => $location->user->name,
                'vehicle_name' => $location->user->vehicle_name,
                'vehicle_reg_number' => $location->user->vehicle_reg_number,
                'vehicle_type' => $location->user->vehicle_type,
                'latitude' => (float) $location->latitude,
                'longitude' => (float) $location->longitude,
                'observed_at' => Carbon::parse($location->observed_at)->toIso8601String(),
                'sequence' => (int) $location->sequence,
            ])
            ->values();

        return response()->json(['locations' => $markers]);
    }
}
