---
name: taptap-ship-pipeline
description: >-
  Repo companion for TapTap Maker + Dirichlet ads shipping using merge-pets
  (形合) as the copy template. Use with personal skill taptap-ship-pipeline when
  integrating ads/TapTap, icons, Cocos splash, store copy, or onboarding a new
  game under taptap-games. Do not use for gameplay/level design.
---

# TapTap 上架流水线（仓库对照）

## 必读顺序

1. 个人 Skill：`~/.cursor/skills/taptap-ship-pipeline/SKILL.md`（总控阶段）
2. 本文件
3. 按需：
   - [reference-merge-pets.md](reference-merge-pets.md) — 形合路径与拷贝清单
   - [checklist.md](checklist.md) — 可勾选清单
   - [copy-templates.md](copy-templates.md) — 商店文案模板

## 本仓约定

- **模板工程**：`merge-pets/`（展示名「形合」）
- **广告**：Dirichlet **标准 SDK**（非聚合）；经 `IAdGate` / `TapAdBridge`
- **密钥**：`merge-pets/assets/resources/config/ad-secrets.json`（gitignore；样例 `ad-secrets.example.json`）
- **不做**：主玩法/关卡；不把密钥提交；不猜广告位 ID
- **TapPlay**：形合已踩坑——开局广告权限硬门会在沙箱卡死；细则与修复对照见 [reference-merge-pets.md](reference-merge-pets.md)「TapPlay 权限门卡死」

## 新项目最快路径

```text
1. 人：Dirichlet 测试媒体 + 三位 + AAR；Tap 应用 + MD5 + 登录/合规 + Token
2. Agent：从 merge-pets 拷广告壳到新工程（见 reference）→ 替换包名/展示名/ID
3. Agent：图标 + 开屏 + 隐私 URL + 启动链对齐形合
4. 真机验三类广告
5. Agent：商店文案；人：截图上传；Agent：Release 包；人：提审
```

缺 reference 中任一「人提供」字段 → **停，只问用户**。

## 与个人 Skill 的分工

| 文件 | 职责 |
|---|---|
| 个人 SKILL | 跨项目阶段、人机分工、通用坑 |
| 本 SKILL + reference | 本仓真实路径、可拷文件、形合默认值对照 |
| checklist / copy-templates | 执行勾选与文案填空 |
