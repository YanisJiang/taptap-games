# 合萌宠（merge-pets）

Cocos Creator **3.8.8** · Android + TapTap 短关卡合成。

- Spec：`docs/superpowers/specs/2026-11-21-merge-pets-design.md`
- Plan：`docs/superpowers/plans/2026-11-21-merge-pets.md`

## 第三方资源（CC0）

美术动物与音效来自 [Kenney.nl](https://kenney.nl)（Animal Pack Remastered / UI Audio / RPG Audio / Digital Audio），CC0 可商用。局内合成为 Digital 清脆电子叮。

## 打开工程

用 `D:\Soft\Cocos\Creator\3.8.8\CocosCreator.exe` 打开本目录。首次打开会生成 `library/` / `temp/`。

启动场景用 **LoadingScene**（已挂 `LoadingProgress` → 自动加载 `GameApp` 主链）。

## 纯逻辑单测（不启编辑器）

```bash
npx tsx --test tests/board.test.ts tests/progress.test.ts
```

## 广告开关

| 配置 | 行为 |
|------|------|
| `GameConfig.ADS_ENABLED = false`（默认） | `FakeAdGate`，激励直接 completed |
| `ADS_ENABLED = true` | `NativeAdGate`（未接 SDK 时等同 Fake；接 SDK 只改此类） |

包名占位：`GameConfig.ANDROID_PACKAGE` = `com.taptapgames.mergepets`。

真广告待定点：**TapADN / 穿山甲择一**，必须挂在 `NativeAdGate` 后，玩法层禁止直调 SDK。

## Android 构建（Debug APK，无真广告）

### 环境（本机已按此对齐）

- JDK 17：`JAVA_HOME=D:\Soft\Java\Jdk\Jdk17`
- Android SDK：`C:\Users\YanisJiang\AppData\Local\Android\Sdk`
  - platforms;android-33
  - build-tools;33.0.2
  - ndk;23.2.8568313
  - cmake;3.22.1
  - platform-tools
- Creator 偏好里 SDK/NDK 路径与上表一致（`~/.CocosCreator/profiles/v2/packages/android.json`）

### 编辑器

1. Project → Build
2. 平台 **Android**，包名 `com.taptapgames.mergepets`，竖屏，Debug Keystore
3. Build → 再 Make / 编译，得到 APK
4. 也可用本目录 `buildConfig_android.json` 作导出配置参考

### 命令行（两步）

1）Creator 生成原生工程（退出码 **36** 为成功；若进程挂起可手动结束）：

```bat
set JAVA_HOME=D:\Soft\Java\Jdk\Jdk17
set ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk
set ANDROID_SDK_ROOT=%ANDROID_HOME%

"D:\Soft\Cocos\Creator\3.8.8\CocosCreator.exe" --project "D:\Workspace\taptap-games\merge-pets" --build "platform=android;debug=true;configPath=D:\Workspace\taptap-games\merge-pets\buildConfig_android.json"
```

2）Gradle 打 Debug APK：

```bat
cd /d D:\Workspace\taptap-games\merge-pets\build\android\proj
gradlew.bat assembleDebug
```

产物：

- `build/android/proj/build/merge-pets/outputs/apk/debug/merge-pets-debug.apk`
- 便于取用可复制到 `dist/merge-pets-debug.apk`（`dist/` 不入库）

安装到机：

```bat
adb install -r dist\merge-pets-debug.apk
```

### 若 SDK 缺失

```bat
sdkmanager --sdk_root=%ANDROID_HOME% "platform-tools" "platforms;android-33" "platforms;android-36" "build-tools;33.0.2" "build-tools;36.0.0" "ndk;23.2.8568313" "cmake;3.22.1"
```

许可证需全部 `y` 接受后再装包。原生工程当前 `PROP_COMPILE_SDK_VERSION=36`，需有 android-36 + build-tools 36。
