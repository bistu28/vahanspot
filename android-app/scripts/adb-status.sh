#!/usr/bin/env bash
set -euo pipefail

ADB=${ADB:-/opt/android-sdk/platform-tools/adb}
if [[ ! -x "$ADB" ]]; then ADB=$(command -v adb || true); fi
if [[ -z "${ADB:-}" || ! -x "$ADB" ]]; then
  echo "adb not found. Set ADB to the Android platform-tools adb binary." >&2
  exit 127
fi

"$ADB" devices -l
