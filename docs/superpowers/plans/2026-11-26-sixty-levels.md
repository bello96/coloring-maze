# 60 关 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 内置关卡从 80 关压到 60 关（1–30 关照旧，31–59 关是 29 张各有一个点子的新图，60 关是用户画的 20×12），地图上限改成 20×12。

**Architecture:** 关卡仍然是 `src/game/levels.ts` 里的一份 `LevelDef[]`，由 `tools/build-levels.ts` 写出：1–30 关照旧从缓存的候选里挑，31–60 关读新文件 `tools/designs.ts` 里定稿的字符画，算出最少步数和走法、做两种独立确认后写进去。`LevelDef` 多一个可选的 `dye`。尺寸上限只有 `LIMITS` 一处，游戏、配置页、Worker 共用。老存档（v1）按原来那 80 张图的指纹认成绩。

**Tech Stack:** TypeScript 7、vitest 5、HiGHS（`tools/mip.ts`）、Node 24 直接跑 `.ts`。

**Spec:** `docs/superpowers/specs/2026-11-26-sixty-levels-design.md`（先读它；本计划只写它没定的名字、签名和测试）

## Global Constraints

- **不提交 git、不推送、不部署、不碰线上 KV**：用户说"提交""推送""部署"才分别做（三道分开的命令）。每个任务以"本任务的测试 + `npx tsc --noEmit`"收尾。
- 1–30 关的图一格不变，只有第 22 关换成用户那张：
  `['.##......', '......S..', '##..##.#.', '##..##.#.', '.#.###.#.', '.#.##..##', '.#.##..##', '.........', '......##.']`，最少 22 步，染料 `#c0302b`。
- 第 60 关是用户的 20×12（20 行 × 12 列），最少 85 步，染料 `#1787c2`；图取自 `scratchpad/live-levels.json` 的第 80 关，原样照抄。
- 尺寸上限：行、列各至少 5；长边 ≤ 20；短边 ≤ 12。关卡数上限 200 不变。
- 每张新图：`shortfall === 0`；正方形 ≤ 12×12；有上下之分的图案（`oriented: true`）必须是正方形；长方形的存成竖着放（行 > 列）。
  `greedy / par ≥ 1.3`（"几步就完"的三关 ≥ 1.5 且 `floorCount / par ≥ 7`）；最少步数 31–40 关 10–35、41–50 关 12–45、51–59 关 15–60（"几步就完"除外）。
  图案类为了"不会困死"改的格子目标 ≤ 6 格。相邻两关类型不同、染料不同。
- 只用那八种染料（`DYES`）。
- 不加界面元素和文字；关卡名字只在源码和总览里。`src/view/*` 不动。
- 代码注释中文，照现有文件的口吻。导入带 `.ts` 后缀，只用可擦除的 TS 语法。
- 测试：单个文件 `npx vitest run tests/<name>.test.ts`；全量 `npm test`（几分钟，占满 CPU，跑的时候不改文件、不测帧率）；类型 `npx tsc --noEmit`。
- 设计用的试验脚本只放 scratchpad（`…/scratchpad/probe/`），不进仓库。

## Review Focus

设计没明说、但最容易出事的五种情况。每条的测试加在括号里的任务中：

1. **老玩家"玩到第几关"比 60 大**（比如 75）：打开网站进第 60 关，树上 60 关全是"通过"，不报错、不进不存在的关。（任务 6，`app.test.ts`）
2. **老玩家存着 31–80 关、第 22 关的旧成绩**（v1 和 v2 两种存档）：这些关没有星星、不显示旧的最好步数；其余关照旧。（任务 3，`progress.test.ts`）
3. **有上下之分的图案被放在长方形上**，手机上会被翻成躺着的：`designs.ts` 里标了 `oriented` 的必须是正方形。（任务 5，`levels.test.ts`）
4. **浏览器里缓存着旧的 80 关**（`coloring-maze.levels`，有 15×15 以上的图）而线上又拿不到：退回内置的 60 关，不卡住。（任务 1，`remote.test.ts`）
5. **配置页的尺寸输入框**输了 25、21、13：被夹到 20 / 12，不会造出超限的图。（任务 1，`config-model.test.ts`）

