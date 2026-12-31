# Wireless ADB from this VPS

## Current VPS state

- Ubuntu 24.04.4 LTS, Java 17, Android SDK at `/opt/android-sdk`.
- ADB 37.0.1 is installed at `/opt/android-sdk/platform-tools/adb` (the binary is not on the default shell `PATH`).
- The VPS has public IPv4 `62.72.29.6`; UFW allows inbound SSH, HTTP, and HTTPS only. Do not open ADB ports publicly.
- Tailscale is installed and enabled. The VPS tailnet address is `100.67.63.121`.
- Pixel 7 is paired and connected over Tailscale at `100.125.44.8:44405` (last observed Wireless Debugging debug port). ADB reports `Pixel_7`, Android 17, SDK 37.
- The Android debug APK was installed and updated successfully for verification, then the newly installed debug variant was uninstalled. The production app package was not present or changed.

## Private network and first pairing

The VPS and phone must be signed into the same Tailscale tailnet. The private tailnet path keeps Wireless Debugging ports off the public internet and works when the devices are on different networks. Android mDNS discovery does not cross this tailnet path, so use the current port displayed in Android settings.

The initial pairing used Android's QR workflow: a temporary ADB pairing QR was generated locally on the VPS, scanned from **Developer options → Wireless debugging → Pair device with QR code**, and paired through the temporary pairing listener over Tailscale. The QR secret was removed after pairing. Android shows the VPS as `root@srv1143785` in its paired-device list.

If the phone forgets the VPS authorization, create a fresh pairing session. QR pairing uses a separate temporary pairing port; the main Wireless Debugging page shows the debug port. For pairing-code mode, read the pairing port and temporary code from **Pair device with pairing code**. Never expose either port on the VPS public interface.

The current connection and reconnection commands are:

```sh
cd /var/www/vahanspot/android-app
/opt/android-sdk/platform-tools/adb connect 100.125.44.8:44405
./scripts/adb-reconnect.sh
./scripts/adb-status.sh
```

The reconnect script uses the last saved endpoint at `~/.config/vahanspot-adb/device-endpoint` (owner-only permissions). Android may rotate its debug port after Wireless Debugging is toggled or the phone restarts. If so, read the new IP and port from the main Wireless Debugging screen and pass it explicitly: `./scripts/adb-reconnect.sh PHONE_TAILSCALE_IP:NEW_DEBUG_PORT`. Pairing authorization normally remains until forgotten or revoked.

## Operations

```sh
./scripts/adb-status.sh
/opt/android-sdk/platform-tools/adb devices -l
/opt/android-sdk/platform-tools/adb shell getprop ro.product.model
/opt/android-sdk/platform-tools/adb shell getprop ro.build.version.release
/opt/android-sdk/platform-tools/adb shell getprop ro.build.version.sdk
./scripts/adb-install.sh app/build/outputs/apk/debug/app-debug.apk
/opt/android-sdk/platform-tools/adb logcat
/opt/android-sdk/platform-tools/adb shell pm list packages
/opt/android-sdk/platform-tools/adb shell dumpsys activity activities
```

`adb install -r` updates or installs an APK without uninstalling the existing app. Installation can replace the same application ID, so use the intended debug APK. The scripts use the SDK ADB binary directly; `adb` is not on the default root shell `PATH`. `adb logcat` runs interactively; use `Ctrl-C` to stop it.

## Persistence and limits

The pairing authorization and VPS ADB key persist. `tailscaled` is enabled at boot; after a VPS restart, run the reconnect script to start/connect ADB. No background polling process was added. Tailscale can reconnect across Wi-Fi/mobile network changes when both devices remain online, but the Android debug port may change and Android battery optimization may delay VPN reconnection. Check the current port in Wireless Debugging and reconnect if necessary. A network-change or VPS-restart reconnection was not simulated during verification.
