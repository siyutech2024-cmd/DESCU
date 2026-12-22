#!/bin/bash
# =============================================================================
# DESCU — try the freshly built app on an Android emulator and take pictures of what happens:
# first screen, talking, searching, selling, signing in, the back button, no internet, internet again.
#
#   ./scripts/android-smoke.sh     # after scripts/android-release.sh
#
# Pictures, the words on each screen and the phone's log go to android/smoke/ (never committed).
# Only an emulator is used, never a phone that is plugged in: its DESCU came from Google Play.
# Works with the bash 3.2 of macOS.
# =============================================================================
set -u

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}}"
ADB="$SDK/platform-tools/adb"
EMULATOR="$SDK/emulator/emulator"
APK="$ROOT/android/app/build/outputs/apk/release/app-release.apk"
APP="com.venya.marketplace"
OUT="$ROOT/android/smoke"

[ -f "$APK" ] || { echo "  没有安装包可以试用：$APK"; exit 1; }
[ -x "$ADB" ] && [ -x "$EMULATOR" ] || { echo "  这台电脑没有安卓模拟器程序，跳过试用。"; exit 0; }
mkdir -p "$OUT"
rm -f "$OUT"/*.png "$OUT"/*.xml "$OUT"/*.txt "$OUT"/*.log

# ---------- An emulator ----------

running() { "$ADB" devices | awk '/^emulator-/ && $2 == "device" { print $1; exit }'; }
booted() { [ -n "$PHONE" ] && [ "$("$ADB" -s "$PHONE" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; }

PHONE="$(running)"
MINE=""
if [ -z "$PHONE" ]; then
  NAME="$("$EMULATOR" -list-avds 2>/dev/null | grep -Ev '^(INFO|WARNING|ERROR)|^$' | head -1)"
  if [ -z "$NAME" ]; then
    echo "  Android Studio 里还没有建模拟器，跳过试用。"
    echo "  已下载的系统镜像: $(ls -d "$SDK"/system-images/*/*/* 2>/dev/null | tr '\n' ' ')"
    exit 0
  fi
  echo "  正在启动模拟器 $NAME"
  "$EMULATOR" -avd "$NAME" -no-audio -no-boot-anim -no-snapshot-save >"$OUT/emulator.log" 2>&1 &
  MINE=1
fi
for _ in $(seq 1 100); do
  PHONE="$(running)"
  booted && break
  sleep 3
done
booted || { echo "  模拟器没有启动成功，见 $OUT/emulator.log"; exit 1; }

phone() { "$ADB" -s "$PHONE" "$@"; }
screen() { phone exec-out uiautomator dump /dev/tty 2>/dev/null | tr '>' '\n'; }
# picture NAME [SECONDS]: wait, then keep what is on screen and the words the phone reads there.
picture() {
  sleep "${2:-2}"
  phone exec-out screencap -p >"$OUT/$1.png"
  screen >"$OUT/$1.xml"
  echo "  已截图 $1"
}
# tap "One|Other": the middle of the first thing on screen with one of those names.
tap() {
  local at
  at="$(screen | grep -iE "(text|content-desc)=\"($1)\"" | head -1 | sed -E 's/.*bounds="\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\]".*/\1 \2 \3 \4/')"
  [ -n "$at" ] || { echo "  屏幕上没找到: $1"; return 1; }
  # shellcheck disable=SC2086
  set -- $at
  phone shell input tap $((($1 + $3) / 2)) $((($2 + $4) / 2))
}
back() { phone shell input keyevent KEYCODE_BACK; }
open_app() { phone shell am start -W -n "$APP/.MainActivity" >>"$OUT/start.txt" 2>&1; }
internet() {
  if [ "$1" = on ]; then
    phone shell cmd connectivity airplane-mode disable >/dev/null 2>&1
    phone shell svc wifi enable; phone shell svc data enable
  else
    phone shell cmd connectivity airplane-mode enable >/dev/null 2>&1
    phone shell svc wifi disable; phone shell svc data disable
  fi
}

# ---------- The app ----------

{ phone shell getprop ro.build.version.release; phone shell getprop ro.product.cpu.abi
  phone shell dumpsys webviewupdate | grep -m1 'Current WebView'; } >"$OUT/phone.txt" 2>&1
phone uninstall "$APP" >/dev/null 2>&1
phone install -r "$APK" 2>&1 | tail -1
internet on
phone logcat -c

open_app
picture 01-start 0
picture 02-home 12

if tap 'Hablar|Talk|语音输入'; then
  picture 03-may-I-listen 3
  tap 'While using the app|Mientras la app está en uso|Mientras se usa la app|Allow|Permitir|使用时允许|仅在使用该应用时允许'
  picture 04-listening 2
  back
  picture 05-back-stops-listening 3
fi

if tap '¿Qué buscas o vendes\?|Looking for or selling\?|想找什么，或卖什么？'; then
  picture 06-keyboard 3
  phone shell input text 'bici'
  phone shell input keyevent KEYCODE_ENTER
  picture 07-search 9
  back
  picture 08-back-to-home 3
fi

if tap 'Vender|Sell|卖闲置'; then
  picture 09-sell 4
  back
  picture 10-back-closes-sell 2
fi

if tap 'Entrar|Login|登录'; then
  picture 11-sign-in 3
  tap '.*Google.*' && picture 12-google 8
  back
  sleep 2
fi

open_app
back; back; back
sleep 2
{ echo "after leaving with the back button:"; phone shell dumpsys activity activities | grep -m2 -E 'ResumedActivity'; } >>"$OUT/start.txt"

internet off
phone shell am force-stop "$APP"
open_app
picture 13-no-internet 8
back
sleep 1
{ echo "back on the offline page:"; phone shell dumpsys activity activities | grep -m2 -E 'ResumedActivity'; } >>"$OUT/start.txt"
open_app
internet on
picture 14-internet-again 20

phone logcat -d -v time >"$OUT/log.txt" 2>&1
grep -E 'FATAL EXCEPTION|AndroidRuntime' "$OUT/log.txt" | head -5
[ -n "$MINE" ] && phone emu kill >/dev/null 2>&1
echo "  截图在 $OUT"