---

## 文件结构

| 文件 | 变化 |
| --- | --- |
| `src/game/levelset.ts` | `LIMITS` 改成 20/12；注释里的实测数字；`BUILTIN` 用 `def.dye ?? DYES[i % 8]` |
| `src/game/level.ts` | `LevelDef` 加 `readonly dye?: string` |
| `src/game/progress.ts` | `readV1` 用 `V1_SIGS` |
| `src/game/v1-sigs.ts`（新） | 原来 80 张内置图的指纹，八位十六进制，按顺序 |
| `src/config/checker.ts`、`worker/api.ts` | 只改注释里按 25×20 写的数字 |
| `tools/designs.ts`（新） | 31–60 关的定稿：字符画、名字、类型、染料、`oriented`；第 22 关的替换图 |
| `tools/build-levels.ts` | 删掉 15×15 / 长方形候选和曲线；1–30 关照旧挑、再换第 22 关；31–60 关读 `designs.ts`；写 `dye` |
| `src/game/levels.ts` | 重新生成：60 关 |
| `tests/levels.test.ts` | 60 关、钉住 1–30 关、上限、`oriented`、求解器核对 |
| `tests/levels-31.test.ts`、`levels-41.test.ts`、`levels-51.test.ts`、`levels-56.test.ts` | 整数规划"少一步不行"；删掉 `levels-56/61/66/71/76` 旧文件后按新范围重建 |
| 其余写死 80 关 / 25×20 / 23×17 的测试 | 跟着改 |
| `README.md` | 60 关、尺寸、新关的来历、上限、手机格子大小 |
| `docs/levels-2026-11-26.html`（新，不进仓库） | 60 关总览 |

---

### Task 1: 尺寸上限 20×12

**Files:**
- Modify: `src/game/levelset.ts`（`LIMITS`、它上面的注释、`sizeOk` 的注释）、`src/config/checker.ts`（`SOLVE_LIMIT_MS` 的注释）、`worker/api.ts`（开头的实测注释）
- Test: `tests/levelset.test.ts`、`tests/config-model.test.ts`、`tests/dims.test.ts`、`tests/repair.test.ts`、`tests/remote.test.ts`

**Interfaces:**
- Produces: `LIMITS = { maxLevels: 200, minSide: 5, maxLong: 20, maxShort: 12 }`；`sizeOk` 签名不变；尺寸不合规时的那句话变成「行、列都要在 5–20 之间，长边最多 20，短边最多 12」。

- [ ] **Step 1: 改测试**
  - `levelset.test.ts`：`expect(LIMITS).toEqual({ maxLevels: 200, minSide: 5, maxLong: 20, maxShort: 12 })`；"largest board either way up" 改成 20×12 和 12×20 的 `snake`，并加一条 21×12、20×13 被拒、错误信息匹配 `/5–20 之间，长边最多 20，短边最多 12/`；"内置的最后一关"那句改成断言 `BUILTIN.levels.at(-1)` 是 20×12（任务 5 之后才成立，先写上）。
  - `config-model.test.ts`：`expect([maxSide(5), maxSide(12), maxSide(13), maxSide(20)]).toEqual([20, 20, 12, 12])`，循环 `other` 从 5 到 20。
  - `dims.test.ts`、`repair.test.ts`：注释和用例里的 23×17 / 25×20 换成 20×12（repair 的 `blank 23×17` → `blank 20×12`）。
  - `remote.test.ts`：加一条——缓存里是一份含 15×15 图的旧关卡表、线上拿不到 → `source` 是 `'builtin'`。
