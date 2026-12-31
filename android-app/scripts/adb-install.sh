#!/usr/bin/env bash
set -euo pipefail

ADB=${ADB:-/opt/android-sdk/platform-tools/adb}
if [[ ! -x "$ADB" ]]; then ADB=$(command -v adb || true); fi
if [[ -z "${ADB:-}" || ! -x "$ADB" ]]; then
  echo "adb not found. Set ADB to the Android platform-tools adb binary." >&2
  exit 127
fi

if [[ $# -ne 1 || ! -r "$1" ]]; then
  echo "Usage: $0 PATH_TO_APK" >&2
  exit 2
fi

devices=$("$ADB" devices | awk 'NR > 1 && $2 == "device" { count++ } END { print count+0 }')
if [[ "$devices" -ne 1 ]]; then
  echo "Expected exactly one authorized ADB device; found $devices. Run adb-status.sh first." >&2
  exit 3
fi

"$ADB" install -r "$1"
