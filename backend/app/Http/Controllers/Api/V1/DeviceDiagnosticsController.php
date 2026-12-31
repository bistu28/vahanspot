<?php

namespace App\Http\Controllers\Api\V1;

use App\Events\DiagnosticCommandRequested;
use App\Events\DiagnosticEventReceived;
use App\Http\Controllers\Controller;
use App\Models\DiagnosticDevice;
use App\Models\DiagnosticEvent;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class DeviceDiagnosticsController extends Controller
{
    public function createPairingCode(Request $request): JsonResponse
    {
        $code = (string) random_int(10000000, 99999999);
        DB::table('diagnostic_pairing_codes')->insert([
            'created_by' => $request->user()->id,
            'code_hash' => hash('sha256', $code),
            'expires_at' => now()->addMinutes(5),
            'created_at' => now(), 'updated_at' => now(),
        ]);

        return response()->json(['code' => $code, 'expires_at' => now()->addMinutes(5)->toIso8601String()]);
    }

    public function pair(Request $request): JsonResponse
    {
        $data = $request->validate([
            'code' => ['required', 'digits:8'], 'name' => ['required', 'string', 'max:120'],
            'model' => ['nullable', 'string', 'max:120'], 'android_version' => ['nullable', 'string', 'max:40'],
            'app_version' => ['nullable', 'string', 'max:40'],
        ]);
        $codeHash = hash('sha256', $data['code']);
        $token = Str::random(64);
        $device = DB::transaction(function () use ($request, $data, $codeHash, $token): DiagnosticDevice {
            $pairing = DB::table('diagnostic_pairing_codes')->where('code_hash', $codeHash)->lockForUpdate()->first();
            abort_unless($pairing && ! $pairing->used_at && now()->lt($pairing->expires_at), 422, 'Pairing code is invalid or expired.');
            DB::table('diagnostic_pairing_codes')->where('id', $pairing->id)->update(['used_at' => now(), 'updated_at' => now()]);

            return DiagnosticDevice::create([
                'device_uuid' => (string) Str::uuid(), 'user_id' => $request->user()->id,
                'name' => $data['name'], 'model' => $data['model'] ?? null,
                'android_version' => $data['android_version'] ?? null, 'app_version' => $data['app_version'] ?? null,
                'credential_hash' => hash('sha256', $token), 'credential_expires_at' => now()->addDay(), 'last_seen_at' => now(),
            ]);
        });

        return response()->json(['device_id' => $device->device_uuid, 'device_token' => $token,
            'session_id' => (string) Str::uuid(), 'expires_at' => $device->credential_expires_at->toIso8601String()], 201);
    }

    public function ingest(Request $request): JsonResponse
    {
        $data = $request->validate([
            'session_id' => ['required', 'uuid'], 'events' => ['required', 'array', 'min:1', 'max:50'],
            'events.*.type' => ['required', 'string', 'regex:/^[a-zA-Z0-9_.:-]{1,80}$/'],
            'events.*.occurred_at' => ['required', 'date'], 'events.*.payload' => ['nullable', 'array'],
        ]);
        /** @var DiagnosticDevice $device */
        $device = $request->attributes->get('diagnostic_device');
        $device->forceFill(['last_session_id' => $data['session_id']])->save();
        $created = [];
        foreach ($data['events'] as $item) {
            $payload = $this->sanitize($item['payload'] ?? []);
            $event = DiagnosticEvent::create([
                'device_id' => $device->id, 'session_id' => $data['session_id'], 'event_type' => $item['type'],
                'payload' => $payload, 'occurred_at' => $item['occurred_at'], 'created_at' => now(),
            ]);
            $created[] = ['id' => $event->id, 'type' => $event->event_type, 'occurred_at' => $event->occurred_at->toIso8601String(), 'payload' => $payload];
            broadcast(new DiagnosticEventReceived($device->device_uuid, end($created)));
        }

        return response()->json(['accepted' => count($created), 'received_at' => now()->toIso8601String()]);
    }

    public function devices(): JsonResponse
    {
        $devices = DiagnosticDevice::query()->whereNull('revoked_at')->latest('last_seen_at')->get();

        return response()->json(['devices' => $devices->map(fn ($device) => [
            'id' => $device->device_uuid, 'name' => $device->name, 'model' => $device->model,
            'android_version' => $device->android_version, 'app_version' => $device->app_version,
            'online' => $device->last_seen_at?->gt(now()->subSeconds(90)) ?? false,
            'last_seen_at' => $device->last_seen_at?->toIso8601String(), 'session_id' => $device->last_session_id,
        ])]);
    }

    public function events(string $deviceUuid, Request $request): JsonResponse
    {
        $device = DiagnosticDevice::query()->where('device_uuid', $deviceUuid)->firstOrFail();
        $events = $device->events()->when($request->filled('after'), fn ($q) => $q->where('id', '>', (int) $request->query('after')))
            ->when($request->filled('type'), fn ($q) => $q->where('event_type', $request->query('type')))
            ->latest('id')->limit(200)->get()->reverse()->values();

        return response()->json(['events' => $events->map(fn ($event) => [
            'id' => $event->id, 'session_id' => $event->session_id, 'type' => $event->event_type,
            'occurred_at' => $event->occurred_at?->toIso8601String(), 'payload' => $event->payload,
        ])]);
    }

    public function revoke(string $deviceUuid): JsonResponse
    {
        DiagnosticDevice::query()->where('device_uuid', $deviceUuid)->firstOrFail()->forceFill([
            'revoked_at' => now(), 'credential_hash' => null, 'credential_expires_at' => now(),
        ])->save();

        return response()->json(['revoked' => true]);
    }

    public function command(string $deviceUuid, Request $request): JsonResponse
    {
        $data = $request->validate(['command' => ['required', 'in:snapshot,backend_health,permission_snapshot,reverb_check']]);
        $device = DiagnosticDevice::query()->where('device_uuid', $deviceUuid)->whereNull('revoked_at')->firstOrFail();
        $id = (string) Str::uuid();
        $payload = ['id' => $id, 'command' => $data['command'], 'requested_at' => now()->toIso8601String()];
        $event = DiagnosticEvent::create(['device_id' => $device->id, 'session_id' => $device->last_session_id ?? (string) Str::uuid(), 'event_type' => 'command.requested', 'payload' => $payload, 'occurred_at' => now(), 'created_at' => now()]);
        broadcast(new DiagnosticCommandRequested($device->device_uuid, $payload));

        return response()->json(['accepted' => true, 'command_id' => $id, 'event_id' => $event->id], 202);
    }

    public function disconnectDevice(Request $request): JsonResponse
    {
        /** @var DiagnosticDevice $device */
        $device = $request->attributes->get('diagnostic_device');
        $device->forceFill(['revoked_at' => now(), 'credential_hash' => null, 'credential_expires_at' => now()])->save();

        return response()->json(['disconnected' => true]);
    }

    public function broadcastAuth(Request $request): JsonResponse
    {
        $data = $request->validate(['socket_id' => ['required', 'regex:/^\d+\.\d+$/'], 'channel_name' => ['required', 'string', 'max:200']]);
        $channel = $data['channel_name'];
        $deviceUuid = str_starts_with($channel, 'private-diagnostics.device.') ? substr($channel, strlen('private-diagnostics.device.')) : '';
        abort_unless($deviceUuid && DiagnosticDevice::query()->where('device_uuid', $deviceUuid)->whereNull('revoked_at')->exists(), 403);

        return $this->signChannel($data['socket_id'], $channel);
    }

    public function deviceBroadcastAuth(Request $request): JsonResponse
    {
        $data = $request->validate(['socket_id' => ['required', 'regex:/^\d+\.\d+$/'], 'channel_name' => ['required', 'string', 'max:200']]);
        /** @var DiagnosticDevice $device */
        $device = $request->attributes->get('diagnostic_device');
        abort_unless($data['channel_name'] === 'private-diagnostics.device.'.$device->device_uuid, 403);

        return $this->signChannel($data['socket_id'], $data['channel_name']);
    }

    private function sanitize(array $payload): array
    {
        $coordinateConsent = ($payload['coordinate_consent'] ?? false) === true;
        $blocked = ['password', 'cookie', 'set-cookie', 'authorization', 'token', 'access_token', 'refresh_token', 'device_token', 'secret', 'api_key', 'csrf', 'xsrf-token', 'latitude', 'longitude', 'lat', 'lng', 'coordinates'];
        $clean = [];
        foreach (array_slice($payload, 0, 30, true) as $key => $value) {
            $keyName = strtolower((string) $key);
            if (in_array($keyName, $blocked, true) && ! ($coordinateConsent && in_array($keyName, ['latitude', 'longitude'], true))) {
                continue;
            }
            if (is_string($value)) {
                $redacted = preg_replace('/(?i)(bearer\s+|(?:access|refresh|device)?_?token["\'=:\s]+|(?:cookie|authorization|password|secret)["\'=:\s]+)[^\s,;"}]+/', '$1[redacted]', $value) ?? $value;
                $clean[$key] = mb_substr($redacted, 0, 500);
            } elseif (is_numeric($value) || is_bool($value) || $value === null) {
                $clean[$key] = $value;
            } elseif (is_array($value)) {
                $clean[$key] = $this->sanitize($value);
            }
        }

        return $clean;
    }

    private function signChannel(string $socketId, string $channel): JsonResponse
    {
        $key = (string) config('broadcasting.connections.reverb.key');
        $secret = (string) config('broadcasting.connections.reverb.secret');
        abort_if($key === '' || $secret === '', 503, 'Realtime diagnostics are not configured.');

        return response()->json(['auth' => $key.':'.hash_hmac('sha256', $socketId.':'.$channel, $secret)]);
    }
}
