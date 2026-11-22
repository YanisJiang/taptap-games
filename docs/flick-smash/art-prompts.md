# 一甩就碎 — AI 生图提示词与用法

> 配套策划：`docs/flick-smash/design.md`  
> 目标：0 成本 AI 出 **P0 美术**（雪球 / 三靶 / 碎片 / 背景 / 图标），再人工抠图统一。  
> 推荐工具：**Google Gemini** 或 **Bing 图像创建 / Copilot**（免费额度以各站为准）。

---

## 1. 用法（先读再贴）

### 1.1 推荐流程

```text
1. 选定一个工具（全文只用这一个，风格更稳）
2. 复制「共用前缀 + 共用后缀」
3. 按清单一件一图生成（不要一张图塞多种道具）
4. 满意则下载原图
5. 去底（白底→透明）→ 统一最长边 512 或 256
6. 按本文命名规则入库（工程建好后放进 assets）
```

### 1.2 共用锁风格（每次都带上）

**前缀（中英均可，建议英文模型更稳）：**

```text
Mobile casual game prop, clean soft cartoon, thick friendly outline, winter soft lighting, cozy and kid-safe, no violence, no blood,
```

**后缀（强烈建议每次都加）：**

```text
single object centered, plain pure white background, no text, no watermark, no logo, no brand, no hands, no character, high clarity silhouette, 3/4 front view
```

### 1.3 改图口令（同一对话里追问）

| 目的 | 对 AI 说 |
|---|---|
| 更简单 | `Simplify shapes, fewer details, larger readable silhouette` |
| 更统一 | `Match the same outline thickness and color palette as the previous image` |
| 去杂物 | `Remove all extra objects, only the prop on white` |
| 不要字 | `No letters, no numbers, no UI` |
| 再碎一点 | `More separated broken pieces, larger gaps between shards` |

### 1.4 禁忌（生成失败常见原因）

- 不要写真实品牌（可口可乐、雪花啤酒等）  
- 不要啤酒/酒瓶/破碎伤人暗示  
- 不要一次「出整套 UI+塔+雪球」大图（难切）  
- 不要依赖 AI 直接出带 Alpha 的 PNG 图集（多数要你后去底）  

### 1.5 导出与规格（人工）

| 项 | 建议 |
|---|---|
| 整件道具 | 透明底 PNG，最长边 **512** |
| 碎片单片 | 透明底 PNG，最长边 **256** |
| 背景 | 竖屏感 **1080×1920** 或可平铺条，可先不透明 |
| 应用图标 | **1024×1024**，主体居中留边 |
| 去底 | remove.bg / Photoshop / GIMP / Photopea（浏览器） |

### 1.6 建议文件名（入库前）

```text
snowball.png
snowball_shard_01.png … snowball_shard_04.png
cup.png
cup_shard_01.png …
can.png
can_shard_01.png …
snowbrick.png
snowbrick_shard_01.png …
bg_winter_side.png
icon_1024.png
ui_target_cup.png
ui_target_can.png
ui_target_snowbrick.png
```

本地可先丢：`D:\Documents\Normal\android\flick-smash\art\`（自建文件夹即可）。

---

## 2. 提示词清单（复制「前缀 + 本条 + 后缀」）

下列每条已含主题句；使用时仍建议再包一层 §1.2 前缀/后缀。

### 2.1 雪球（完整）

```text
A round soft snowball game item, slightly imperfect fluffy sphere, cool white and light blue shadow, cute casual game style
```

### 2.2 雪球碎片（一次出多片，白底分开）

```text
Sprite concept of 4 separated snowball broken chunks on white, soft packed snow pieces, clearly separated with gaps, same style as a cute game snowball, not dust only
```

### 2.3 纸杯（完整）

```text
An empty beige paper cup game prop, conical paper cup with rolled rim, simple cartoon material, lightweight look
```

### 2.4 纸杯碎片

```text
Sprite concept of 4 separated broken paper cup pieces on white, thin paper shards with curled edges, clearly separated, no full cup remaining
```

### 2.5 易拉罐（完整 · 无品牌）

```text
A plain soda can game prop, silver and soft blue, generic unbranded can, pull-tab simplified, cartoon casual game item, no logos no text
```

### 2.6 易拉罐碎片

```text
Sprite concept of 4 separated crushed soda can metal pieces on white, shiny metal shards, clearly separated, unbranded, no text
```

### 2.7 雪砖（完整）

```text
A frosted snow brick block game prop, rounded rectangular ice-snow brick, soft blue-white crystal frost, thick cartoon outline
```

### 2.8 雪砖碎片

```text
Sprite concept of 4 separated snow brick shards on white, blocky cracked ice-snow chunks that can turn to powder feel, clearly separated
```

### 2.9 侧视冬景背景（竖屏）

```text
Portrait mobile game background, side-view outdoor winter wooden platform on the right, soft snow ground, cool sky gradient, empty play space on the left for throwing, clean casual game art, no characters, no UI, no text
```

### 2.10 应用图标 1024

```text
App icon for a casual mobile game named conceptually snowball smash, memorable silhouette of a snowball flying into a small tower of cups, winter cozy colors, centered, simple shapes, readable at small size, no text
```

### 2.11 选靶列表用小图（三种各出一张）

**纸杯**

```text
UI inventory icon, beige paper cup centered, square composition, soft cartoon, white or soft snowy backdrop, no text
```

**易拉罐**

```text
UI inventory icon, unbranded silver-blue soda can centered, square composition, soft cartoon, no text no logo
```

**雪砖**

```text
UI inventory icon, frosted snow brick centered, square composition, soft cartoon, no text
```

---

## 3. 一次对话内的「套装」问法（可选）

若工具支持多轮，可先发：

```text
We are making art for a vertical casual game: player flicks a snowball to smash a tower. Style lock: clean soft cartoon, thick outline, winter cozy, kid-safe. Always white background for props. I will ask one asset at a time. Confirm style, then wait.
```

确认风格后再逐条粘贴 §2。  
**不要**让它「一次生成全部」——失败率高、风格易飘。

---

## 4. 验收（你自己看图用）

整件图勾选：

- [ ] 白底干净、主体居中  
- [ ] 无字、无水印、无品牌  
- [ ] 缩小到图标大小仍能认出是杯/罐/砖/雪球  
- [ ] 三种靶材质一眼可分  

碎片图勾选：

- [ ] 片与片有空隙，方便切开  
- [ ] 仍像对应材质（纸 / 金属 / 雪砖）  
- [ ] 不是糊成一坨粉  

---

## 5. 与工程的关系

- 第一版玩法可用几何色块；本目录图集用于 **可玩性/观感提升**，不阻塞竖切。  
- 正式音效仍待定；美术与音效可并行。  
- 商用前快速扫一眼所用 AI 服务的条款（免费档是否允许上架分发）。

---

*改提示词风格时：先改 §1.2 锁风格句，再重跑 §2，勿只改单条导致套装不齐。*
