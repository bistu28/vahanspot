# VahanSpot Backend

Laravel 12 API for VahanSpot. Authentication uses Sanctum's first-party session cookies; public map events use Laravel Reverb.

## Setup

1. Copy `.env.example` to `.env` and set `DB_CONNECTION=mysql` plus the MySQL/MariaDB connection values.
2. Run `composer install`, `php artisan key:generate`, `php artisan migrate`, and `php artisan reverb:install`.
3. Set CORS and Sanctum stateful origins to match the frontend. `reverb:install` writes local Reverb credentials to `.env`; keep the app secret on the server.
4. Start `php artisan serve`, `php artisan reverb:start`, and `php artisan schedule:work` in separate terminals.

Run backend tests with `php artisan test`. Tests use in-memory SQLite and do not require a live Reverb process. The scheduled `locations:expire` command removes stale markers; production must run Laravel's scheduler once per minute.

See [API](../docs/API.md), [architecture](../docs/ARCHITECTURE.md), and [deployment](../docs/DEPLOYMENT.md).