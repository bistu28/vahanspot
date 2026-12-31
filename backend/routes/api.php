<?php

use App\Http\Controllers\Api\V1\AdminMonitoringController;
use App\Http\Controllers\Api\V1\AuthController;
use App\Http\Controllers\Api\V1\DeviceDiagnosticsController;
use App\Http\Controllers\Api\V1\HealthController;
use App\Http\Controllers\Api\V1\LocationController;
use Illuminate\Support\Facades\Route;

Route::get('/health', HealthController::class)->name('api.health');

Route::prefix('v1')->group(function (): void {
    Route::middleware('throttle:auth')->prefix('auth')->group(function (): void {
        Route::post('/register', [AuthController::class, 'register']);
        Route::post('/login', [AuthController::class, 'login']);
        Route::post('/refresh', [AuthController::class, 'refresh']);
    });

    Route::get('/locations/live', [LocationController::class, 'live'])
        ->middleware('throttle:map');

    Route::middleware('diagnostic.device')->prefix('diagnostics/device')->group(function (): void {
        Route::post('/events', [DeviceDiagnosticsController::class, 'ingest'])->middleware('throttle:location');
        Route::post('/broadcast-auth', [DeviceDiagnosticsController::class, 'deviceBroadcastAuth'])->middleware('throttle:auth');
        Route::post('/disconnect', [DeviceDiagnosticsController::class, 'disconnectDevice'])->middleware('throttle:auth');
    });

    Route::middleware('auth:sanctum')->group(function (): void {
        Route::get('/auth/me', [AuthController::class, 'me']);
        Route::post('/auth/logout', [AuthController::class, 'logout']);
        Route::post('/diagnostics/pair', [DeviceDiagnosticsController::class, 'pair'])->middleware('throttle:auth');
        Route::middleware('throttle:location')->prefix('location')->group(function (): void {
            Route::post('/enable', [LocationController::class, 'enable']);
            Route::post('/update', [LocationController::class, 'update']);
            Route::post('/disable', [LocationController::class, 'disable']);
            Route::post('/heartbeat', [LocationController::class, 'heartbeat']);
        });

        Route::middleware('admin')->prefix('admin')->group(function (): void {
            Route::get('/stats', [AdminMonitoringController::class, 'stats']);
            Route::get('/users/live', [AdminMonitoringController::class, 'liveUsers']);
            Route::get('/drivers/live', [AdminMonitoringController::class, 'liveDrivers']);
            Route::get('/drivers/{driverPublicId}/aadhaar-document', [AdminMonitoringController::class, 'aadhaarDocument']);
            Route::post('/drivers/{driverPublicId}/approve', [AdminMonitoringController::class, 'approveDriver']);
            Route::post('/drivers/{driverPublicId}/reject', [AdminMonitoringController::class, 'rejectDriver']);
            Route::post('/diagnostics/pairing-codes', [DeviceDiagnosticsController::class, 'createPairingCode'])->middleware('throttle:auth');
            Route::get('/diagnostics/devices', [DeviceDiagnosticsController::class, 'devices']);
            Route::get('/diagnostics/devices/{deviceUuid}/events', [DeviceDiagnosticsController::class, 'events']);
            Route::post('/diagnostics/devices/{deviceUuid}/commands', [DeviceDiagnosticsController::class, 'command'])->middleware('throttle:auth');
            Route::delete('/diagnostics/devices/{deviceUuid}', [DeviceDiagnosticsController::class, 'revoke']);
            Route::post('/diagnostics/broadcast-auth', [DeviceDiagnosticsController::class, 'broadcastAuth'])->middleware('throttle:auth');
        });
    });
});
