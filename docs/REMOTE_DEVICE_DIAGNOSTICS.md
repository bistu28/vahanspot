# Remote Android device diagnostics

The diagnostics system is isolated from location sharing. Pairing requires a signed-in app account and an administrator-generated eight-digit code. The code is single-use and expires after five minutes. Pairing issues a random device credential stored as a SHA-256 hash on the server and in Android encrypted preferences; the credential expires after 24 hours. Disconnect revokes it.

The device opens an outbound WSS connection to the existing Reverb endpoint and subscribes to `private-diagnostics.device.{uuid}` after obtaining a device-scoped channel signature from Laravel. Diagnostic batches use HTTPS bearer authentication. The Reverb application secret stays on the server. HTTP/API events omit credentials; latitude and longitude are removed by default and can only be included when the user checks the explicit coordinate consent box during pairing. GPS sharing controls are not exposed as remote commands.

The administrator dashboard is `/admin/device-diagnostics`. It can issue only `snapshot`, `backend_health`, `permission_snapshot`, and `reverb_check` commands. There is no shell, ADB, screenshot, microphone, camera, or arbitrary command path. Event history is pruned after seven days by `diagnostics:prune`.

## Deploy

1. Deploy the Laravel and frontend source.
2. Apply the additive tables with `cd backend && php artisan migrate --force`.
3. Ensure the existing Reverb connection is enabled and reachable through the current TLS `/app/` reverse proxy. No new public port or Reverb secret is needed.
4. Ensure Laravel's scheduler runs every minute so the daily `diagnostics:prune` task executes. If scheduler service is not installed, run `php artisan diagnostics:prune` manually as needed.
5. Build the frontend using `cd frontend && npm run build` and publish its `dist/` output using the existing frontend deployment.

## Build and install

```sh
cd android-app
./gradlew :app:assembleDebug
```

The separately installable package is `cloud.gearrent.vahanspot.debug`; the APK is `android-app/app/build/outputs/apk/debug/app-debug.apk`. Install with Android's package installer or `adb install -r app-debug.apk`. This debug build uses the same existing VPS API and Reverb hosts. Release builds compile remote diagnostic collection off.

## Pair

1. Sign in to the administrator dashboard and open `/admin/device-diagnostics`.
2. Generate a pairing code. It is valid for five minutes and can be used once.
3. Install and open the debug APK, sign into VahanSpot, open **GPS diagnostics**, and tap **Pair remote diagnostics**.
4. Enter the code. Coordinate-level diagnostics are off unless the user checks the optional consent box.
5. Keep normal GPS sharing under the phone user's control. The dashboard reports online when the device heartbeat is newer than 90 seconds.

The host currently uses `/api/health` and the existing Reverb WSS `/app/{key}` route. A connected physical phone is required to verify pairing, background behavior, and live delivery end to end.
