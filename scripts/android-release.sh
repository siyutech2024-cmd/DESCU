#!/bin/bash
# =============================================================================
# DESCU — build a signed Android App Bundle (AAB) for Google Play.
#
#   ./scripts/android-release.sh   # cap sync → server check → bundleRelease → check the bundle
#
# The app opens https://descu.ai (capacitor.config.ts), so there is no web build here and no server
# address or key to fill in. Without that address the app opens empty: this script refuses to build,
# and refuses to call a bundle finished, unless the address is in it.
#
# Requirements on this machine (Android Studio provides all of them):
#   - JDK 17+  (AGP 9 / Gradle 9)          → JAVA_HOME or `java` on PATH
#   - Android SDK (compileSdk 36)          → ANDROID_HOME / ANDROID_SDK_ROOT or android/local.properties
#   - android/keystore.properties + the .jks it points to (never committed)
# Output: android/app/build/outputs/bundle/release/app-release.aab
# =============================================================================
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ANDROID_DIR="$PROJECT_ROOT/android"
AAB="$ANDROID_DIR/app/build/outputs/bundle/release/app-release.aab"
APK="$ANDROID_DIR/app/build/outputs/apk/release/app-release.apk"
SITE="https://descu.ai"
CONFIG="$ANDROID_DIR/app/src/main/assets/capacitor.config.json"

step() { printf '\n\033[1;35m▶ %s\033[0m\n' "$1"; }
fail() { printf '\n\033[1;31m✖ %s\033[0m\n' "$1"; exit 1; }

step "Checking toolchain"
# Prefer Android Studio's bundled JDK when no JAVA_HOME is set (macOS).
if [ -z "${JAVA_HOME:-}" ] && [ -d "/Applications/Android Studio.app/Contents/jbr/Contents/Home" ]; then
  export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
fi
JAVA_BIN="${JAVA_HOME:+$JAVA_HOME/bin/}java"
command -v "$JAVA_BIN" >/dev/null 2>&1 || fail "java not found — install Android Studio or a JDK 17+"
JAVA_MAJOR="$("$JAVA_BIN" -version 2>&1 | head -1 | sed -E 's/.*"([0-9]+)(\.[0-9]+)*.*/\1/')"
[ "$JAVA_MAJOR" -ge 17 ] 2>/dev/null || fail "JDK 17+ required, found $JAVA_MAJOR (set JAVA_HOME)"
echo "  java $JAVA_MAJOR ($JAVA_BIN)"

if [ -z "${ANDROID_HOME:-}${ANDROID_SDK_ROOT:-}" ] && [ ! -f "$ANDROID_DIR/local.properties" ]; then
  if [ -d "$HOME/Library/Android/sdk" ]; then
    export ANDROID_HOME="$HOME/Library/Android/sdk"
  else
    fail "Android SDK not found — set ANDROID_HOME or create android/local.properties (sdk.dir=...)"
  fi
fi
echo "  sdk  ${ANDROID_HOME:-${ANDROID_SDK_ROOT:-android/local.properties}}"

[ -f "$ANDROID_DIR/keystore.properties" ] || fail "android/keystore.properties missing (copy keystore.properties.example and fill it in)"
STORE_FILE="$(grep '^storeFile=' "$ANDROID_DIR/keystore.properties" | cut -d= -f2-)"
# storeFile is resolved by Gradle relative to android/app
[ -f "$ANDROID_DIR/app/$STORE_FILE" ] || [ -f "$STORE_FILE" ] || fail "keystore '$STORE_FILE' not found (expected under android/app/)"
echo "  keystore $STORE_FILE"

VERSION_LINE="$(grep -E 'versionCode|versionName' "$ANDROID_DIR/app/build.gradle" | tr -s ' ' | tr '\n' ' ')"
echo "  $VERSION_LINE"

step "Installing dependencies"
cd "$PROJECT_ROOT"
command -v npm >/dev/null 2>&1 || fail "npm not found — install Node.js"
npm ci --no-audit --no-fund

step "Preparing the Android project"
npx cap sync android

step "Checking that the app has somewhere to go"
opens_site() { grep -Eq "\"url\": *\"$SITE\""; }
opens_site < "$CONFIG" || fail "the app would open empty: server.url in capacitor.config.ts is not $SITE"
curl -fsS -m 30 "$SITE/api/health" >/dev/null || fail "$SITE does not answer — build again once the site is up"
echo "  opens $SITE, and it answers"

step "Patching Capacitor ProGuard config for AGP 9"
bash "$PROJECT_ROOT/scripts/fix-capacitor-proguard.sh"

step "Building signed release bundle (gradle bundleRelease)"
cd "$ANDROID_DIR"
rm -f "$AAB" "$APK"
# The APK is the same app, to try it on an emulator (scripts/android-smoke.sh).
if ! ./gradlew --no-daemon bundleRelease assembleRelease; then
  printf '\n  Shrinking the code failed (reason above). Building once more without it.\n'
  ./gradlew --no-daemon -PshrinkCode=false bundleRelease assembleRelease
fi

[ -f "$AAB" ] || fail "bundle not produced at $AAB"

step "Verifying"
SIZE="$(du -h "$AAB" | cut -f1)"
echo "  AAB: $AAB ($SIZE)"
unzip -p "$AAB" base/assets/capacitor.config.json | opens_site || fail "the finished bundle does not open $SITE — do not upload it"
echo "  opens: $SITE"
# Signer certificate (jarsigner ships with the JDK)
if command -v "${JAVA_HOME:+$JAVA_HOME/bin/}jarsigner" >/dev/null 2>&1; then
  "${JAVA_HOME:+$JAVA_HOME/bin/}jarsigner" -verify "$AAB" >/dev/null 2>&1 && echo "  signature: verified (jarsigner)" || echo "  signature: jarsigner could not verify — check keystore.properties"
fi
# Version inside the bundle (bundletool if available, else aapt2 on the manifest is not applicable to AAB)
if command -v bundletool >/dev/null 2>&1; then
  bundletool dump manifest --bundle "$AAB" | grep -oE 'android:versionCode="[0-9]+"|android:versionName="[^"]+"' | sed 's/^/  /'
fi

step "Done"
cat <<EOF
  Upload $AAB
  to Google Play Console → DESCU → Production (or Internal testing) → Create new release.
  Play uses the upload key in this keystore; the release notes can come from CHANGELOG / git log.
EOF
