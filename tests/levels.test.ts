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
import { DESIGNS, LEVEL_22 } from '../tools/designs.ts';

const size = (i: number): [rows: number, cols: number] => [LEVELS[i].rows.length, LEVELS[i].rows[0].length];
const fingerprint = (value: unknown): string => {
  const text = JSON.stringify(value);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(16);
};

describe('the level set', () => {
  it('has 60 levels', () => {
    expect(LEVELS).toHaveLength(60);
  });

  it('has no level twice', () => {
    const seen = new Set(LEVELS.map((def) => def.rows.join('/')));
    expect(seen.size).toBe(LEVELS.length);
  });

  it('still has the first 30 levels as they were, except level 22, which is the map the user drew on the config page', () => {
    // 1–30 关只换了第 22 关（换成用户在配置页上改过的那张，染料也是用户选的）。重新生成关卡后这里要是不过，
    // 说明前 30 关被换掉了（比如候选或者挑选的办法被动过）。
    expect(LEVELS[21].rows).toEqual(LEVEL_22.rows);
    expect(LEVELS[21].dye).toBe(LEVEL_22.dye);
    expect(LEVELS[21].par).toBe(22);
    expect(fingerprint(LEVELS.slice(0, 30))).toBe('60b7c93d');
  });

  it('goes from 5×5 up to 10×10 in the first 30 levels, never smaller and, level 22 aside, never fewer steps', () => {
    expect(size(0)).toEqual([5, 5]);
    expect(LEVELS[0].par).toBeLessThanOrEqual(4);
    for (let i = 0; i < 30; i++) {
      const [rows, cols] = size(i);
      expect(rows, `第 ${i + 1} 关`).toBe(cols);
      expect(rows, `第 ${i + 1} 关`).toBeLessThanOrEqual(10);
      if (i === 0) continue;
      expect(rows, `第 ${i + 1} 关的大小`).toBeGreaterThanOrEqual(size(i - 1)[0]);
      // 第 22 关是用户的图，比第 21 关少两步；第 23 关和第 21 关比
      const before = i === 22 ? 20 : i - 1;
      if (i !== 21) expect(LEVELS[i].par, `第 ${i + 1} 关的最少步数`).toBeGreaterThanOrEqual(LEVELS[before].par);
    }
  });

  it('has levels 31 to 60 exactly as designed in tools/designs.ts, within the size limits', () => {
    expect(DESIGNS).toHaveLength(30);
    DESIGNS.forEach((design, i) => {
      const where = `第 ${31 + i} 关（${design.name}）`;
      const def = LEVELS[30 + i];
      expect(def.rows, where).toEqual(design.rows);
      expect(def.dye, where).toBe(design.dye);
      const [rows, cols] = size(30 + i);
      expect(sizeOk(rows, cols), where).toBe(true);
      if (rows === cols) expect(rows, where).toBeLessThanOrEqual(12);
      // 长方形的存的时候竖着放（行比列多）；游戏里按屏幕的横竖决定要不要翻过来
      else expect(rows, where).toBeGreaterThan(cols);
      // 有上下之分的图案只放在正方形上：长方形在竖屏上会被翻过来，房子、汉字就躺倒了
      if (design.oriented) expect(rows, where).toBe(cols);
    });
  });

  it('ends with the 20×12 map the user drew on the config page', () => {
    expect(size(59)).toEqual([20, 12]);
    expect(LEVELS[59].par).toBe(85);
    expect(LEVELS[59].dye).toBe('#1787c2');
    expect(DESIGNS[29].kind).toBe('user');
  });

  it('never puts two levels of the same kind, or of the same dye, next to each other from level 30 on', () => {
    for (let i = 1; i < DESIGNS.length; i++) expect(DESIGNS[i].kind, `第 ${31 + i} 关`).not.toBe(DESIGNS[i - 1].kind);
    for (let i = 30; i < LEVELS.length; i++) {
      // 关卡表里真正用的染料：自己带的，或者按顺序轮到的那一种（第 30 关就是轮到的叶绿）
      const dye = (j: number): string => BUILTIN.levels[j].dye;
      expect(dye(i), `第 ${i + 1} 关`).not.toBe(dye(i - 1));
    }
  });

  it('makes the step-by-step player waste steps on every new level: at least 1.3 times the fewest, and 1.5 times with 7 cells a step on the few-step ones', () => {
    // "走一步看一步"：每步挑新染格子最多的方向（tools/gen.ts 的 greedySteps），取 30 次平均。比最少步数多得越多，越要先想好路线
    DESIGNS.forEach((design, i) => {
      if (design.kind === 'user') return;
      const def = LEVELS[30 + i];
      const level = parseLevel(def.rows);
      const judge = seeded(12345);
      let total = 0;
      for (let k = 0; k < 30; k++) total += greedySteps(level, judge, 3000);
      const ratio = total / 30 / def.par;
      const where = `第 ${31 + i} 关（${design.name}）`;
      if (design.kind === 'few') {
        expect(ratio, where).toBeGreaterThanOrEqual(1.5);
        expect(level.floorCount / def.par, where).toBeGreaterThanOrEqual(7);
      } else {
        expect(ratio, where).toBeGreaterThanOrEqual(1.3);
      }
    });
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

// 12×12 以内的正方形（1–30 关，和 31–60 关里的正方形），最少步数再由求解器查一遍；
// 长方形的求解器搜不动，它们和正方形一起在 levels-31.test.ts 等几个文件里用整数规划确认"再少一步就走不通"。
const squares = LEVELS.map((def, i) => ({ def, number: i + 1 })).filter(({ def }) => def.rows.length === def.rows[0].length);
describe.each(squares)('level $number', ({ def }) => {
  it('can be finished, cannot trap the player, and its stated fewest steps is right', () => {
    const a = analyze(parseLevel(def.rows), 20_000_000);
    expect(a.solvable).toBe(true);
    expect(a.safe).toBe(true);
    expect(def.par).toBe(a.par);
  });
});
