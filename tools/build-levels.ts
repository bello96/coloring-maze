// 生成 60 关并写进 src/game/levels.ts。
//
//   node tools/build-levels.ts             先给 5×5–10×10 每个尺寸造一大批候选，再按难度曲线挑出 1–30 关，接上 31–60 关
//   node tools/build-levels.ts pool 9      只造 9×9 的候选（几个尺寸可以同时各开一个窗口跑）
//   node tools/build-levels.ts pick        只重新挑选（用已经造好的候选）
//
// 1–30 关是生成器造出来、按难度曲线挑的，种子固定，重跑得到同样的 30 关；挑完之后第 22 关换成用户在配置页上改过的那张。
// 31–60 关不是生成的：2026-11-26 起是手工设计、定稿在 tools/designs.ts 里的 30 张图（最后一张是用户在配置页画的），
// 这里只给它们算最少步数和一种走法，并用两种办法各确认一遍。
// 候选存在 node_modules/.cache/coloring-maze/ 里。
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseLevel, transposeDef, type LevelDef } from '../src/game/level.ts';
import { analyze, shortfall, SolverLimitError } from '../src/game/solver.ts';
import { seeded } from '../tests/helpers/random.ts';
import { DESIGNS, LEVEL_22 } from './designs.ts';
import { blocks, carve, greedySteps, shapeOk, type Rand } from './gen.ts';
import { shortestTour } from './mip.ts';

type Style = 'carve' | 'blocks' | 'sym';

interface Candidate {
  rows: string[];
  style: Style;
  par: number;
  solution: string;
  /** "走一步看一步"的玩法平均比最少步数多走几步：越大越需要事先规划 */
  gap: number;
  /** 地面占整个棋盘的比例 */
  open: number;
  stops: number;
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, 'node_modules', '.cache', 'coloring-maze');

/** 每个尺寸试多少次。大尺寸的好候选很稀少，要多试。 */
const TRIES: Record<number, number> = { 5: 30_000, 6: 40_000, 7: 50_000, 8: 50_000, 9: 60_000, 10: 60_000 };
/** 求解一个候选最多搜多少局面，超过就放弃这个候选。 */
const SEARCH_LIMIT = 6_000_000;
/** 31–60 关确认最少步数时，整数规划换用的随机种子（和算最少步数时的不一样） */
const CONFIRM_SEED = 20261126;

const hashRows = (rows: string[]): number => {
  let h = 2166136261;
  for (const ch of rows.join('/')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
};

function makeOne(rand: Rand, n: number): { rows: string[]; style: Style } | null {
  const kind = rand();
  if (kind < 0.4) {
    const moves = 3 + Math.floor(rand() * (n * 3 - 2));
    const made = carve(rand, n, n, moves, Math.floor(rand() * 4));
    return made ? { rows: made.rows, style: 'carve' } : null;
  }
  const symmetric = kind >= 0.6;
  const pieces = Math.round(n * (0.35 + rand() * (symmetric ? 0.55 : 1.0)));
  const rows = blocks(rand, n, n, pieces, symmetric);
  return rows ? { rows, style: symmetric ? 'sym' : 'blocks' } : null;
}

/** 试 tries 次，把合格的候选收集起来。用的是"一层层全搜"：1–30 关当初是用它筛出来的，换了搜法筛出来的就不是原来那一批了 */
function collect(n: number, seed: number, tries: number, label: string): { list: Candidate[]; limited: number } {
  const rand = seeded(seed);
  const seen = new Set<string>();
  const out: Candidate[] = [];
  const t0 = performance.now();
  let limited = 0;
  for (let i = 0; i < tries; i++) {
    const made = makeOne(rand, n);
    if (!made) continue;
    const id = made.rows.join('/');
    if (seen.has(id)) continue;
    seen.add(id);
    const level = shapeOk(made.rows);
    if (!level) continue;
    const open = level.floorCount / (n * n);
    if (open > 0.9) continue;
    try {
      const a = analyze(level, SEARCH_LIMIT, 'breadth');
      if (!a.solvable || !a.safe || a.par < 3) continue;
      const judge = seeded(hashRows(made.rows));
      let total = 0;
      const runs = 30;
      for (let k = 0; k < runs; k++) total += greedySteps(level, judge);
      out.push({
        rows: made.rows,
        style: made.style,
        par: a.par,
        solution: a.solution,
        gap: Math.round((total / runs - a.par) * 100) / 100,
        open: Math.round(open * 1000) / 1000,
        stops: a.stops,
      });
    } catch (err) {
      if (!(err instanceof SolverLimitError)) throw err;
      limited++;
    }
    if (i % 5000 === 4999) {
      console.log(`  ${label}: ${i + 1}/${tries} 次，候选 ${out.length} 个，${((performance.now() - t0) / 1000).toFixed(0)} 秒`);
    }
  }
  return { list: out, limited };
}

function buildPool(n: number): Candidate[] {
  const t0 = performance.now();
  const { list, limited } = collect(n, n * 7919 + 20261116, TRIES[n], `${n}×${n}`);
  console.log(`${n}×${n}: 候选 ${list.length} 个（另有 ${limited} 个太复杂放弃），用时 ${((performance.now() - t0) / 1000).toFixed(0)} 秒`);
  return list;
}

const poolFile = (n: number): string => path.join(CACHE, `pool-${n}-${TRIES[n]}-${SEARCH_LIMIT}.json`);

function loadPool(n: number, build: boolean): Candidate[] {
  const file = poolFile(n);
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) as Candidate[];
  if (!build) throw new Error(`还没有 ${n}×${n} 的候选，先运行 node tools/build-levels.ts pool ${n}`);
  const pool = buildPool(n);
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(file, JSON.stringify(pool));
  return pool;
}

