<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        RateLimiter::for('auth', fn (Request $request) => Limit::perMinute(10)
            ->by(strtolower((string) $request->input('email')).'|'.$request->ip()));
        RateLimiter::for('location', fn (Request $request) => Limit::perMinute(240)
            ->by((string) $request->user()?->getAuthIdentifier()));
        RateLimiter::for('map', fn (Request $request) => Limit::perMinute(300)->by($request->ip()));
    }
}
