# 合萌宠（Merge Pets）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 `merge-pets/` 用 Cocos Creator 3.8.x 做出可玩的短关卡合成小游戏（主界面→选关→对局→结算），广告先走假 AdGate，再接 Android 真 SDK。

**Architecture:** 纯 TypeScript 棋盘逻辑与 Cocos 组件分离；关卡 JSON 驱动；UI 只调 Board / Progress / AdGate；广告一律经 AdGate。

**Tech Stack:** Cocos Creator 3.8.8（本机 `D:\Soft\Cocos\Creator\3.8.8\`）、TypeScript、本地 `sys.localStorage`、Android 构建（后置任务）

**Spec:** `docs/superpowers/specs/2026-11-21-merge-pets-design.md`

## Global Constraints

- 平台：仅 Android + TapTap（第一版不做 iOS）
- 棋盘：6×6；相邻四向合成；等级 1～8；8 为终阶
- 变现：激励为主 + 关尾插屏；开发默认 `adsEnabled=false`
- 不做：内购、账号、排行榜、多语言、物理掉落合成
- 引擎：Cocos Creator；不用 Godot/Unity
- 玩法逻辑禁止直接调广告 SDK

---

## File Structure

```text
merge-pets/                          # Cocos 3.8 工程根
  package.json
  tsconfig.json
  settings/...
  assets/
    scripts/
      core/
        Board.ts                     # 棋盘状态与合成/胜负
        Types.ts                     # Cell、Goal、LevelDef 等类型
        LevelLoader.ts               # 读 JSON → LevelDef
        ProgressStore.ts             # 通关星级、插屏冷却
        AdGate.ts                    # 接口 + FakeAdGate
        StarCalc.ts                  # 星级计算
      ui/
        MainMenu.ts
        LevelSelect.ts
        BattleController.ts          # 对局：拖拽、HUD、胜负弹窗
        SettlePanel.ts
      config/
        GameConfig.ts                # adsEnabled、插屏冷却秒数、前 N 关无插屏
    resources/levels/
      levels.json                    # 约 25 关
    scenes/
      Main.scene
      LevelSelect.scene
      Battle.scene
    textures/pets/                   # 占位色块 → 后换 AI 图
  tests/                             # 纯逻辑单测（不依赖 cc runtime）
    board.test.mjs