- [ ] **Step 2: 跑这五个文件，确认新断言失败**（`npx vitest run tests/levelset.test.ts tests/config-model.test.ts tests/dims.test.ts tests/repair.test.ts tests/remote.test.ts`）
- [ ] **Step 3: 改 `LIMITS` 和注释**。注释里的实测数字换成 20×12 的：手机 390×844 上一格多少像素、20×12 最少步数算多久（任务 7 量完再回填准确数字）。
- [ ] **Step 4: 跑同一组测试**：除了"内置的最后一关是 20×12"那一条，全部通过。

### Task 2: 每关可以有自己的染料

**Files:**
- Modify: `src/game/level.ts`（`LevelDef`）、`src/game/levelset.ts`（`builtIn`）
- Test: `tests/levelset.test.ts`

**Interfaces:**
- Produces: `interface LevelDef { readonly rows: readonly string[]; readonly par: number; readonly solution: string; readonly dye?: string }`；`BUILTIN.levels[i].dye === (LEVELS[i].dye ?? DYES[i % 8])`。`transposeDef` 保留 `dye`。

- [ ] **Step 1: 改测试**："the built-in level set" 的期望改成 `dye: LEVELS[i].dye ?? DYES[i % 8]`；加 `transposeDef({ rows: ['S.'], par: 1, solution: 'R', dye: '#c0302b' }).dye === '#c0302b'`（放 `mip.test.ts` 里 transpose 那组）。
- [ ] **Step 2: 跑，确认失败**
- [ ] **Step 3: 实现**
- [ ] **Step 4: 跑 `tests/levelset.test.ts tests/mip.test.ts`，通过**

### Task 3: 老存档按原来的图认成绩

必须在任务 5 重新生成 `levels.ts` **之前**做：`V1_SIGS` 是从现在的 80 关算出来的。

**Files:**
- Create: `src/game/v1-sigs.ts`
- Modify: `src/game/progress.ts`（`readV1`）
- Test: `tests/progress.test.ts`

**Interfaces:**
- Produces: `export const V1_SIGS: readonly string[]`（80 个，`V1_SIGS[i] === sigOf(旧的第 i+1 关.rows)`）；`readV1` 把 `best[i]`（i < 80）记成 `{ id: 'b' + 两位序号, best, sig: V1_SIGS[i] }`。

- [ ] **Step 1: 生成 `v1-sigs.ts`**：用一段临时脚本读现在的 `LEVELS`，对每关算 `sigOf(rows)`，写成常量数组（文件头注释说明：第一版存档只认识这 80 张图，以后关卡怎么改这里都不动）。
- [ ] **Step 2: 改测试**
  - "moves an old save over"：`b01`/`b03` 的 `sig` 是 `V1_SIGS[0]` / `V1_SIGS[2]`。
  - "moves over all 80 bests"：`done` 有 80 条，`p.done.b80` 是 `{ best: 82, sig: V1_SIGS[79] }`；`reachedFrom(p, K)` 是 `K.length + 1`。
  - "skips what makes no sense"：多出 80 个的照旧不管（80 条以内的记下）。
  - 新：`V1_SIGS` 有 80 个、互不相同、都是 `/^[0-9a-f]{8}$/`；`V1_SIGS[0]` 等于现在第 1 关的指纹。
  - 新（任务 5 之后才成立，先写上）："an old save gives no stars on maps that have changed since"：v1 存档每关都有成绩 → 对现在的 60 关 `bestOf`：第 22 关和 31–60 关是 0，其余是存的数。
  - `K` 的长度断言改成 `BUILTIN.levels.length`。
- [ ] **Step 3: 跑，确认失败**
- [ ] **Step 4: 实现 `readV1`**
- [ ] **Step 5: 跑 `tests/progress.test.ts`**：除了"任务 5 之后才成立"的那条，全部通过。

### Task 4: 设计 31–59 关

创作任务。产出 `tools/designs.ts` 的定稿；过程脚本留在 scratchpad。

