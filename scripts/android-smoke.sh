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
  local cpu="$abi" RAM=3072
  [ "$(($(sysctl -n hw.memsize 2>/dev/null || echo 0) / 1073741824))" -ge 16 ] && RAM=4096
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
hw.ramSize=$RAM
image.sysdir.1=system-images/$1/
tag.id=$tag
vm.heapSize=256
INI
}

PHONE="$(running)"
STARTED=""
# start_phone GPU: true once it has started up.
start_phone() {
  "$EMULATOR" -avd "$NAME" -no-window -no-audio -no-boot-anim -no-snapshot -gpu "$1" >"$OUT/emulator.log" 2>&1 &
  STARTED=$!
  for _ in $(seq 1 80); do
    kill -0 "$STARTED" 2>/dev/null || return 1
    PHONE="$(running)"
    booted && return 0
    sleep 3
  done
  return 1
}
stop_phone() {
  [ -n "$STARTED" ] || return
  [ -n "$PHONE" ] && "$ADB" -s "$PHONE" emu kill >/dev/null 2>&1
  for _ in $(seq 1 20); do kill -0 "$STARTED" 2>/dev/null || break; sleep 1; done
  kill "$STARTED" 2>/dev/null
  STARTED=""; PHONE=""
}
# Leave nothing running and nothing behind, however this ends.
finish() {
  [ -n "$STARTED" ] || return
  stop_phone
  [ -n "$ADB_WAS_ON" ] || "$ADB" kill-server >/dev/null 2>&1
  rm -rf "$OWN"
}
trap finish EXIT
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
  # The computer's own graphics are much faster; not every computer can lend them to a hidden window.
  start_phone host || { stop_phone; start_phone auto; } || { echo "  模拟器没有启动成功："; tail -5 "$OUT/emulator.log"; exit 1; }
fi

phone() { "$ADB" -s "$PHONE" "$@"; }
# What is on screen, as the phone would read it aloud: kept in $NOW.
NOW="$OUT/.now"
read_screen() { phone exec-out uiautomator dump /dev/tty 2>/dev/null | tr '>' '\n' >"$NOW"; }
named() { grep -iE "(text|content-desc|hint)=\"($1)\"" "$NOW" | head -1; }
# see "One|Other" [SECONDS]: wait until something with one of those names is on screen.
see() {
  local end=$(($(date +%s) + ${2:-25}))
  while :; do
    read_screen
    [ -n "$(named "$1")" ] && return 0
    [ "$(date +%s)" -ge "$end" ] && { echo "  等了 ${2:-25} 秒没看到: $1"; return 1; }
    sleep 1
  done
}
press_named() {
  local at
  at="$(named "$1" | sed -E 's/.*bounds="\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\]".*/\1 \2 \3 \4/')"
  [ -n "$at" ] || return 1
  # shellcheck disable=SC2086
  set -- $at
  phone shell input tap $((($1 + $3) / 2)) $((($2 + $4) / 2))
}
# tap "One|Other" [SECONDS]: wait for it, then press its middle.
tap() { see "$1" "${2:-15}" && press_named "$1"; }
# picture NAME [SECONDS]: keep what is on screen and its words.
picture() {
  sleep "${2:-1}"
  phone exec-out screencap -p >"$OUT/$1.png"
  read_screen; cp "$NOW" "$OUT/$1.xml"
  echo "  已截图 $1"
}
back() { phone shell input keyevent KEYCODE_BACK; sleep 1; }
open_app() { phone shell am start -W -n "$APP/.MainActivity" >>"$OUT/start.txt" 2>&1; }
in_front() { phone shell dumpsys activity activities | grep -m1 -E 'ResumedActivity' | sed -E 's/.* ([a-z0-9_.]+)\/.*/\1/'; }
# comes_back SECONDS: wait until DESCU is in front again.
comes_back() { for _ in $(seq 1 "$1"); do [ "$(in_front)" = "$APP" ] && return 0; sleep 1; done; echo "  等了 $1 秒，DESCU 没有回到前面"; return 1; }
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

HOME_FIELD='¿Qué buscas o vendes\?|Looking for or selling\?|想找什么，或卖什么？'
SEARCH_FIELD='Más barato, con envío…|Cheaper, shipped…|便宜点、要邮寄…'
ALLOW='While using the app|Mientras la app está en uso|Mientras se usa la app|使用时允许|仅在使用该应用时允许|Allow|Permitir|允许'

