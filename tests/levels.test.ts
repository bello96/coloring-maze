import { describe, expect, it } from 'vitest';
import { parseLevel, type Dir } from '../src/game/level.ts';
import { BUILTIN, sizeOk } from '../src/game/levelset.ts';
import { LEVELS } from '../src/game/levels.ts';
import { isDone, newGame, roll, steps } from '../src/game/rules.ts';
import { floorConnected, hasPinch } from '../src/game/shape.ts';
import { analyze, shortfall } from '../src/game/solver.ts';
import { traceFloor } from '../src/view/outline.ts';
import { seeded } from './helpers/random.ts';
import { greedySteps } from '../tools/gen.ts';
import { DESIGNS, FIRST_DESIGNED } from '../tools/designs.ts';

const size = (i: number): [rows: number, cols: number] => [LEVELS[i].rows.length, LEVELS[i].rows[0].length];
/** 第 number 关（从 1 数起）的设计稿 */
const designOf = (number: number): (typeof DESIGNS)[number] => DESIGNS[number - FIRST_DESIGNED];
/**
 * "走一步看一步"（每步挑新染格子最多的方向，见 tools/gen.ts 的 greedySteps）取 30 次平均要走几步。
 * 比最少步数多得越多，越要先想好路线。
 */
const greedyOf = (rows: readonly string[]): number => {
  const level = parseLevel(rows);
  const judge = seeded(12345);
  let total = 0;
  for (let k = 0; k < 30; k++) total += greedySteps(level, judge, 3000);
  return total / 30;
};
const fingerprint = (value: unknown): string => {
  const text = JSON.stringify(value);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(16);
};

describe('the level set', () => {
  it('has 70 levels', () => {
    expect(LEVELS).toHaveLength(70);
  });

  it('has no level twice', () => {
    const seen = new Set(LEVELS.map((def) => def.rows.join('/')));
    expect(seen.size).toBe(LEVELS.length);
  });

  it('still has the first 19 levels as they were', () => {
    // 1–19 关是生成器造的，2026-11-16 以来一格没变（玩家存着的成绩是按图记的）。重新生成关卡后这里要是不过，
    // 说明前 19 关被换掉了（比如候选或者挑选的办法被动过）。
    expect(FIRST_DESIGNED).toBe(20);
    expect(fingerprint(LEVELS.slice(0, 19))).toBe('860fd8e9');
  });

  it('goes from 5×5 up to 8×8 in the first 19 levels, never smaller and never fewer steps', () => {
    expect(size(0)).toEqual([5, 5]);
    expect(LEVELS[0].par).toBeLessThanOrEqual(4);
    for (let i = 0; i < 19; i++) {
      const [rows, cols] = size(i);
      expect(rows, `第 ${i + 1} 关`).toBe(cols);
      expect(rows, `第 ${i + 1} 关`).toBeLessThanOrEqual(8);
      if (i === 0) continue;
      expect(rows, `第 ${i + 1} 关的大小`).toBeGreaterThanOrEqual(size(i - 1)[0]);
      expect(LEVELS[i].par, `第 ${i + 1} 关的最少步数`).toBeGreaterThanOrEqual(LEVELS[i - 1].par);
    }
  });

  it('has levels 20 to 70 exactly as designed in tools/designs.ts, within the size limits', () => {
    expect(DESIGNS).toHaveLength(51);
    DESIGNS.forEach((design, i) => {
      const number = FIRST_DESIGNED + i;
      const where = `第 ${number} 关（${design.name}）`;
      const def = LEVELS[number - 1];
      expect(def.rows, where).toEqual(design.rows);
      expect(def.dye, where).toBe(design.dye);
      const [rows, cols] = size(number - 1);
      expect(sizeOk(rows, cols), where).toBe(true);
      if (rows === cols) expect(rows, where).toBeLessThanOrEqual(12);
      // 长方形的存的时候竖着放（行比列多）；游戏里按屏幕的横竖决定要不要翻过来
      else expect(rows, where).toBeGreaterThan(cols);
      // 有上下之分的图案只放在正方形上：长方形在竖屏上会被翻过来，房子、汉字就躺倒了
      if (design.oriented) expect(rows, where).toBe(cols);
    });
  });

  it('has the 20×12 map the user drew on the config page as level 60', () => {
    expect(size(59)).toEqual([20, 12]);
    expect(LEVELS[59].par).toBe(85);
    expect(LEVELS[59].dye).toBe('#1787c2');
    expect(designOf(60).kind).toBe('user');
  });

  it('never uses an idea twice, never puts two levels of the same kind next to each other up to level 60, and never two of the same dye next to each other from level 19 on', () => {
    expect(new Set(DESIGNS.map((design) => design.name)).size).toBe(DESIGNS.length);
    // 61–70 关是按难度排的，多半是大图上的图案（动物、器物），图案挨着图案没关系
    for (let n = FIRST_DESIGNED + 1; n <= 60; n++) expect(designOf(n).kind, `第 ${n} 关`).not.toBe(designOf(n - 1).kind);
    for (let i = FIRST_DESIGNED - 1; i < LEVELS.length; i++) {
      // 关卡表里真正用的染料：自己带的，或者按顺序轮到的那一种（第 19 关就是轮到的松绿）
      const dye = (j: number): string => BUILTIN.levels[j].dye;
      expect(dye(i), `第 ${i + 1} 关`).not.toBe(dye(i - 1));
    }
  });

  it('makes the step-by-step player waste steps on every designed level: at least 1.3 times the fewest, and 1.5 times with 7 cells a step on the few-step ones', () => {
    DESIGNS.forEach((design, i) => {
      if (design.kind === 'user') return;
      const def = LEVELS[FIRST_DESIGNED - 1 + i];
      const level = parseLevel(def.rows);
      const ratio = greedyOf(def.rows) / def.par;
      const where = `第 ${FIRST_DESIGNED + i} 关（${design.name}）`;
      if (design.kind === 'few') {
        expect(ratio, where).toBeGreaterThanOrEqual(1.5);
        expect(level.floorCount / def.par, where).toBeGreaterThanOrEqual(7);
      } else {
        expect(ratio, where).toBeGreaterThanOrEqual(1.3);
      }
    });
  });
});

