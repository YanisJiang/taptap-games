# 形合（merge-pets）对照与拷贝清单

模板根：`merge-pets/`。新工程按表拷贝后 **全局替换** 包名 / 展示名 / 广告 ID。

## 配置与密钥

| 路径 | 职责 |
|---|---|
| `assets/scripts/config/GameConfig.ts` | `APP_DISPLAY_NAME`、`ADS_ENABLED`、`TAP_AUTH_ENABLED`、`PRIVACY_POLICY_URL`、`AGE_RATING_TIP`、`TAPAD_MEDIA_*`、三位 `SPACE_ID`、`ANDROID_PACKAGE`、`DEV_CHEATS`、插屏频控 |
| `assets/resources/config/ad-secrets.example.json` | 样例；复制为 `ad-secrets.json` |
| `assets/resources/config/ad-secrets.json` | `mediaKey` / `tapClientId` / `tapClientToken`（**勿提交**） |

形合曾用值（仅对照，新项目禁止照抄）：

- 包名 `com.taptapgames.mergepets`
- mediaId `1116104`，激励 `1078096`，插屏 `1078097`，Banner `1078108`

## 广告 / 实名代码

| 路径 | 职责 |
|---|---|
| `assets/scripts/core/AdGate.ts` | `IAdGate`、`NativeAdGate`、隐私同意存储、经 `jsb` 调 `TapAdBridge` |
| `assets/scripts/core/NativeAdGate.ts` | 再导出（兼容旧路径） |
| `assets/scripts/core/TapAuth.ts` | Tap 登录 + 合规桥 |
| `assets/scripts/ui/GameApp.ts` | 启动链：隐私 → 权限门 → 实名 → 健康忠告 → 主菜单；广告展示点 |
| `native/engine/android/app/src/com/cocos/game/TapAdBridge.java` | Dirichlet 激励/插屏/Banner |
| `native/engine/android/app/src/com/cocos/game/TapAuthBridge.java` | Tap 登录/合规 |
| `native/engine/android/app/src/com/cocos/game/AppActivity.java` | Activity 侧接驳 |
| `native/engine/android/app/libs/README.md` | AAR 放置说明；AAR 本体不入库 |

拷到新项目时：同步 AndroidManifest 权限（电话/粗定位等广告门需要的项）、gradle 依赖 AAR。

## 品牌 / 开屏 / 商店图

| 路径 | 职责 |
|---|---|
| `native/engine/android/app/.../res` + `AndroidManifest.xml` | `app_name`、`@mipmap/ic_launcher` |
| `design/xinghe-icon-source.png` / `xinghe-icon-1024.jpg` | 图标源 |
| `design/xinghe-splash.png` | 自定义开屏：logo → 名 → Made with |
| `design/_patch_splash_settings.py` | 构建后写入 `splashScreen`，防 CLI 丢自定义 |
| `settings/v2/packages/builder.json` | `splash-setting` → `project://design/xinghe-splash.png` |
| `settings/v2/packages/information.json` | `customSplash` / `removeSplash` 标记 |
| `design/_make_promo_1920.py` | 横宣 1920×1080 |
| `design/xinghe-promo-1920x1080.*` | 成品横宣 |
| `docs/privacy-policy-template.docx`（仓根 `docs/`） | 隐私模板；公开 https 用腾讯文档等 |

开屏注意：每次构建后若变回默认 Cocos，重跑 patch 或检查 builder 是否仍指向自定义图。

## 构建与真机

| 项 | 形合习惯 |
|---|---|
| Creator | 3.8.8；启动 LoadingScene |
| 包名 | 与 Tap / Dirichlet 一致 |
| Debug | 可侧载；正式提审用 Release + 正式签名 |
| 版本 | `native/.../app/build.gradle` 的 versionName / versionCode 递增 |
| 发行前 | `GameConfig.DEV_CHEATS = false`；确认无调试浮层 |
| 无广告录屏包 | 临时 `ADS_ENABLED=false`（或等价）打一包，录完改回 |

详见 `merge-pets/README.md`「广告开关」「Android 构建」。

## 启动链（已验证，新项目默认对齐）

```text
隐私+广告同意（不同意并退出）
  → 广告权限门（同意并申请；系统拒绝则留在门页）
       ※ TapPlay/沙箱：跳过硬门（见下「TapPlay 权限门卡死」）
  → Tap 实名（未通过不进主菜单）
  → 健康忠告 + 8+ 图
  → 主菜单（Banner 等）
```

玩法内：激励发奖；插屏按 `INTERSTITIAL_SKIP_FIRST_LEVELS` + `INTERSTITIAL_COOLDOWN_SEC`；Banner 在主界面/对局底栏，其它页藏。

## TapPlay 权限门卡死（形合 2026-11-23 / 1.3.7+）

| 项 | 内容 |
|---|---|
| 现象 | TapPlay「开始游戏」点「同意并申请」后一直「正在申请权限…」 |
| 根因 | 硬等电话状态+粗定位；沙箱弹窗不可用；`warmUp` 先 `ensureInit`/`load` 时可能永不回调 |
| 修复 | `TapAdBridge.isTapPlayEnv` 跳过 probe；`AdGate.warmUp` 先权限后 init、超时 soft pass；`GameApp` 约 12s 总超时放行 |
| 关键文件 | `TapAdBridge.java`、`AdGate.ts`、`GameApp.ts` |
| 验收 | TapPlay 能进主菜单；普通安装包拒绝权限仍应留在门页（显式 denied） |
| 上架 | 修复后必须**重传商店 APK**；adb 装机不影响沙箱内旧包 |

禁区：不要为了 TapPlay 在玩法层开永久广告后门；密钥/keystore 不进 git。

## 排障顺序

1. 包名 / mediaId / spaceId / mediaKey 是否同一媒体、测试状态  
2. Tap MD5 是否无冒号且与当前 keystore 一致  
3. AAR 是否在 `libs/`  
4. 隐私是否已同意、权限是否 ok  
5. **TapPlay 卡在权限 toast** → 先对上节「TapPlay 权限门卡死」，确认商店包版本 ≥ 含修复的 versionCode  
6. 再查桥日志 / 游戏内 toast（禁止用 Fake 静默成功掩盖失败）