/**
 * 1–30 关的难度曲线：每关的尺寸、最少步数（允许的范围）、希望的 gap，以及最少要有多开阔。
 * 最少步数从头到尾不减，尺寸也不减。
 */
interface Slot {
  n: number;
  par: [number, number];
  gap: number;
  minOpen?: number;
}
const PLAN: Slot[] = [
  { n: 5, par: [3, 3], gap: 0, minOpen: 0.4 },
  { n: 5, par: [4, 5], gap: 0, minOpen: 0.5 },
  { n: 5, par: [6, 6], gap: 0.5 },
  { n: 6, par: [7, 7], gap: 0.5 },
  { n: 6, par: [8, 8], gap: 1 },
  { n: 6, par: [9, 9], gap: 1.5 },
  { n: 6, par: [10, 10], gap: 2 },
  { n: 6, par: [11, 11], gap: 3 },
  { n: 7, par: [12, 12], gap: 2 },
  { n: 7, par: [13, 13], gap: 2.5 },
  { n: 7, par: [14, 14], gap: 3 },
  { n: 7, par: [15, 15], gap: 4 },
  { n: 7, par: [16, 16], gap: 5 },
  { n: 7, par: [17, 17], gap: 6 },
  { n: 8, par: [18, 18], gap: 4 },
  { n: 8, par: [19, 19], gap: 5 },
  { n: 8, par: [20, 20], gap: 6 },
  { n: 8, par: [21, 21], gap: 7 },
  { n: 8, par: [22, 22], gap: 8 },
  { n: 8, par: [23, 23], gap: 9 },
  { n: 9, par: [24, 24], gap: 7 },
  { n: 9, par: [25, 25], gap: 8 },
  { n: 9, par: [26, 26], gap: 9 },
  { n: 9, par: [27, 27], gap: 10 },
  { n: 9, par: [28, 28], gap: 12 },
  { n: 10, par: [29, 29], gap: 9 },
  { n: 10, par: [30, 30], gap: 10 },
  { n: 10, par: [31, 31], gap: 12 },
  { n: 10, par: [32, 33], gap: 14 },
  { n: 10, par: [34, 40], gap: 16 },
];

/** 两个同尺寸的迷宫有多少格不一样（占比） */
function difference(a: string[], b: string[]): number {
  let diff = 0;
  let total = 0;
  for (let r = 0; r < a.length; r++) {
    for (let c = 0; c < a[r].length; c++) {
      total++;
      if ((a[r][c] === '#') !== (b[r][c] === '#')) diff++;
    }
  }
  return diff / total;
}

