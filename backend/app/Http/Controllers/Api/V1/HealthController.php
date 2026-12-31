<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Redis;

class HealthController extends Controller
{
    public function __invoke(): JsonResponse
    {
        $database = 'ok';
        $redis = 'ok';

        try {
            DB::select('SELECT 1');
        } catch (\Throwable) {
            $database = 'unavailable';
        }

        try {
            Redis::connection()->ping();
        } catch (\Throwable) {
            $redis = 'unavailable';
        }

        $status = $database === 'ok' && $redis === 'ok' ? 'ok' : 'degraded';

        return response()->json([
            'status' => $status,
            'database' => $database,
            'redis' => $redis,
        ]);
    }
}