#!/bin/bash
# 双击运行：更新代码 → 打包 Android（scripts/android-release.sh）→ 有模拟器就试用一遍（scripts/android-smoke.sh）
# Everything runs inside main: updating the code can replace this very file while it runs.
main() {
  cd "$(dirname "$0")" || return 1
  LOG="./_to_delete_android-release.log"
  build() {
    echo "DESCU Android — $(date)"
    echo "工作目录: $(pwd)"
    echo
    echo "▶ 更新代码"
    git checkout -q -- "打包Android.command" 2>/dev/null
    git pull --ff-only origin main || { echo "代码没有更新成功，先不打包（旧代码打出来的是旧 App）。"; return 1; }
    ./scripts/android-release.sh || return 1
    echo
    echo "▶ 在模拟器里试用"
    ./scripts/android-smoke.sh || echo "（试用没有完成，不影响安装包。）"
  }
  build 2>&1 | tee "$LOG"
  if [ "${PIPESTATUS[0]}" -eq 0 ]; then
    echo; echo "✅ 打包成功。日志: $LOG" | tee -a "$LOG"
    open -R "android/app/build/outputs/bundle/release/app-release.aab" 2>/dev/null || true
  else
    echo; echo "❌ 没有打包成功。日志: $LOG" | tee -a "$LOG"
  fi
  echo "（可以关闭此窗口）"
}
main "$@"; exit
