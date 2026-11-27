import { describe, expect, it } from 'vitest';
import { starsFor } from '../src/game/stars.ts';
import { swipeDir } from '../src/ui/swipe.ts';

describe('starsFor', () => {
  it.each([
    // [走了几步, 最少步数, 星数]
    // 用户举的两个例子：最少 10 步的关 10–12 步满星，最少 100 步的关 100–120 步满星
    [10, 10, 5],
    [12, 10, 5],
    [13, 10, 4],
    [15, 10, 4],
    [16, 10, 3],
    [20, 10, 3],
    [21, 10, 2],
    [30, 10, 2],
    [31, 10, 1],
    [100, 100, 5],
    [120, 100, 5],
    [121, 100, 4],
    [150, 100, 4],
    [151, 100, 3],
    [200, 100, 3],
    [201, 100, 2],
    [300, 100, 2],
    [301, 100, 1],
    // 最少 85 步：102 步还是满星
    [102, 85, 5],
    [103, 85, 4],
    // 第 1 关只要 3 步：多走一步就不是满星了，但每一档都拿得到
    [3, 3, 5],
    [4, 3, 4],
    [5, 3, 3],
    [6, 3, 3],
    [7, 3, 2],
    [9, 3, 2],
    [10, 3, 1],
  ])('%i steps on a %i-step level earns %i', (steps, par, stars) => {
    expect(starsFor(steps, par)).toBe(stars);
  });

  it('never leaves a rating out on a level of two steps or more', () => {
    for (let par = 2; par <= 200; par++) {
      const seen = new Set<number>();
      for (let steps = par; steps <= par * 4; steps++) seen.add(starsFor(steps, par));
      expect([...seen].sort(), `最少 ${par} 步`).toEqual([1, 2, 3, 4, 5]);
    }
  });

  it('never gives more stars for more steps', () => {
    for (let par = 1; par <= 200; par++) {
      for (let steps = par; steps < par * 4; steps++) expect(starsFor(steps + 1, par)).toBeLessThanOrEqual(starsFor(steps, par));
    }
  });
});

describe('swipeDir', () => {
  it('ignores a finger that has barely moved', () => {
    expect(swipeDir(10, 4, 24)).toBeNull();
    expect(swipeDir(-17, -16, 24)).toBeNull();
  });

  it('follows the direction the finger moved most', () => {
    expect(swipeDir(40, 5, 24)).toBe('R');
    expect(swipeDir(-40, 12, 24)).toBe('L');
    expect(swipeDir(6, -30, 24)).toBe('U');
    expect(swipeDir(-9, 31, 24)).toBe('D');
  });

  it('waits when the finger is moving almost exactly diagonally', () => {
    // 斜着滑分不清是横是竖，宁可等手指再多滑一点
    expect(swipeDir(30, 29, 24)).toBeNull();
    expect(swipeDir(-30, 28, 24)).toBeNull();
  });

  it('decides once one direction is clearly ahead', () => {
    expect(swipeDir(40, 28, 24)).toBe('R');
    expect(swipeDir(27, -40, 24)).toBe('U');
  });
});