describe('the difficulty', () => {
  // 难度：每步都往能新染最多格子的方向滚、"走一步看一步"的人，平均比满星线（最少步数的 1.2 倍，见 src/game/stars.ts）多走几步。
  // 越大越要先想好路线才拿得到满星。用户 2026-11-27 要求：新做的关"难度越来越大"
  const over = LEVELS.map((def) => greedyOf(def.rows) - def.par * 1.2);

  it('rises level by level from 19 to 30, and again from 61 to 70', () => {
    for (let n = 20; n <= 30; n++) expect(over[n - 1], `第 ${n} 关`).toBeGreaterThan(over[n - 2]);
    for (let n = 62; n <= 70; n++) expect(over[n - 1], `第 ${n} 关`).toBeGreaterThan(over[n - 2]);
  });

  it('makes every level from 61 on harder than any of levels 20 to 30, and level 70 the hardest of all', () => {
    const early = Math.max(...over.slice(19, 30));
    for (let n = 61; n <= 70; n++) expect(over[n - 1], `第 ${n} 关`).toBeGreaterThan(early);
    expect(over[69]).toBe(Math.max(...over));
  });
});

describe.each(LEVELS.map((def, i) => ({ def, number: i + 1 })))('level $number', ({ def }) => {
  const level = parseLevel(def.rows);

  it('is a board the tray can be built for', () => {
    expect(sizeOk(level.rows, level.cols)).toBe(true);
    // 长方形的关卡存的时候竖着放（行比列多）；游戏里按屏幕的横竖决定要不要翻过来
    expect(level.rows).toBeGreaterThanOrEqual(level.cols);
    expect(hasPinch(level.floor, level.rows, level.cols)).toBe(false);
    expect(floorConnected(level.floor, level.rows, level.cols)).toBe(true);
    expect(traceFloor(level).outer.length).toBeGreaterThanOrEqual(4);
  });

  it('comes with a route that really finishes it in that many steps', () => {
    const game = newGame(level);
    for (const ch of def.solution) expect(roll(game, ch as Dir)).not.toBeNull();
    expect(isDone(game)).toBe(true);
    expect(steps(game)).toBe(def.par);
  });

  it('cannot trap the player, wherever the player goes', () => {
    expect(shortfall(level)).toBe(0);
  });
});

// 12×12 以内的正方形（1–19 关，和 20–70 关里的正方形），最少步数再由求解器查一遍；
// 长方形的求解器搜不动，它们和正方形一起在 levels-20.test.ts 等几个文件里用整数规划确认"再少一步就走不通"。
const squares = LEVELS.map((def, i) => ({ def, number: i + 1 })).filter(({ def }) => def.rows.length === def.rows[0].length);
describe.each(squares)('level $number', ({ def }) => {
  it('can be finished, cannot trap the player, and its stated fewest steps is right', () => {
    const a = analyze(parseLevel(def.rows), 20_000_000);
    expect(a.solvable).toBe(true);
    expect(a.safe).toBe(true);
    expect(def.par).toBe(a.par);
  });
});
