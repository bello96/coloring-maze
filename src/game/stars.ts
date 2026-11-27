/** 一关最多几颗星 */
export const MAX_STARS = 5;

export type Stars = 1 | 2 | 3 | 4 | 5;

/**
 * 通关给几颗星（满分 5 颗）。看的是用的步数是最少步数的几倍，所以最少步数越多，能多走的步数也按比例跟着多：
 * - 5 星：不超过最少步数的 1.2 倍（最少 10 步的关 12 步以内，最少 100 步的关 120 步以内）；
 * - 4 星：不超过 1.5 倍；
 * - 3 星：不超过 2 倍；
 * - 2 星：不超过 3 倍；
 * - 1 星：只要通关就有。
 * 最少步数是 2 步以上的关，每一档都至少比上一档多出一步，不会有拿不到的档。
 */
export function starsFor(steps: number, par: number): Stars {
  // 用整数去比，免得 1.2 这样的小数在正好卡边的时候差一点点
  if (steps * 5 <= par * 6) return 5;
  if (steps * 2 <= par * 3) return 4;
  if (steps <= par * 2) return 3;
  if (steps <= par * 3) return 2;
  return 1;
}