docs/superpowers/plans/2026-11-21-merge-pets.md
```

---

### Task 1: 建 Cocos 工程骨架 + 类型定义

**Files:**
- Create: `merge-pets/`（Cocos Creator 3.8.8 空 2D 工程）
- Create: `merge-pets/assets/scripts/core/Types.ts`
- Create: `merge-pets/assets/scripts/config/GameConfig.ts`
- Modify: 根 `README.md` 当前项目表增加一行

**Interfaces:**
- Consumes: 无
- Produces:
  - `export type PetLevel = 1|2|3|4|5|6|7|8`
  - `export type Cell = { level: PetLevel } | { obstacle: true } | null`
  - `export type Goal =
      | { type: 'reachLevel'; level: PetLevel; count: number }
      | { type: 'clearObstacles'; count: number }`
  - `export type LevelDef = {
      id: number;
      moves: number;
      maxRevives: number; // 1|2
      reviveMode: 'addMoves' | 'clearCells';
      reviveValue: number; // +步数 或 清格数
      board: Cell[][]; // 6x6
      goals: Goal[];
    }`
  - `GameConfig.ADS_ENABLED = false`
  - `GameConfig.INTERSTITIAL_COOLDOWN_SEC = 90`
  - `GameConfig.INTERSTITIAL_SKIP_FIRST_LEVELS = 3`

- [ ] **Step 1: 用 Creator 3.8.8 创建空 2D 工程到 `merge-pets/`**

若 CLI 可用则用 CLI；否则在 Creator 里 New Project → Empty(2D) → 路径 `D:\Workspace\taptap-games\merge-pets`。确认 `package.json` 里引擎版本为 3.8.x。

- [ ] **Step 2: 写入 Types.ts 与 GameConfig.ts（内容见 Interfaces）**

- [ ] **Step 3: 更新根 README 项目表**

增加：`| 合萌宠 | merge-pets/ | Spec 已定，开发中 |`

- [ ] **Step 4: Commit**

```bash
git add merge-pets README.md
git commit -m "chore: scaffold merge-pets Cocos 3.8 project and core types"
```

---

### Task 2: Board 纯逻辑（可单测）

**Files:**
- Create: `merge-pets/assets/scripts/core/Board.ts`
- Create: `merge-pets/tests/board.test.mjs`

**Interfaces:**
- Consumes: `Types.ts`（Cell, LevelDef, Goal, PetLevel）
- Produces:
  - `class Board`
  - `constructor(def: LevelDef)`
  - `getCell(r: number, c: number): Cell`
  - `getMovesLeft(): number`
  - `getReviveUsed(): number`
  - `canMerge(r1,c1,r2,c2): boolean` — 同阶、四向相邻、非障碍、非终阶 8 不可再合到 9
  - `tryMerge(r1,c1,r2,c2): { ok: true; newLevel: PetLevel } | { ok: false; reason: string }` — 成功则消耗 1 步
  - `isWon(): boolean` — 所有 goals 满足
  - `isLost(): boolean` — 步数用尽，或（满盘且不存在任何可合）
  - `applyRevive(): { ok: boolean }` — 未超 maxRevives 时按 reviveMode 生效
  - `clearObstacleAt(r,c): boolean` — 激励清障用
  - `countPetsAtLevel(level: PetLevel): number`
  - `countObstacles(): number`
  - `cloneBoard(): Cell[][]` — 测试/UI 快照

规则要点：
- 合成：`(r1,c1)` 清空，`(r2,c2)` 变为 `level+1`（上限 8；level 8 不可再合）
- 障碍格不可作为合成目标或来源
- `isLost`：movesLeft===0 且未赢；或无空位且无可合边且未赢

- [ ] **Step 1: 写失败单测 `tests/board.test.mjs`（用 node 跑，不 import cc）**

至少覆盖：
1. 相邻同阶可合 → 出 level+1，步数 -1  
2. 对角不可合  
3. 达到 reachLevel 目标 → `isWon()`  
4. 步数 0 → `isLost()`  
5. `applyRevive` addMoves 成功增加步数且次数受限  

- [ ] **Step 2: 跑测确认失败**

```bash
node --test merge-pets/tests/board.test.mjs
```

Expected: FAIL（Board 未实现或断言失败）

- [ ] **Step 3: 实现 Board.ts 使测试通过**

- [ ] **Step 4: 再跑测**

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add merge-pets/assets/scripts/core/Board.ts merge-pets/tests/board.test.mjs
git commit -m "feat: add merge board core logic with unit tests"
```

---

### Task 3: LevelLoader + 首批关卡 JSON

**Files:**
- Create: `merge-pets/assets/scripts/core/LevelLoader.ts`
- Create: `merge-pets/assets/resources/levels/levels.json`

**Interfaces:**
- Consumes: `LevelDef`
- Produces: `loadLevels(): Promise<LevelDef[]>` / 同步读资源后缓存；`getLevel(id: number): LevelDef`

`levels.json` 结构：
```json
{ "levels": [ /* LevelDef[]，id 从 1 */ ] }
```

内容要求：
- 共 **25** 关；前 **5** 关教程（目标 Lv3～Lv4、步数宽松、无或少障碍）
- 每关 `board` 必须 6×6；`maxRevives` 为 1 或 2；`reviveMode` 明确

- [ ] **Step 1: 手写 levels.json（25 关）与 LevelLoader.ts**

- [ ] **Step 2: 用小脚本或单测断言：关卡数=25、每关 6×6、id 连续**

- [ ] **Step 3: Commit**

```bash
git commit -m "feat: add 25 level configs and LevelLoader"
```

---

### Task 4: ProgressStore + StarCalc + AdGate（假实现）

**Files:**
- Create: `merge-pets/assets/scripts/core/ProgressStore.ts`
- Create: `merge-pets/assets/scripts/core/StarCalc.ts`
- Create: `merge-pets/assets/scripts/core/AdGate.ts`

**Interfaces:**
- Consumes: `GameConfig`, `LevelDef`
- Produces:
  - `StarCalc.calc(movesLeft: number, movesTotal: number): 1|2|3`  
    - 剩余 ≥50% → 3；≥20% → 2；否则 1
  - `ProgressStore.load(): ProgressData`（损坏则默认）
  - `ProgressStore.saveWin(levelId, stars)`
  - `ProgressStore.getStars(levelId): 0|1|2|3`
  - `ProgressStore.getMaxUnlocked(): number` — 通关到的下一关解锁
  - `ProgressStore.canShowInterstitial(levelId): boolean` — 冷却 + 跳过前 N 关
  - `ProgressStore.markInterstitialShown()`
  - `interface IAdGate { showRewarded(): Promise<'completed'|'skipped'|'failed'>; showInterstitial(): Promise<'shown'|'skipped'> }`
  - `class FakeAdGate implements IAdGate` — rewarded 默认 `completed`（可配置）；interstitial 看 ProgressStore

