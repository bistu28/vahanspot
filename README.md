# VahanSpot

VahanSpot is a map-first website for opt-in worldwide location sharing between two account roles: `user` and `driver`. Viewers can browse the public live map without signing in. Publishing is optional and can be stopped from the same switch.

## Stack

- Backend: Laravel 12, PHP 8.2+, Sanctum cookie sessions, Reverb, MySQL/MariaDB
- Frontend: React, TypeScript, Vite, MapLibre GL JS, OpenFreeMap
- No location history is stored. One current location row exists per account while sharing is enabled.

## Local Setup

Install PHP 8.2+, Composer, Node.js 20.19+ (or 22.12+), npm, and MySQL/MariaDB. Make sure the PHP CLI has `pdo_mysql`, `mbstring`, `openssl`, and `zip` enabled.

1. Create a MariaDB/MySQL database and restricted application user, then copy `backend/.env.example` to `backend/.env`. Set the database name, user, and password.
2. In `backend`, run:

   ```powershell
   composer install
   php artisan key:generate
   php artisan migrate
   php artisan reverb:install
   ```

   `reverb:install` creates local-only credentials in `backend/.env`. Do not reuse those credentials in production.
3. Copy `frontend/.env.example` to `frontend/.env.local`. Set `VITE_REVERB_APP_KEY` to the generated `REVERB_APP_KEY` in `backend/.env`. Keep API, Reverb, and frontend URLs aligned.
4. In `frontend`, run `npm install`.
5. Start three terminals:

   ```powershell
   cd backend
   php artisan serve --host=127.0.0.1 --port=8000
   ```

   ```powershell
   cd backend
   php artisan reverb:start --host=127.0.0.1 --port=8080
   ```

   ```powershell
   cd frontend
   npm run dev -- --host=127.0.0.1
   ```
6. In another backend terminal, run `php artisan schedule:work` so stale locations are expired once per minute.
7. Open the Vite URL (normally `http://localhost:5173`). Register two accounts with different roles in separate browser profiles to exercise both directions.

Browser GPS requires a secure context. `localhost` is allowed for development; phones and remote devices need HTTPS. Set `CORS_ALLOWED_ORIGINS`, `SANCTUM_STATEFUL_DOMAINS`, and `REVERB_ALLOWED_ORIGINS` for the exact frontend host when testing remotely.

## Verification

```powershell
cd backend
php artisan test
```

```powershell
cd frontend
npm test
npm run build
```

Tests use an in-memory SQLite database. Runtime and production configuration use MySQL/MariaDB. Read [API.md](docs/API.md), [ARCHITECTURE.md](docs/ARCHITECTURE.md), and [DEPLOYMENT.md](docs/DEPLOYMENT.md) before deployment.

## Browser Tracking Boundary

A website can publish GPS only while the browser page is running and has location permission. Closing the page stops browser-side updates; the server removes stale presence after `LOCATION_TTL_SECONDS` (default 120 seconds). Continuous background tracking is deliberately not implemented and would require a separately designed native app.