function pick(pools: Map<number, Candidate[]>): Candidate[] {
  const chosen: Candidate[] = [];
  PLAN.forEach((slot, i) => {
    const minOpen = slot.minOpen ?? 0.55;
    const prev = chosen[chosen.length - 1];
    let best: Candidate | null = null;
    let bestScore = -Infinity;
    for (const c of pools.get(slot.n)!) {
      if (c.par < slot.par[0] || c.par > slot.par[1]) continue;
      if (c.open < minOpen) continue;
      if (chosen.some((d) => d.rows.length === slot.n && difference(d.rows, c.rows) < 0.2)) continue;
      let score = -Math.abs(c.gap - slot.gap) * 2;
      score -= Math.abs(c.open - 0.7) * 8;
      score -= (c.par - slot.par[0]) * 0.5;
      // 相邻两关换一种样子
      if (prev && prev.style === c.style) score -= 1.5;
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    if (!best) throw new Error(`第 ${i + 1} 关（${slot.n}×${slot.n}，最少 ${slot.par.join('–')} 步）没有合适的候选`);
    chosen.push(best);
  });
  return chosen;
}

/** 第 22 关换成用户的那张：最少步数和走法照样由求解器算（9×9，一层层全搜） */
function level22(): LevelDef {
  const level = parseLevel(LEVEL_22.rows);
  const a = analyze(level, SEARCH_LIMIT, 'breadth');
  if (!a.solvable || !a.safe) throw new Error('第 22 关（用户的图）通不了关，或者会困死');
  return { rows: [...LEVEL_22.rows], par: a.par, solution: a.solution, dye: LEVEL_22.dye };
}

/**
 * 31–60 关：最少步数和走法用整数规划算，再用另一种办法确认——
 * 正方形的交给求解器（搜索，和整数规划是两条完全不同的路）再算一遍，最少步数必须一样；
 * 所有的都沿对角线翻过来（行列对调，玩法不变，交给整数规划的是另一道题）、换一个随机种子，问"比这再少一步行不行"，必须是不行。
 * 还要确认怎么走都不会困死。
 */
function designed(): LevelDef[] {
  const t0 = performance.now();
  const out = DESIGNS.map((design, i): LevelDef => {
    const where = `第 ${31 + i} 关（${design.name}）`;
    const level = parseLevel(design.rows);
    if (shortfall(level) !== 0) throw new Error(`${where}：不能保证不会困死`);
    const tour = shortestTour(level);
    if (!tour) throw new Error(`${where}：通不了关`);
    if (level.rows === level.cols) {
      const a = analyze(level, 40_000_000, 'guided');
      if (a.par !== tour.par) throw new Error(`${where}：求解器算出最少 ${a.par} 步，整数规划算出 ${tour.par} 步，对不上`);
    }
    const def: LevelDef = { rows: [...design.rows], par: tour.par, solution: tour.solution, dye: design.dye };
    const flipped = transposeDef(def);
    if (shortestTour(parseLevel(flipped.rows), { seed: CONFIRM_SEED, atMost: def.par - 1 })) {
      throw new Error(`${where}：翻过来重算，找到了比 ${def.par} 步更少的走法`);
    }
    return def;
  });
  console.log(`31–60 关都算好、确认过了（${((performance.now() - t0) / 1000).toFixed(0)} 秒）`);
  return out;
}

function write(levels: readonly LevelDef[]): void {
  const lines: string[] = [
    '// 这个文件由 tools/build-levels.ts 生成（npm run levels），不要手改。',
    '// 每一关都确认过：能通关、不会困死，par 是真正的最少步数，solution 是其中一种走法。',
    '// 1–30 关是生成器造的（第 22 关是用户在配置页改过的那张），31–60 关是手工设计的（见 tools/designs.ts）。',
    "import type { LevelDef } from './level.ts';",
    '',
    'export const LEVELS: readonly LevelDef[] = [',
  ];
  levels.forEach((def, i) => {
    lines.push(`  // 第 ${i + 1} 关`);
    lines.push('  {');
    lines.push('    rows: [');
    for (const row of def.rows) lines.push(`      '${row}',`);
    lines.push('    ],');
    lines.push(`    par: ${def.par},`);
    lines.push(`    solution: '${def.solution}',`);
    if (def.dye) lines.push(`    dye: '${def.dye}',`);
    lines.push('  },');
  });
  lines.push('];', '');
  writeFileSync(path.join(ROOT, 'src', 'game', 'levels.ts'), lines.join('\n'));
}

const SIZES: readonly number[] = [5, 6, 7, 8, 9, 10];

function main(): void {
  const [command, arg] = process.argv.slice(2);
  if (command === 'pool') {
    for (const n of arg ? [Number(arg)] : SIZES) loadPool(n, true);
    return;
  }
  const pools = new Map<number, Candidate[]>();
  for (const n of SIZES) pools.set(n, loadPool(n, command !== 'pick'));
  const first: LevelDef[] = pick(pools).map((c) => ({ rows: c.rows, par: c.par, solution: c.solution }));
  first[21] = level22();
  const levels = [...first, ...designed()];
  write(levels);
  levels.forEach((def, i) => {
    const level = parseLevel(def.rows);
    const judge = seeded(12345);
    let total = 0;
    for (let k = 0; k < 30; k++) total += greedySteps(level, judge, 3000);
    const design = i >= 30 ? DESIGNS[i - 30] : null;
    console.log(
      `第 ${String(i + 1).padStart(2)} 关 ${level.rows}×${level.cols} ${(design?.name ?? '').padEnd(6, '　')} 最少 ${String(def.par).padStart(3)} 步  走一步看一步 ×${(total / 30 / def.par).toFixed(2)}  每步 ${(level.floorCount / def.par).toFixed(1)} 格`,
    );
  });
}

main();
