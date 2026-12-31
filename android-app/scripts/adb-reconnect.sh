#!/usr/bin/env bash
set -euo pipefail

ADB=${ADB:-/opt/android-sdk/platform-tools/adb}
if [[ ! -x "$ADB" ]]; then ADB=$(command -v adb || true); fi
if [[ -z "${ADB:-}" || ! -x "$ADB" ]]; then
  echo "adb not found. Set ADB to the Android platform-tools adb binary." >&2
  exit 127
fi

endpoint=${1:-}
if [[ -z "$endpoint" ]]; then
  endpoint_file="${XDG_CONFIG_HOME:-$HOME/.config}/vahanspot-adb/device-endpoint"
  if [[ ! -r "$endpoint_file" ]]; then
    echo "No saved device endpoint. Run adb-pair-connect.sh once or pass DEVICE_IP:DEBUG_PORT." >&2
    exit 2
  fi
  IFS= read -r endpoint < "$endpoint_file"
fi

"$ADB" connect "$endpoint"
"$ADB" devices -l