- [ ] **Step 1: 实现上述三者；Progress 损坏 JSON 时回退默认不抛错**

- [ ] **Step 2: 最小 node 测：星级边界、插屏前 3 关跳过、冷却内跳过**

- [ ] **Step 3: Commit**

```bash
git commit -m "feat: add progress, star calc, and fake AdGate"
```

---

### Task 5: 场景与对局 UI（可玩主链）

**Files:**
- Create: `merge-pets/assets/scenes/Main.scene`, `LevelSelect.scene`, `Battle.scene`
- Create: `merge-pets/assets/scripts/ui/MainMenu.ts`
- Create: `merge-pets/assets/scripts/ui/LevelSelect.ts`
- Create: `merge-pets/assets/scripts/ui/BattleController.ts`
- Create: `merge-pets/assets/scripts/ui/SettlePanel.ts`
- Create: 占位纹理 `merge-pets/assets/textures/pets/pet_1.png` … `pet_8.png`（纯色或几何）

**Interfaces:**
- Consumes: Board, LevelLoader, ProgressStore, StarCalc, IAdGate
- Produces: 可点击主链

行为：
- Main：开始 → LevelSelect
- LevelSelect：列出 1..25，未解锁灰显；点关进 Battle
- Battle：渲染 6×6；拖拽同阶相邻格触发 `tryMerge`；显示步数与目标；胜 → Settle；负 → 弹复活（调 AdGate.rewarded）或放弃
- Settle：显示星级；`saveWin`；可选双倍（再 rewarded）；然后 `showInterstitial`；按钮「下一关 / 选关」

- [ ] **Step 1: 搭三个场景与基础节点（Canvas、按钮、棋盘容器）**

- [ ] **Step 2: 实现 BattleController 拖拽合成与胜负弹窗**

- [ ] **Step 3: 编辑器预览：关卡 1 能合成并过关**

- [ ] **Step 4: Commit**

```bash
git commit -m "feat: wire main/select/battle UI playable loop"
```

---

### Task 6: Android 构建准备 + 真 AdGate 接口位（不接真 SDK 也可先出包）

**Files:**
- Create: `merge-pets/assets/scripts/core/NativeAdGate.ts`（空壳，方法内调用 `native` 或日志，未接 SDK 时等同 Fake）
- Modify: `GameConfig` 增加包名占位 `com.taptapgames.mergepets`
- Modify: 构建说明写入 `merge-pets/README.md`

**Interfaces:**
- Consumes: `IAdGate`
- Produces: `createAdGate(): IAdGate` — `ADS_ENABLED? Native : Fake`

- [ ] **Step 1: 工厂切换 + README 写清 Creator 构建 Android 步骤与广告 SDK 待定点（TapADN/穿山甲择一，须挂 AdGate 后）**

- [ ] **Step 2: 能打出 Debug APK（无真广告）安装到机或模拟器打开主链**

- [ ] **Step 3: Commit**

```bash
git commit -m "feat: add AdGate factory and Android build notes"
```

---

### Task 7: AI 美术替换占位（可并行，不阻塞可玩）

**Files:**
- Replace: `merge-pets/assets/textures/pets/pet_*.png`（8 阶统一风格）
- Modify: 应用图标与启动图占位

- [ ] **Step 1: 按统一风格生成/筛 8 阶萌宠图并替换**

- [ ] **Step 2: 对局目视验收风格一致**

- [ ] **Step 3: Commit**

```bash
git commit -m "art: replace pet placeholders with AI styled set"
```

---

## Spec Coverage（自检）

| Spec 项 | Task |
|---------|------|
| 6×6 / 四向合成 / 1～8 | Task 2 |
| 关卡目标与复活 | Task 2–3 |
| 25 关前 5 教程 | Task 3 |
| 星级结算 | Task 4–5 |
| 激励+插屏冷却/前 N 关 | Task 4–5 |
| AdGate 隔离 SDK | Task 4、6 |
| 存档损坏回退 | Task 4 |
| 主链 UI | Task 5 |
| Android 包 | Task 6 |
| AI 美术 | Task 7 |
| 真广告 SDK / TapTap 提审材料 | **本 Plan 后置**：出可玩包后再开「广告 SDK + 上架材料」子 Plan |

## 执行建议

优先顺序：Task 1 → 2 → 3 → 4 → 5，再 6；7 可与 5/6 并行。
