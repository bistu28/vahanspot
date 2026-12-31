#!/usr/bin/env bash
set -euo pipefail

ADB=${ADB:-/opt/android-sdk/platform-tools/adb}
if [[ ! -x "$ADB" ]]; then
  ADB=$(command -v adb || true)
fi
if [[ -z "${ADB:-}" || ! -x "$ADB" ]]; then
  echo "adb not found. Set ADB to the Android platform-tools adb binary." >&2
  exit 127
fi

if [[ $# -ne 2 ]]; then
  echo "Usage: $0 DEVICE_TAILSCALE_IP:PAIRING_PORT DEVICE_TAILSCALE_IP:DEBUG_PORT" >&2
  echo "Pairing and debugging ports are different; read each from Android Wireless debugging." >&2
  exit 2
fi

pair_endpoint=$1
debug_endpoint=$2
config_dir="${XDG_CONFIG_HOME:-$HOME/.config}/vahanspot-adb"
mkdir -p "$config_dir"
chmod 700 "$config_dir"

echo "Pairing with $pair_endpoint. Enter the temporary code when adb prompts."
"$ADB" pair "$pair_endpoint"
echo "Connecting to $debug_endpoint..."
"$ADB" connect "$debug_endpoint"

umask 077
printf '%s\n' "$debug_endpoint" > "$config_dir/device-endpoint"
"$ADB" devices -l