**Files:**
- Create: `tools/designs.ts`

**Interfaces:**
- Produces:
  ```ts
  export type Kind = 'char' | 'picture' | 'structure' | 'few';
  export interface Design { readonly name: string; readonly kind: Kind; readonly rows: readonly string[]; readonly dye: string; readonly oriented: boolean; readonly note: string }
  /** 第 31–60 关，按顺序；最后一个是用户画的那张 */
  export const DESIGNS: readonly Design[];
  /** 第 22 关：用户在配置页改过的那张 */
  export const LEVEL_22: { readonly rows: readonly string[]; readonly dye: string };
  ```
  `note` 是一句"拿三星要想到什么"（总览和 README 用），按定稿的图写。

- [ ] **Step 1: 试验工具**（scratchpad）：`evaluate(rows)` 给出 形状 / `shortfall` / 最少步数（整数规划）/ greedy 30 次平均 / 每步染几格；`variants(template)` 试所有起点和模板里标出的可选格（`o`：可墙可地），不合格的用 `closestRepair`（6 格以内）补，按"满足约束下 greedy/par 最大"挑；"几步就完"用 `carve` 少步长跑 + 同样的挑法。多线程跑。
- [ ] **Step 2: 按设计里的清单逐关出图**，每关记下：最少步数、greedy/par、每步染几格、为了"不会困死"改了几格。做不出来的点子换同类型的，记下原因。
- [ ] **Step 3: 出一张总览图**（headless Chrome 截 `docs/levels-2026-11-26.html`），自己逐张看：图案认得出、相邻两关不同类不同色、没有两张看着像。不满意的回到 Step 2。
- [ ] **Step 4: 写 `tools/designs.ts`**，第 60 关和 `LEVEL_22` 照抄用户的图。

### Task 5: 生成工具和 `levels.ts`

**Files:**
- Modify: `tools/build-levels.ts`、`src/game/levels.ts`（生成）
- Test: `tests/levels.test.ts`、`tests/levels-31/41/51/56.test.ts`（新）；删除 `tests/levels-51/56/61/66/71/76.test.ts`（旧）；`tests/helpers/prove.ts`

**Interfaces:**
- Consumes: `DESIGNS`、`LEVEL_22`（任务 4）；`LevelDef.dye`（任务 2）。
- Produces: `LEVELS` 60 关；31–60 关带 `dye`，第 22 关带 `dye: '#c0302b'`，其余不带。`npm run levels` 的子命令保留 `pool <5–10>` 和 `pick`。

- [ ] **Step 1: 改 `tests/levels.test.ts`**
  - 60 关；没有重复。
  - 1–30 关：正方形、≤ 10×10、尺寸和最少步数不减（第 22 关除外的老断言照旧）；指纹钉住 `JSON.stringify(LEVELS.slice(0, 30))`（新值在生成后填）。
  - 31–60 关：`sizeOk`；正方形 ≤ 12×12；长方形行 > 列；`DESIGNS[i].oriented` 的必须正方形；`LEVELS[30 + i].rows` 和 `DESIGNS[i].rows` 一样；第 60 关是用户那张。
  - 每关：走法照走正好染完、步数等于 `par`；`shortfall === 0`。
  - 12×12 以内的（1–30 关和 31–60 关里的正方形）：`analyze` 算出的 `par` 和标的一样、`safe`。
  - 相邻两关 `dye` 不同（31–60 关之间，以及第 30、31 关之间）。
