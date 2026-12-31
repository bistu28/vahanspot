# Deployment

Use separate HTTPS origins for the website and API, such as `https://map.example.com` and `https://api.example.com`, with a WebSocket host such as `wss://map.example.com`. Browser geolocation requires HTTPS outside `localhost`.

## Build and Configure

1. Install PHP 8.2+, Composer, Node 20.19+ (or 22.12+), npm, MySQL/MariaDB, and a process manager. Enable PHP `pdo_mysql`, `mbstring`, `openssl`, and `zip`.
2. Create a database and a dedicated least-privilege database user. On the backend host, copy `.env.example` to `.env`; configure `APP_URL`, MySQL values, email/session settings, and production origins. Set `APP_ENV=production`, `APP_DEBUG=false`, `SESSION_SECURE_COOKIE=true`, and `SESSION_DOMAIN=.example.com` when SPA and API are sibling subdomains.
3. Set `SANCTUM_STATEFUL_DOMAINS=map.example.com,api.example.com`, `CORS_ALLOWED_ORIGINS=https://map.example.com`, and `REVERB_ALLOWED_ORIGINS=map.example.com`. Do not use wildcard origins with credentialed sessions.
4. Provision a unique production `REVERB_APP_ID`, `REVERB_APP_KEY`, and `REVERB_APP_SECRET` in the hosting secret store. The app key is public to the browser; the app secret is server-only. Configure backend `REVERB_HOST`, `REVERB_PORT`, and `REVERB_SCHEME` for the private Reverb listener. Do not copy development credentials.
5. Set `BROADCAST_CONNECTION=reverb`, `LOCATION_TTL_SECONDS=120` (or a deliberate value above the expected heartbeat interval), `APP_KEY`, and all database credentials from the environment manager.
6. Install and build:

   ```sh
   cd backend
   composer install --no-dev --classmap-authoritative
   php artisan migrate --force
   php artisan config:cache
   php artisan route:cache
   cd ../frontend
   npm ci
   ```

   Set `VITE_API_BASE_URL=https://api.example.com`, `VITE_MAP_STYLE_URL`, `VITE_REVERB_APP_KEY` (the public key only), `VITE_REVERB_HOST`, `VITE_REVERB_PORT=443`, and `VITE_REVERB_SCHEME=https` before running `npm run build`. Serve `frontend/dist` as the website's static root. Vite variables are public and must never contain a secret.

## Processes

Run Laravel behind Nginx/Apache with PHP-FPM. Run one Reverb process under Supervisor/systemd and keep it bound to a private interface; expose it through a TLS reverse proxy. Reverb's WebSocket proxy must preserve the `Upgrade` and `Connection` headers and forward `/app/` to the Reverb listener. The API server must be able to reach the Reverb private listener.

Example Supervisor program (adjust paths and user):

```ini
[program:vahanspot-reverb]
command=php /srv/vahanspot/backend/artisan reverb:start --host=127.0.0.1 --port=8080
directory=/srv/vahanspot/backend
user=www-data
autostart=true
autorestart=true
redirect_stderr=true
stdout_logfile=/var/log/vahanspot-reverb.log
```

Start/inspect with `supervisorctl reread`, `supervisorctl update`, and `supervisorctl status`. For systemd, create an equivalent service with `Restart=always` and enable it at boot. Reverb events use `ShouldBroadcastNow`, so a queue worker is not needed for these location broadcasts.

Register Laravel's scheduler once per minute (cron or the host scheduler):

```cron
* * * * * cd /srv/vahanspot/backend && php artisan schedule:run >> /dev/null 2>&1
```

The `locations:expire` command is scheduled every minute and deletes stale current locations while broadcasting their removal. Confirm the scheduler runs after deployment with `php artisan schedule:list` and an application log check. Do not run overlapping schedulers unless using a shared lock store.

## TLS Proxy Checklist

- Redirect HTTP to HTTPS for the map and API hosts.
- Proxy WebSocket `/app/` traffic to `127.0.0.1:8080` with HTTP/1.1 upgrade headers.
- Set Laravel's trusted proxy configuration for the actual load balancer.
- Allow only the website origin through CORS and Reverb origin rules.
- Use secure, HTTP-only session cookies; keep the XSRF cookie readable by the SPA.
- Keep the Reverb app secret and DB credentials out of frontend builds, source control, and logs.

## Two-Account Verification

1. Open the production HTTPS map in two separate browser profiles/devices and register one `user` and one `driver`.
2. Leave one account sharing OFF and verify both can still view the map without requesting GPS.
3. Enable one account and accept the public-location notice. Confirm it becomes LIVE only after GPS and API confirmation; verify its marker appears in the other profile.
4. Move the device and confirm the marker changes without reload. Repeat with the other role.
5. Turn OFF and confirm the marker disappears immediately in the other profile and `GET /api/v1/locations/live` no longer returns it.
6. Close a browser while LIVE, wait longer than `LOCATION_TTL_SECONDS`, and confirm the marker is removed by the scheduler.

## Troubleshooting

- GPS denied/unavailable: use HTTPS (or localhost), grant browser location permission, and check OS location settings.
- `401` or CSRF errors: verify credentials are included, `/sanctum/csrf-cookie` succeeds, SPA and API share the intended cookie domain, stateful host list and CORS origin are exact, and HTTPS proxy headers are trusted.
- CORS preflight failure: check `CORS_ALLOWED_ORIGINS` includes the full frontend origin including scheme and port.
- Socket stays disconnected: compare the frontend public Reverb key/host/port/scheme with backend config, verify TLS and proxy upgrade headers, and check `REVERB_ALLOWED_ORIGINS` contains the website host.
- Database errors: confirm MySQL is reachable from PHP-FPM/CLI and the migration user can create/alter tables.
- Stale marker remains: check the scheduler and `LOCATION_TTL_SECONDS`, then run `php artisan locations:expire` manually and inspect the Reverb service.

A running Vite or PHP development server is not a production deployment. Configure TLS, database backups, process supervision, logs, origin restrictions, and secret management separately.