{ phone shell getprop ro.build.version.release; phone shell getprop ro.product.cpu.abi
  phone shell dumpsys webviewupdate | grep -m1 'Current WebView package'; } >"$OUT/phone.txt" 2>&1
phone shell settings put global hide_error_dialogs 1
for what in window_animation_scale transition_animation_scale animator_duration_scale; do phone shell settings put global $what 0; done
# A new phone is busy with itself for a few minutes after its first start.
echo "  等模拟器安静下来"
for _ in $(seq 1 48); do
  load="$(phone shell cat /proc/loadavg 2>/dev/null | cut -d. -f1)"
  [ "${load:-99}" -lt 5 ] && break
  sleep 5
done
phone uninstall "$APP" >/dev/null 2>&1
phone install -r "$APK" 2>&1 | tail -1
internet on
phone logcat -c

open_app
picture 01-start 0
see "$HOME_FIELD" 90
picture 02-home

if tap 'Hablar|Talk|语音输入'; then
  see "$ALLOW" 20; picture 03-may-I-listen
  press_named "$ALLOW"
  see 'Te escucho…|I.{1,6}m listening…|我在听…' 15
  picture 04-listening
  picture 05-nobody-spoke 9
fi

if tap "$HOME_FIELD"; then
  for _ in $(seq 1 25); do phone shell dumpsys input_method | grep -q 'mInputShown=true' && break; sleep 1; done
  picture 06-keyboard 3
  phone shell input text 'bici'
  phone shell input keyevent KEYCODE_ENTER
  see "$SEARCH_FIELD" 30
  picture 07-search 7
  back; see "$HOME_FIELD" 15
  picture 08-back-to-home
fi

if tap 'MX.[0-9,]+'; then
  see 'Comprar|Buy|购买' 20
  picture 09-listing 3
  back; see "$HOME_FIELD" 15
fi

if tap 'Usar una foto|Use a photo|用照片'; then
  see 'Elegir de mis fotos|Choose from my photos|从相册选' 10
  picture 10-photo-search
  back
fi

if tap 'Vender|Sell|卖闲置'; then
  see 'Tomar foto|Camera|拍照' 15
  picture 11-sell
  press_named 'Tomar foto|Camera|拍照'
  see "$ALLOW" 15; picture 12-may-I-use-the-camera
  press_named "$ALLOW"
  # The phone's own camera: take the photo and accept it.
  see 'Shutter|Obturador|快门' 60
  picture 13-camera 5
  press_named 'Shutter|Obturador|快门'
  see 'Done|Listo|完成' 40 && press_named 'Done|Listo|完成'
  comes_back 30
  picture 14-photo-taken 10
  back; see "$HOME_FIELD" 20
  picture 15-back-closes-sell 3
fi

if tap 'Entrar|Login|登录'; then
  see '.*Google.*' 10
  picture 16-sign-in
  press_named '.*Google.*'
  picture 17-google 15
  echo "sign-in in front: $(in_front)" >>"$OUT/start.txt"
  # What Google sends back in the end, with a key that is not real: the app comes back and stays as it was.
  phone shell "am start -a android.intent.action.VIEW -d 'com.venya.marketplace://#access_token=x&refresh_token=x'" >>"$OUT/start.txt" 2>&1
  comes_back 15
  echo "after the sign-in link, in front: $(in_front)" >>"$OUT/start.txt"
  picture 18-sign-in-link 4
fi

open_app
for n in 1 2 3 4; do
  back; sleep 2
  [ "$(in_front)" = "$APP" ] || { echo "left the app after $n x back" >>"$OUT/start.txt"; break; }
done

internet off
phone shell am force-stop "$APP"
open_app
see '.*sin internet.*|.*offline.*|没有网络了。' 40
picture 19-no-internet
back
echo "back without internet, in front: $(in_front)" >>"$OUT/start.txt"
open_app
internet on
see "$HOME_FIELD" 120
picture 20-internet-again

phone logcat -d -v time >"$OUT/log.txt" 2>&1
grep -E 'FATAL EXCEPTION|ANR in|Displayed com.venya' "$OUT/log.txt" | cut -c1-200 | head -12
rm -f "$NOW"
echo "  截图在 $OUT"
