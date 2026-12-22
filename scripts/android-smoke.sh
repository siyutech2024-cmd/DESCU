#!/bin/bash
# =============================================================================
# DESCU — try the freshly built app on an Android emulator and take pictures of what happens:
# first screen, talking, searching, selling, signing in, the back button, no internet, internet again.
#
#   ./scripts/android-smoke.sh     # after scripts/android-release.sh
#
# Pictures, the words on each screen and the phone's log go to android/smoke/ (never committed).
# Only an emulator is used, never a phone that is plugged in: its DESCU came from Google Play.
# Without one in Android Studio, but with a system image downloaded, it makes a phone of its own in
# android/smoke-phone/ and removes it again at the end.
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
OWN="$ROOT/android/smoke-phone"
export ANDROID_HOME="$SDK" ANDROID_SDK_ROOT="$SDK"

[ -f "$APK" ] || { echo "  没有安装包可以试用：$APK"; exit 1; }
[ -x "$ADB" ] && [ -x "$EMULATOR" ] || { echo "  这台电脑没有安卓模拟器程序，跳过试用。"; exit 0; }
mkdir -p "$OUT"
rm -f "$OUT"/*.png "$OUT"/*.xml "$OUT"/*.txt "$OUT"/*.log

# ---------- An emulator ----------

ADB_WAS_ON="$(pgrep -x adb | head -1)"
running() { "$ADB" devices | awk '/^emulator-/ && $2 == "device" { print $1; exit }'; }
booted() { [ -n "$PHONE" ] && [ "$("$ADB" -s "$PHONE" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; }

# make_phone android-36.1/google_apis_playstore/arm64-v8a: a plain phone with that system.
make_phone() {
  local api="${1%%/*}" abi="${1##*/}" tag
  tag="${1#*/}"; tag="${tag%%/*}"
  local cpu="$abi"
  [ "$abi" = arm64-v8a ] && cpu=arm64
  rm -rf "$OWN"; mkdir -p "$OWN/descu.avd"
  printf 'avd.ini.encoding=UTF-8\npath=%s\ntarget=%s\n' "$OWN/descu.avd" "$api" >"$OWN/descu.ini"
  cat >"$OWN/descu.avd/config.ini" <<INI
AvdId=descu
PlayStore.enabled=$([ "$tag" = google_apis_playstore ] && echo yes || echo no)
abi.type=$abi
avd.ini.displayname=DESCU
avd.ini.encoding=UTF-8
disk.dataPartition.size=4G
fastboot.forceColdBoot=yes
hw.audioInput=yes
hw.camera.back=emulated
hw.camera.front=emulated
hw.cpu.arch=$cpu
hw.cpu.ncore=4
hw.gps=yes
hw.gpu.enabled=yes
hw.gpu.mode=auto
hw.initialOrientation=portrait
hw.keyboard=no
hw.lcd.density=420
hw.lcd.height=2400
hw.lcd.width=1080
hw.mainKeys=no
hw.ramSize=2048
image.sysdir.1=system-images/$1/
tag.id=$tag
vm.heapSize=256
INI
}

PHONE="$(running)"
STARTED=""
if [ -z "$PHONE" ]; then
  NAME="$("$EMULATOR" -list-avds 2>/dev/null | grep -Ev '^(INFO|WARNING|ERROR)|^$' | head -1)"
  if [ -z "$NAME" ]; then
    IMAGE="$(cd "$SDK/system-images" 2>/dev/null && ls -d android-*/google*/* 2>/dev/null | sort -V | tail -1)"
    [ -n "$IMAGE" ] || { echo "  Android Studio 里没有模拟器，也没有下载系统镜像，跳过试用。"; exit 0; }
    echo "  临时建一台模拟器（${IMAGE}），用完会删掉"
    make_phone "$IMAGE"
    export ANDROID_AVD_HOME="$OWN"
    NAME=descu
  fi
  echo "  正在启动模拟器 ${NAME}（在后台，不会弹出窗口）"
  "$EMULATOR" -avd "$NAME" -no-window -no-audio -no-boot-anim -no-snapshot >"$OUT/emulator.log" 2>&1 &
  STARTED=$!
fi
# Leave nothing running and nothing behind, however this ends.
finish() {
  [ -n "$STARTED" ] || return
  [ -n "$PHONE" ] && "$ADB" -s "$PHONE" emu kill >/dev/null 2>&1
  for _ in $(seq 1 20); do kill -0 "$STARTED" 2>/dev/null || break; sleep 1; done
  kill "$STARTED" 2>/dev/null
  [ -n "$ADB_WAS_ON" ] || "$ADB" kill-server >/dev/null 2>&1
  rm -rf "$OWN"
}
trap finish EXIT
for _ in $(seq 1 100); do
  PHONE="$(running)"
  booted && break
  [ -z "$STARTED" ] || kill -0 "$STARTED" 2>/dev/null || break
  sleep 3
done
booted || { echo "  模拟器没有启动成功："; tail -5 "$OUT/emulator.log"; exit 1; }

phone() { "$ADB" -s "$PHONE" "$@"; }
screen() { phone exec-out uiautomator dump /dev/tty 2>/dev/null | tr '>' '\n'; }
# picture NAME [SECONDS]: wait, then keep what is on screen and the words the phone reads there.
picture() {
  sleep "${2:-2}"
  phone exec-out screencap -p >"$OUT/$1.png"
  screen >"$OUT/$1.xml"
  echo "  已截图 $1"
}
# tap "One|Other" [X Y]: the middle of the first thing on screen with one of those names; when the
# phone cannot read the screen, the point X Y (in hundredths of its width and height).
tap() {
  local at size x="${2:-}" y="${3:-}"
  at="$(screen | grep -iE "(text|content-desc)=\"($1)\"" | head -1 | sed -E 's/.*bounds="\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\]".*/\1 \2 \3 \4/')"
  if [ -z "$at" ] && [ -n "$y" ]; then
    size="$(phone shell wm size | sed -E 's/.* ([0-9]+)x([0-9]+).*/\1 \2/' | tail -1)"
    echo "  按位置点: $1"
    phone shell input tap $((${size% *} * x / 100)) $((${size#* } * y / 100))
    return 0
  fi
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

if tap 'Hablar|Talk|语音输入' 79 93; then
  picture 03-may-I-listen 3
  tap 'While using the app|Mientras la app está en uso|Mientras se usa la app|Allow|Permitir|使用时允许|仅在使用该应用时允许'
  picture 04-listening 2
  back
  picture 05-back-stops-listening 3
fi

if tap '¿Qué buscas o vendes\?|Looking for or selling\?|想找什么，或卖什么？' 45 93; then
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
echo "  截图在 $OUT"
