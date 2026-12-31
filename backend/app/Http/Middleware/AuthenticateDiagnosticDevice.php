<?php

namespace App\Http\Middleware;

use App\Models\DiagnosticDevice;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class AuthenticateDiagnosticDevice
{
    public function handle(Request $request, Closure $next): Response
    {
        $token = $request->bearerToken();
        if (! $token) {
            abort(401);
        }
        $device = DiagnosticDevice::query()->where('credential_hash', hash('sha256', $token))
            ->whereNull('revoked_at')->where('credential_expires_at', '>', now())->first();
        if (! $device) {
            abort(401, 'Diagnostic session expired or revoked.');
        }
        $device->forceFill(['last_seen_at' => now()])->save();
        $request->attributes->set('diagnostic_device', $device);

        return $next($request);
    }
}