- [ ] **Step 2: `prove.ts` 不动；新建四个文件**：`proveFewest(31, 40)`、`(41, 50)`、`(51, 55)`、`(56, 60)`；删掉六个旧文件。
- [ ] **Step 3: 改 `tools/build-levels.ts`**：删掉 `RECTS`、`RECT_WANTED`、`TOUR_*`、`collectRect`、`makeBig`、15×15 的 `TRIES` 项、`buildBigPool` 和线程分片、`PLAN` 里 31–80 关的槽、`confirm`；`SIZES` 只剩 5–10。`pick` 挑完 30 关后把第 22 关换成 `LEVEL_22`（重算 `par`/`solution`，`analyze` 'breadth'）。31–60 关：`shortestTour` 算最少步数和走法，确认两遍（12×12 以内再用 `analyze('guided')` 对上；所有的再翻过来、换种子 `20261126` 问 `atMost: par - 1` 必须是 null），`shortfall` 必须是 0；写 `levels.ts` 时带 `dye`。文件头注释照实写来历。
- [ ] **Step 4: 跑 `node tools/build-levels.ts pick`**，打印每关的尺寸、类型、最少步数、greedy/par；填上 1–30 关的新指纹。
- [ ] **Step 5: 跑 `tests/levels.test.ts` 和四个证明文件**，通过；回头跑任务 1、3 里"任务 5 之后才成立"的两条。

### Task 6: 其余测试跟上 60 关

**Files:**
- Test: `tests/app.test.ts`、`tests/tree.test.ts`、`tests/progress.test.ts`、`tests/config-model.test.ts`、`tests/api.test.ts`、`tests/mip.test.ts`、`tests/levelset.test.ts`、`tests/gen.test.ts`（只看要不要动）

- [ ] **Step 1: 改**：写死的 80 → `LEVELS.length` 或 60，`/80` → `/60`，`b80` → `b60`，`BUILTIN.levels[i % 80]` → `% LEVELS.length`；`config-model` 里"第 80 关用第 8 种染料"→ 第 60 关是 `#1787c2`（第 8 种）；`app.test.ts` 第 51 关那组（现在是 20×10 的箭，仍是长方形；第 50 关仍是正方形）只改注释和尺寸说明。
- [ ] **Step 2: 加 Review Focus 第 1 条**（`app.test.ts`）："a player who had reached level 75 lands on level 60 with every leaf passed"：`coloring-maze.level` 存 75 → `snapshot().level === 60`，`browser.knots()` 60 个、都是 `done`，地址 `/60`。
- [ ] **Step 3: `npm test` 全量**，全部通过；`npx tsc --noEmit`；`npm run build`。

### Task 7: 在浏览器里看、改 README、出总览

**Files:**
- Modify: `README.md`；需要时 `docs/shot-config.jpg`、`docs/shot-levels.jpg`
- Create: `docs/levels-2026-11-26.html`（不进仓库）

- [ ] **Step 1: 走一遍**（`vite` 开发服务器，puppeteer，干净的 `userDataDir`）：电脑 1920×911 和手机 390×844 各进第 31、35、44、51、55、60 关，照走法走完能通关；正方形不翻、长方形在手机上竖着；量 20×12 在手机上一格多少像素、边框多宽；树上 60 片叶子；配置页尺寸框最多 20 / 12；截图自己看。
- [ ] **Step 2: README**：开头的关卡介绍、"内置的 80 关是怎么来的"一节改写成 60 关（1–30 关的生成照旧，31–60 关是手工设计 + 求解器核对，列出 29 个点子）、上限 20×12 和实测格子大小、`npm run levels` 的说明、目录里 `designs.ts`。截图上看得到旧上限的重拍。
- [ ] **Step 3: 回填**任务 1 注释里的实测数字。
- [ ] **Step 4: 总览页**：60 关的图（按染料上色）、名字、类型、尺寸、最少步数、greedy/par、`note`。

### Task 8: 整体审查、交付

- [ ] **Step 1**：请一位新的审查者看整个改动（对照设计和本计划），处理它确认的问题，重跑受影响的测试。
- [ ] **Step 2**：向用户交付：做了什么、哪几个点子换了、总览页的路径、没验证的地方；上线三步（备份两个 KV 键、写新的 60 关、部署）列出来等用户的话。
