# 一甩就碎（flick-smash）— 拆分执行 Plan

> 状态：**已定档，待 Do**（用户确认前不建工程、不改业务代码）  
> 策划：`docs/flick-smash/design.md`  
> 生图：`docs/flick-smash/art-prompts.md`  
> 引擎：Cocos Creator **3.8.8**  
> 工程路线：**R2** — 空工程 + 拷形合广告壳（见下）  
> 空工程由谁建：**Agent 负责搭空工程骨架**（Do 时执行；非人在 IDE 里点新建）

---

## 1. 总目标

首包：无广告可玩的「一甩就碎」Android 可安装包，对齐策划主循环（斜甩雪球、5 层三角塔、一球结算刷塔、5 球结束、三靶切换、二次计分）。

---

## 2. 工程路线（已锁 R2）

| 选项 | 含义 | 结论 |
|---|---|---|
| R1 | 复制整个 `merge-pets` 再剥合成玩法 | **不选** |
| **R2** | **新建空工程 `flick-smash/`，再只拷形合广告/隐私/启动链壳** | **已选** |

**R2 下 Agent Do 时要做的「建空工程」：**

1. 在仓根创建 `flick-smash/`，对齐 Creator 3.8.8 最小可打开工程结构（`package.json` creator 版本、`assets/`、`settings/`、`tsconfig` 等；可对照形合精简，**不**整仓复制玩法资源）。  
2. 从 `merge-pets` **按需拷贝**广告壳清单（见仓库 Skill `taptap-ship-pipeline` / `reference-merge-pets.md`）：`AdGate`、`TapAuth`、隐私启动链相关、`ad-secrets.example.json`、Android 桥与 libs README 等。  
3. 配置：展示名「一甩就碎」、包名 `com.yanisjiang.flicksmash`、`ADS_ENABLED=false`；预存 mediaId/spaceId；真 secrets 从  
   `D:\Documents\Normal\android\flick-smash\ad-secrets.json` 拷到工程 gitignore 路径（**禁止提交**）。  
4. **不**在未确认 Do 前执行本段。

---

## 3. 拆分总览

| 块 | 做什么 | 不做什么 | 依赖 |
|---|---|---|---|
| **B1 工程壳** | Agent 建空工程 + 拷广告壳 + 关广告 + 包名/展示名 | 不播真广告；不改 merge-pets 产品逻辑 | — |
| **B2 对局竖切** | 斜甩、5 层塔、碰撞停稳、一球结算、刷塔、5 球结束 | 精美术/正式音效 | B1 |
| **B3 靶切换** | 右上竖向弹窗、三靶、换靶清场重刷 | 局内商城 | B2 |
| **B4 计分** | \(a=5,h=\lfloor N/3\rfloor,b=0\)，\(N=15\)；飘字 | 激励双倍 | B2 |
| **B5 打包** | 本地 JKS 签出可装包 | 上架材料全集 | B2～B4 |
| **B6 后置** | 美术替换、音效、开广告 | 不进首包必达 | 首包后 |

**执行序：** B1 → B2 → B4（可与 B3 穿插）→ B3 → B5；B6 另开。

---

## 4. 分块细则

### B1 — 工程壳

- **改哪些：** 新建 `flick-smash/**`（空工程骨架）；拷贝形合广告/隐私相关文件并改名配置；Android `applicationId` / `app_name`。  
- **不改什么：** `merge-pets` 合成玩法源码不当主战场改；首包不展示广告。  
- **验收：** Creator 3.8.8 能打开；包名/展示名正确；广告开关为关；能进到占位大厅或空场景。

### B2 — 对局竖切

- **改哪些：** `AimFlick`、雪球、`TowerBuilder`（层件数 1…5，\(N=15\)）、停稳结算、`RoundFlow`（5 球）、大厅/结算（无广告按钮）。  
- **不改什么：** 不阻塞等 AI 美术；碎裂可用简单反馈。  
- **验收：** 斜甩可砸塔 → 一球出分并刷塔 → 5 球结算 → 再来。

### B3 — 靶切换

- **改哪些：** 右上入口、竖向滚动弹窗、纸杯/易拉罐/雪砖（先色与参数差分）、切换清场重刷、弹窗时吞滑动。  
- **验收：** 三靶可切；剩球与分数保留；无误触抛球。

### B4 — 计分

- **改哪些：** \(x=0\to0\)；否则 \(5(x-h)^2\)，\(h=\lfloor15/3\rfloor=5\)；标签精准/散击/全碎。  
- **验收：** 倒 1、谷附近、全清相对分势符合策划示意。

### B5 — 打包

- **改哪些：** 构建配置签名指向  
  `D:\Documents\Normal\android\flick-smash\flick-smash-release.jks`（密码只读本地 credentials，**不写进仓库**）。  
- **验收：** 真机安装；桌面名「一甩就碎」；完整一局可玩。

### B6 — 后置（非首包）

- 美术按 `docs/flick-smash/art-prompts.md` 替换；正式音效；`ADS_ENABLED` 与点位接入。

---

## 5. Plan 必填栏（总）

| 项 | 内容 |
|---|---|
| **目标** | 见 §1 |
| **改哪些** | 见 §3～§4；首包文件集中在新建 `flick-smash/` |
| **不改什么** | 首包不播广告；不等精美术/音效；不把 merge-pets 当复制整仓玩法源（R2） |
| **禁区** | 密钥 / jks / `ad-secrets.json` 禁止进 git；玩法禁止直调广告 SDK；不猜未提供的后台参数 |
| **验收** | 各块验收 + 总验收 B2+B3+B4 可玩且 B5 可装 |
| **风险/未知** | 空工程骨架与 Creator 版本细节需与本机 3.8.8 对齐；物理手感需调参；无 GUI 时部分 `.scene` 可能需本机打开保存一次 |
| **回退** | 每块结束后注解标签 `conv/flick-smash-…` |
| **硬门槛** | 先 Plan 后 Do；最小改动；密钥不进仓；首包人工验收（暂无则不造 Autotest 炉子） |
| **本轮 Skill（Do 前 Read）** | 个人 + 仓库 `taptap-ship-pipeline`（拷壳清单）；标签按 `change-conversation-tag` / 现有约定 |

---

## 6. 明确暂缓

- 激励 / 插屏 / Banner **展示**（ID 已预存在策划与本地 secrets）  
- 正式音效、精美美术进包（几何可先上）  
- 整拷 merge-pets 玩法（已否决 R1）

---

## 7. 确认与开工口令

- 已确认：**R2**；**空工程由 Agent 建**；计划已进本文。  
- **当前：先不 Do。**  
- 开工时请人明确：`按 plan do` / `从 B1 do` 等。  

---

*写入对话约定；改路线或拆分时先改本文再 Do。*
