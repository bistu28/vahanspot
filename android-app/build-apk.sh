#!/usr/bin/env bash
set -e

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" >/dev/null 2>&1 && pwd)"
cd "$DIR"

echo "=========================================="
echo "  VAHANSPOT ANDROID APPLICATION BUILDER   "
echo "=========================================="
echo "Target Platform: Android 8.0+ (API 26-34)"
echo "Java Version: $(java -version 2>&1 | head -n 1)"
echo "Gradle: Gradle Wrapper 8.14.3"
echo "SDK: /usr/lib/android-sdk"
echo "=========================================="

BUILD_TYPE="${1:-debug}"

if [ "$BUILD_TYPE" = "release" ]; then
    echo "Building Release APK..."
    ./gradlew assembleRelease
    APK_PATH="app/build/outputs/apk/release/app-release-unsigned.apk"
    if [ ! -f "$APK_PATH" ]; then
        APK_PATH="app/build/outputs/apk/release/app-release.apk"
    fi
else
    echo "Building Debug APK..."
    ./gradlew assembleDebug
    APK_PATH="app/build/outputs/apk/debug/app-debug.apk"
fi

if [ -f "$APK_PATH" ]; then
    echo ""
    echo "=========================================="
    echo "BUILD SUCCESSFUL!"
    echo "APK Output: $DIR/$APK_PATH"
    echo "File Size: $(du -h "$APK_PATH" | cut -f1)"
    echo "=========================================="
else
    echo "Build completed, checking outputs in app/build/outputs/apk/:"
    find app/build/outputs/apk -name "*.apk"
fi
