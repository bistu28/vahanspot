# VahanSpot GPS Tracking Validation

## Automated checks

The project-level checks to run for the current implementation are:

```sh
cd android-app
./gradlew clean test lint assembleDebug assembleRelease
cd ../backend
php artisan test
cd ../frontend
npm run build
```

Android native collection uses `FusedLocationProviderClient` in the location foreground service. The target request and minimum interval are 1,000 ms. Android and the device's location provider decide when actual fixes are available; the app never manufactures a fix or changes a measurement timestamp. Network uploads are serialized in the service and use the existing cookie-authenticated `/api/v1/location/enable`, `/update`, `/heartbeat`, and `/disable` endpoints.

The Room queue is bounded to 5,000 samples, expires samples older than 24 hours, associates each queued sample with the account and tracking session that collected it, and never syncs another account's samples. Invalid or expired fixes rejected by the server are discarded rather than given a new timestamp.

Automated tests can validate API authorization, metadata persistence and backend response shape. They cannot prove that a manufacturer's Android build continues providing GPS while locked. No physical-device result is claimed by this report.

## Physical Android test plan

Run this on at least one recent Android phone; repeat on the driver's device and on a second manufacturer if practical.

1. Install `app-release.apk` and sign in with a test **user** account.
2. Open **GPS Details** in the native tracking banner to confirm the role and current permission states.
3. Enable sharing explicitly. Grant precise location, notifications, and background location using Android's system permission screens. Keep the app's persistent **VAHANSPOT – LIVE LOCATION** notification visible.
4. Confirm the GPS measurement timestamp and successful VPS transmission timestamp advance in GPS Details and that the test account appears on the live map.
5. Lock the phone, take it outdoors, and move with it for five minutes. Check that fresh observed GPS timestamps continue reaching the VPS. The frequency can vary with GPS conditions and Android scheduling.
6. Repeat while signed in as a **driver** account; confirm the same device is shown as a driver and the vehicle marker updates.
7. Repeat with Wi-Fi, then mobile data. Turn connectivity off briefly and back on. Confirm the queued count grows offline, drains after reconnect, and only the current test account's pending points are sent.
8. Minimize the app and keep the screen locked during a second five-minute interval. Open GPS Details again and compare timestamps.
9. Tap **Stop Tracking** in the persistent notification or turn sharing off in the app. Confirm the notification disappears, new fixes stop, and the VPS removes the live marker.
10. Log out while sharing and verify the same stop behavior. Check that a subsequent account on that device cannot receive queued points from the previous account.
11. Deny background permission, revoke precise permission in system settings, and turn off device location. Confirm tracking does not claim successful operation and diagnostics show the changed state.

Record device model, Android version, permission states, connectivity, GPS measurement timestamps, VPS receipt timestamps, and any battery optimization settings with each result. Do not use real users' accounts or inject simulated coordinates into production.

## Current known limits

- Android may not deliver a GPS fix every second. The interval is a request target, not a guarantee.
- Battery saver, vendor process management, indoor reception, permission changes, and force-stop can interrupt tracking. Force-stopped apps cannot continue tracking until launched again.
- The VPS currently exposes the existing public live-map channel and public live marker endpoint. The native client reuses that existing architecture; private trip-level user/driver authorization is not provided by those interfaces today.
- WebSocket connectivity is measured in diagnostics. The socket remains the app's existing public live-map subscription; authenticated native GPS uploads continue over HTTPS independently.
