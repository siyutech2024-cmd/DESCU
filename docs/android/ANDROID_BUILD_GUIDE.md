# Android App：怎么打包、怎么发布

**App 直接打开 https://descu.ai**（`capacitor.config.ts` 里的 `server.url`）。
网站一更新，App 里马上就是新的，不用重新打包，也没有任何地址或密钥要填。

只有下面这些内容改了，才需要重新打包：

| 改了什么 | 在哪里 |
|---|---|
| 图标、启动画面、权限、版本号 | `android/app/` |
| 语音输入（手机自带的语音识别） | `android/app/src/main/java/com/venya/marketplace/SpeechPlugin.java`，网页这边是 `src/lib/nativeSpeech.ts` |
| 没有网络时的页面 | `app-shell/index.html` |
| Capacitor 本身或它的插件 | `package.json` |

## 打包

1. 版本号加一：`android/app/build.gradle` 里的 `versionCode`（每次必须更大）和 `versionName`。
2. 在 Mac 上双击 **`打包Android.command`**。它会：
   - 更新代码（`git pull`）；
   - 检查 App 里有没有服务器地址、descu.ai 能不能打开，**没有就停下，不打包**；
   - 生成签名的安装包 `android/app/build/outputs/bundle/release/app-release.aab`，并再检查一次地址；
   - 如果 Android Studio 里建过模拟器，自动装上去试一遍，截图放在 `android/smoke/`。
3. 日志在 `_to_delete_android-release.log`。

需要：Android Studio（自带 JDK 和 SDK）、Node.js、`android/keystore.properties` 和它指向的密钥文件。
密钥文件和密码**永远不要提交到 Git**，丢了就不能再更新这个 App。

## 发布

Google Play Console → DESCU → 先放到「内部测试」，等 Google 的发布前报告（真机截图和崩溃记录）没有问题，再推到「正式版」。

## 为什么有那个地址检查

1.4、1.5、1.6 三个版本把网页装在 App 里，打包的电脑上没有填服务器地址，结果装好后没有商品、也不能登录。
现在 App 不再自带网页，打包时也会检查，不会再出现。

## 代码压缩（R8）

正式版开着压缩（Google Play 要求）。如果压缩失败，脚本会自动不压缩再打一次；
手动关闭用 `./gradlew -PshrinkCode=false bundleRelease`。
