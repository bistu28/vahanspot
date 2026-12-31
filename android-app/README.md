# VahanSpot Android WebView Application with Continuous Background GPS

A production-ready Android application built in Kotlin that integrates the [VahanSpot](https://vahanspot.in) live location sharing platform. The app runs the existing responsive web interface inside an optimized WebView while delegating continuous, high-accuracy GPS tracking to an independent native Android Foreground Service.

---

## 1. Architecture Overview

```
+------------------------------------------------------------------------+
|                            VahanSpot Android App                       |
|                                                                        |
|  +------------------------+             +---------------------------+  |
|  |     MainActivity       |             |  LocationTrackingService  |  |
|  |  - Fullscreen WebView  |             |  (Native Foreground Serv) |  |
|  |  - Secure Cookie Sync  |<---[Bridge]-|  - FusedLocationProvider  |  |
|  |  - JS Bridge           |             |  - 3-second GPS updates   |  |
|  |  - Permission Dialog   |             |  - Partial WakeLock       |  |
|  +-----------+------------+             +-------------+-------------+  |
|              |                                        |                |
|              v                                        v                |
|  +------------------------+             +---------------------------+  |
|  |   AuthSessionManager   |             |   LocationQueueDatabase   |  |
|  |  - Keystore Encrypted  |             |  - Persistent SQLite      |  |
|  |  - Session Cookies     |             |  - Offline GPS Queue      |  |
|  +------------------------+             +-------------+-------------+  |
|                                                       |                |
|  +----------------------------------------------------+-------------+  |
|  |  Network & Realtime:                                             |  |
|  |  - OkHttp REST Client: POST /api/v1/location/update (Heartbeat)  |  |
|  |  - Reverb WebSocket: wss://vahanspot.in/ws (Bidirec) |  |
|  |  - WorkManager: TrackingRecoveryWorker (Self-Healing)            |  |
|  +------------------------------------------------------------------+  |
+------------------------------------------------------------------------+
                               |
                               v
             VPS Backend: https://vahanspot.in
```

### Key Components

- **WebView Layer (`cloud.gearrent.vahanspot.ui.MainActivity`)**:
  - Full-screen responsive WebView loading `https://vahanspot.in`.
  - Secure cookie synchronization with Android Keystore backed storage (`EncryptedSharedPreferences`).
  - Supports file uploads (`onShowFileChooser`) and location prompt authorization.
  - Handles external schemes (`tel:`, `mailto:`, `geo:`) and network dropouts with an offline retry view.
- **JavaScript Bridge (`cloud.gearrent.vahanspot.bridge.VahanSpotJsBridge`)**:
  - Exposes `@JavascriptInterface` methods on `window.AndroidBridge` (and `window.AndroidGPS`).
  - Allows the web application to check tracking status, start/stop tracking, request permissions, and receive live location updates via custom DOM events (`vahanspot:trackingChanged`, `vahanspot:locationUpdate`).
- **Foreground GPS Service (`cloud.gearrent.vahanspot.service.LocationTrackingService`)**:
  - Registered as `foregroundServiceType="location"`.
  - Operates independently of the WebView lifetime. Continues tracking when the screen is locked, phone is minimized, or in the user's pocket.
  - Uses Google Play Services `FusedLocationProviderClient` with `Priority.PRIORITY_HIGH_ACCURACY` and a configurable 3-second update interval.
  - Partial `WakeLock` safely held and properly released to ensure CPU processing during screen-off intervals without battery abuse.
  - Stationary heartbeat watchdog (25s interval) prevents server TTL expiration while stopped at traffic lights or parked.
- **Offline Persistent Queue (`cloud.gearrent.vahanspot.storage.LocationQueueDatabase`)**:
  - SQLite database buffering locations during network dropouts or cellular dead-zones.
  - Monitored by `NetworkConnectivityManager` to automatically flush buffered locations upon connection restoration.
- **Bidirectional WebSocket Sync (`cloud.gearrent.vahanspot.network.RealtimeWebSocketClient`)**:
  - Connects to Reverb WebSocket on the `live-map` channel.
  - Receives `.live.location.updated` and `.live.location.removed` events, forwarding them into the UI and WebView map.
  - Reconnects automatically with exponential backoff (1s, 2s, 4s, 8s, up to 30s).
- **Persistent Notification (`cloud.gearrent.vahanspot.service.NotificationHelper`)**:
  - Permanent ongoing notification: `VAHANSPOT – LIVE TRACKING`.
  - Shows dynamic status (`Location tracking is active`, or `Queued offline` count).
  - Contains a one-touch `[Stop Tracking]` action button.
- **Lifecycle & Recovery (`BootReceiver`, `TrackingRecoveryWorker`)**:
  - Restores tracking upon device restart (`BOOT_COMPLETED`) if authorized by user.
  - WorkManager periodic check ensures process recovery from aggressive OEM task killers.

---

## 2. Prerequisites & Build Setup

The project uses Kotlin and Gradle Wrapper. On this VPS:
- **Java**: OpenJDK 17 (`/usr/lib/jvm/java-17-openjdk-amd64`)
- **Android SDK**: `/usr/lib/android-sdk` (Platform 34, Build Tools 34.0.0 / 35.0.0)
- **Gradle**: Gradle Wrapper 8.14.3
- **Android Gradle Plugin (AGP)**: 8.5.2

### Building the APK

```bash
cd /var/www/vahanspot/android-app

# Build Debug APK
./build-apk.sh debug

# Or using Gradle directly:
./gradlew assembleDebug

# Build Release APK
./build-apk.sh release
```

The compiled APK will be generated at:
- Debug: `app/build/outputs/apk/debug/app-debug.apk`
- Release: `app/build/outputs/apk/release/app-release.apk`

---

## 3. Physical Device Installation & Setup

### Step 1: Install via ADB or Direct Download
1. Connect your Android device via USB with USB Debugging enabled, then run:
   ```bash
   adb install -r app/build/outputs/apk/debug/app-debug.apk
   ```
   *Or* host the APK on your web server and download it directly in Chrome on your phone.

### Step 2: Granting Permissions
When launching VahanSpot for the first time:
1. **Precise Location**: When prompted, select **"While using the app"** and ensure **"Precise"** is selected.
2. **Background Location ("Allow all the time")**:
   - On Android 10 (API 29) through Android 14+ (API 34), Android requires background permission to be granted in App Settings.
   - The app presents an educational onboarding dialog and opens the location settings screen.
   - Select **"Allow all the time"**. This allows the foreground service to continuously read GPS coordinates when the screen is locked or in your pocket.
3. **Notifications (Android 13+)**:
   - Tap **"Allow"** when prompted for notification permission. The ongoing notification is required by Android to run continuous background foreground services.
4. **Battery Optimization**:
   - Tap **"Allow Unrestricted"** when prompted to ignore battery optimizations (`REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`).
   - For Xiaomi/Redmi devices: Enable **Autostart** in Security settings and set Battery Saver to **No Restrictions**.
   - For Samsung devices: In Settings -> Battery -> Background usage limits, verify VahanSpot is not in "Sleeping apps" or "Deep sleeping apps".

---

## 4. JavaScript Bridge Reference

Web pages loaded from `https://vahanspot.in` can interact with native Android tracking via `window.AndroidBridge` (or `window.AndroidGPS`).

```javascript
// 1. Check if running inside native Android app
if (window.AndroidBridge && window.AndroidBridge.isNativeApp()) {
    console.log("Running in VahanSpot Native Android App");
}

// 2. Check if native tracking is currently active
const isTracking = window.AndroidBridge.isTrackingActive();

// 3. Start or stop native GPS tracking
window.AndroidBridge.startTracking();
window.AndroidBridge.stopTracking();

// 4. Query permission status
const statusJson = JSON.parse(window.AndroidBridge.getPermissionStatus());
// statusJson = { has_all: true, fine_location: true, background_location: true, ... }

// 5. Request native permissions onboarding dialog
window.AndroidBridge.requestPermissions();

// 6. Listen for native tracking state changes
window.addEventListener('vahanspot:trackingChanged', (e) => {
    console.log("Tracking state changed:", e.detail.active);
});

// 7. Listen for live bidirectional vehicle updates from native WebSocket
window.addEventListener('vahanspot:locationUpdate', (e) => {
    console.log("Live vehicle coordinate:", e.detail);
});
```

---

## 5. Security Architecture

1. **Keystore-Backed Storage**: All cookies and authentication state are stored in `EncryptedSharedPreferences` using AES-256-GCM encryption with keys residing in the hardware-backed Android Keystore.
2. **Strict HTTPS / WSS**: Cleartext traffic is disabled in the manifest (`android:usesCleartextTraffic="false"`).
3. **Bridge Sandboxing**: The `@JavascriptInterface` bridge is restricted to the authorized domain (`vahanspot.in`); external domains are opened in the system browser and cannot access native APIs.
4. **Server-Derived Identity**: The native client never passes client-controlled `user_id` or `account_id` in location payloads; the server derives identity solely from the authenticated Sanctum session cookie.

## 6. On-Device Debugging Log

Open **GPS Details** from the tracking banner to inspect current service, permission, GPS, network, HTTP, queue, and WebSocket status. The event history records app foreground/background transitions, permission changes, tracking actions, WebView interactions, GPS availability, transmission failures, and recovery events. Repeated GPS fixes and successful transmissions are summarized periodically to keep the log useful during longer sessions.

Use **Share diagnostic log** to export the current status and up to 1,500 recent events through Android's share sheet. Export is manual and stays on the device unless the user chooses to share it. It does not include passwords, tokens, entered form values, or raw coordinates. **Clear log** removes the saved event history from the device.
