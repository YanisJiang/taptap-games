# 合萌宠（merge-pets）

Cocos Creator **3.8.8** · Android + TapTap 短关卡合成。

- Spec：`docs/superpowers/specs/2026-11-21-merge-pets-design.md`
- Plan：`docs/superpowers/plans/2026-11-21-merge-pets.md`

## 打开工程

用 `D:\Soft\Cocos\Creator\3.8.8\CocosCreator.exe` 打开本目录。首次打开会生成 `library/` / `temp/`。

启动场景用 **LoadingScene**（已挂 `LoadingProgress` → 自动加载 `GameApp` 主链）。

## 纯逻辑单测（不启编辑器）

```bash
npx tsx --test tests/board.test.ts tests/progress.test.ts
```

## Android 构建（无真广告）

1. 菜单 Project → Build，平台 Android，包名默认 `com.taptapgames.mergepets`（见 `GameConfig.ANDROID_PACKAGE`）
2. `GameConfig.ADS_ENABLED = false` 时走 `FakeAdGate`
3. 真广告：只改 `AdGate.ts` 里 `NativeAdGate`，接 TapADN/穿山甲等，玩法层不要直调 SDK
