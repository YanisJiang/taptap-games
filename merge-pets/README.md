# 形合（merge-pets）

Cocos Creator **3.8.8** · Android + TapTap Maker 短关卡合成（几何棋子）。

- Spec：`docs/superpowers/specs/2026-11-21-merge-pets-design.md`
- Plan：`docs/superpowers/plans/2026-11-21-merge-pets.md`

## 版本（可入库对照）

| 字段 | 当前值 | 本机实际写入处 |
|------|--------|----------------|
| `versionName` | **1.3.7** | `native/engine/android/app/build.gradle` |
| `versionCode` | **32** | 同上；每次试玩/提审包建议 +1，便于覆盖安装 |

打完包可用：

```bat
aapt dump badging dist\merge-pets-debug.apk | findstr version
```

## 第三方资源（CC0）

棋子现为 **Graphics 几何矢量**（不依赖萌宠贴图）。音效来自 [Kenney.nl](https://kenney.nl)（UI Audio / RPG Audio / Digital Audio），CC0 可商用。局内合成为 Digital 清脆电子叮。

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

包名占位：`GameConfig.ANDROID_PACKAGE` = `com.yanisjiang.mergepets`。

真广告走 **Dirichlet 标准 SDK**（原 TapADN），只改 `NativeAdGate` + `TapAdBridge`；玩法层禁止直调 SDK。

1. 后台建媒体/推广位后，复制 `assets/resources/config/ad-secrets.example.json` → `ad-secrets.json`，填入 `mediaKey` / `tapClientId` / `tapClientToken`（该文件已 gitignore）
2. 将官方 `dirichlet_ad_*.aar` 放入 `native/engine/android/app/libs/`（见该目录 README）
3. `GameConfig.ADS_ENABLED = true`；开局可「稍后再说」，点激励时再要隐私同意后才 init 广告
4. `GameConfig.TAP_AUTH_ENABLED = true`：真机走 Tap 登录 + 合规实名（开发者中心已开登录/暂无版号）；编辑器自动跳过
5. `GameConfig.PRIVACY_POLICY_URL`：填与商店一致的隐私政策 https 链接（开局「查看隐私政策」）
6. 启动顺序：隐私+广告同意（不同意则退出）→ 广告权限门 → 实名 → 健康忠告（CADPA 适龄图）→ 主菜单
7. 资质过审前只能测「测试」媒体/广告位；正式变现需改为正式并开启开关

### TapPlay 权限门卡死（已知坑 / 已修）

**现象**：Tap 内「开始游戏」点「同意并申请」后一直「正在申请权限…」。

**原因**：沙箱内系统权限弹窗常不可用，硬等电话状态+粗定位会挂死；若 `warmUp` 先等广告 SDK init / `resources.load`，回调丢失时 toast 永不结束。

**形合处理（≥ 1.3.7 / vc32）**：TapPlay 检测则跳过硬门；权限探测与 init 解耦；超时放行进游戏。实现见 `TapAdBridge` / `AdGate` / `GameApp`。流水线说明见仓库 Skill `taptap-ship-pipeline` → `reference-merge-pets.md`。

**注意**：修复必须**重传商店包**后 TapPlay 才生效；本机 `adb install` 不影响沙箱旧包。

## Android 构建

正式体验包请先关调试：`GameConfig.DEV_CHEATS = false`（当前默认已关）。

### 环境（本机已按此对齐）

- JDK 17：`JAVA_HOME=D:\Soft\Java\Jdk\Jdk17`
- Android SDK：`C:\Users\YanisJiang\AppData\Local\Android\Sdk`
  - platforms;android-33
  - build-tools;33.0.2
  - ndk;23.2.8568313
  - cmake;3.22.1
  - platform-tools
- Creator 偏好里 SDK/NDK 路径与上表一致（`~/.CocosCreator/profiles/v2/packages/android.json`）

### A. Debug 试玩（本机调试证书）

侧载时系统可能提示「签名来源不明」，属正常现象。

1. Project → Build → 平台 **Android**，包名 `com.yanisjiang.mergepets`，竖屏，**Debug Keystore**
2. 或用本目录 `buildConfig_android.json`（`useDebugKeystore: true`）
3. 命令行两步：

```bat
set JAVA_HOME=D:\Soft\Java\Jdk\Jdk17
set ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk
set ANDROID_SDK_ROOT=%ANDROID_HOME%

"D:\Soft\Cocos\Creator\3.8.8\CocosCreator.exe" --project "D:\Workspace\taptap-games\merge-pets" --build "platform=android;debug=true;configPath=D:\Workspace\taptap-games\merge-pets\buildConfig_android.json"

cd /d D:\Workspace\taptap-games\merge-pets\build\android\proj
gradlew.bat assembleDebug
```

产物：

- `build/android/proj/build/merge-pets/outputs/apk/debug/merge-pets-debug.apk`
- 可复制到 `dist/merge-pets-debug.apk`（`dist/` 不入库）

```bat
adb install -r dist\merge-pets-debug.apk
```

### B. Release 签名（渠道 / 商店）

1. 本机准备 keystore（**勿提交到 git**），例如：`%USERPROFILE%\.android\merge-pets-release.jks`
2. Creator Build 面板：关闭 Debug Keystore，填 keystore 路径 / 密码 / alias
3. 或改本地 `native/engine/android/app/build.gradle` 的 `signingConfigs.release` 后：

```bat
cd /d D:\Workspace\taptap-games\merge-pets\build\android\proj
gradlew.bat assembleRelease
```

产物一般在：

`build/android/proj/build/merge-pets/outputs/apk/release/`

未配置 keystore 前不要强行 `assembleRelease`。提审前把上表 `versionCode` 再 +1，并与商店后台填写一致。

### 若 SDK 缺失

```bat
sdkmanager --sdk_root=%ANDROID_HOME% "platform-tools" "platforms;android-33" "platforms;android-36" "build-tools;33.0.2" "build-tools;36.0.0" "ndk;23.2.8568313" "cmake;3.22.1"
```

许可证需全部 `y` 接受后再装包。原生工程当前 `PROP_COMPILE_SDK_VERSION=36`，需有 android-36 + build-tools 36。
