<?php

use App\Models\DiagnosticDevice;
use Illuminate\Support\Facades\Broadcast;

Broadcast::channel('App.Models.User.{id}', function ($user, $id) {
    return (int) $user->id === (int) $id;
});

Broadcast::channel('diagnostics.device.{deviceUuid}', function ($user, $deviceUuid) {
    return $user->isAdmin() && DiagnosticDevice::query()
        ->where('device_uuid', $deviceUuid)->whereNull('revoked_at')->exists();
});
