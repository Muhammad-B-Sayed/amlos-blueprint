// Where each tile sits on the stage. Plain function, so the layout rules are easy to test.
//
// Each tile gets a rectangle in fractions of the stage (0 to 1). The grid turns these into
// absolute positions with an even gap, so a tile keeps exactly the same size when its
// neighbours change.

export type TileRect = { x: number; y: number; w: number; h: number };

/** How much of the free tiles' area an enlarged tile takes, along the long side. */
export const ENLARGED_SHARE = 0.7;

/** A stage narrower than this (width over height) is laid out for a tall window: stacked, not side by side. */
export const TALL_BELOW_ASPECT = 0.95;

/**
 * The equal layout: one fills the stage, two side by side, three is one large plus two, four is 2 by 2.
 * On a tall stage two tiles stack, and three put the large one on top with the other two under it.
 */
export function equalLayout(count: number, aspect = 16 / 9): TileRect[] {
  const n = Math.max(0, Math.min(4, count));
  const tall = aspect < TALL_BELOW_ASPECT;
  if (n === 0) return [];
  if (n === 1) return [{ x: 0, y: 0, w: 1, h: 1 }];
  if (n === 2) return tall ? [{ x: 0, y: 0, w: 1, h: 0.5 }, { x: 0, y: 0.5, w: 1, h: 0.5 }] : [{ x: 0, y: 0, w: 0.5, h: 1 }, { x: 0.5, y: 0, w: 0.5, h: 1 }];
  if (n === 3) {
    const big = 1.6 / 2.6;
    if (tall) {
      return [
        { x: 0, y: 0, w: 1, h: big },
        { x: 0, y: big, w: 0.5, h: 1 - big },
        { x: 0.5, y: big, w: 0.5, h: 1 - big },
      ];
    }
    return [
      { x: 0, y: 0, w: big, h: 1 },
      { x: big, y: 0, w: 1 - big, h: 0.5 },
      { x: big, y: 0.5, w: 1 - big, h: 0.5 },
    ];
  }
  return [
    { x: 0, y: 0, w: 0.5, h: 0.5 },
    { x: 0.5, y: 0, w: 0.5, h: 0.5 },
    { x: 0, y: 0.5, w: 0.5, h: 0.5 },
    { x: 0.5, y: 0.5, w: 0.5, h: 0.5 },
  ];
}

const EPS = 1e-6;
const area = (r: TileRect) => r.w * r.h;

function union(rects: TileRect[]): TileRect {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  const x2 = Math.max(...rects.map((r) => r.x + r.w));
  const y2 = Math.max(...rects.map((r) => r.y + r.h));
  return { x, y, w: x2 - x, h: y2 - y };
}

const isRect = (rects: TileRect[]) => Math.abs(area(union(rects)) - rects.reduce((a, r) => a + area(r), 0)) < EPS;

/**
 * Splits `area` so the first tile takes ENLARGED_SHARE of it along its long side (in screen
 * pixels, using the stage's aspect), and the rest share the remaining strip equally.
 */
function bigPlusStrip(region: TileRect, others: number, aspect: number): TileRect[] {
  if (others === 0) return [region];
  const wide = region.w * aspect >= region.h;
  const out: TileRect[] = [];
  if (wide) {
    const bw = region.w * ENLARGED_SHARE;
    out.push({ x: region.x, y: region.y, w: bw, h: region.h });
    for (let i = 0; i < others; i++) out.push({ x: region.x + bw, y: region.y + (region.h * i) / others, w: region.w - bw, h: region.h / others });
  } else {
    const bh = region.h * ENLARGED_SHARE;
    out.push({ x: region.x, y: region.y, w: region.w, h: bh });
    for (let i = 0; i < others; i++) out.push({ x: region.x + (region.w * i) / others, y: region.y + bh, w: region.w / others, h: region.h - bh });
  }
  return out;
}

/** Splits a rectangle evenly into `n` pieces along its long side. */
function splitEven(region: TileRect, n: number, aspect: number): TileRect[] {
  const wide = region.w * aspect >= region.h;
  return Array.from({ length: n }, (_, i) =>
    wide
      ? { x: region.x + (region.w * i) / n, y: region.y, w: region.w / n, h: region.h }
      : { x: region.x, y: region.y + (region.h * i) / n, w: region.w, h: region.h / n },
  );
}

/**
 * Where each tile goes. `pinned[i]` says tile i is Pinned; `enlarged` is an index into the tile list.
 * Pinned tiles always keep their place and size from the equal layout. An enlarged tile takes the
 * larger part of the area the free tiles cover, and the other free tiles share what is left of it.
 * `aspect` is the stage's width over its height, so "the long side" means the long side on screen.
 */
export function gridLayout(pinned: boolean[], enlarged: number | null, aspect = 16 / 9): TileRect[] {
  const n = Math.min(4, pinned.length);
  const rects = equalLayout(n, aspect);
  if (enlarged === null || enlarged < 0 || enlarged >= n || pinned[enlarged]) return rects;

  const free = rects.map((_, i) => i).filter((i) => !pinned[i]);
  if (free.length < 2) return rects;
  const others = free.filter((i) => i !== enlarged);
  const out = rects.slice();

  const freeRects = free.map((i) => rects[i]);
  if (isRect(freeRects)) {
    const parts = bigPlusStrip(union(freeRects), others.length, aspect);
    out[enlarged] = parts[0];
    others.forEach((i, k) => (out[i] = parts[k + 1]));
    return out;
  }

  // The free tiles form an L (one Pinned tile in a 2 by 2). The enlarged tile takes the largest
  // pair of free cells that makes a rectangle, and the others share the cell that is left.
  let best: TileRect | null = null;
  let bestPair: number[] = [];
  for (let a = 0; a < free.length; a++) {
    for (let b = a + 1; b < free.length; b++) {
      const pair = [rects[free[a]], rects[free[b]]];
      if (!isRect(pair)) continue;
      const u = union(pair);
      if (!best || area(u) > area(best) + EPS) {
        best = u;
        bestPair = [free[a], free[b]];
      }
    }
  }
  if (!best) return rects;
  out[enlarged] = best;
  const restRects = free.filter((i) => !bestPair.includes(i)).map((i) => rects[i]);
  const rest = restRects.length ? union(restRects) : best;
  splitEven(rest, others.length, aspect).forEach((r, k) => (out[others[k]] = r));
  return out;
}

/** CSS for a rectangle, with an even `gapPx` between neighbours. */
export function rectStyle(r: TileRect, gapPx: number): { left: string; top: string; width: string; height: string } {
  // A tile at fraction x with width w sits at x * (100% + gap) and spans w * (100% + gap) - gap.
  const pos = (f: number) => (f < EPS ? '0px' : `calc(${round(f * 100)}% + ${round(f * gapPx)}px)`);
  const size = (f: number) => `calc(${round(f * 100)}% - ${round((1 - f) * gapPx)}px)`;
  return { left: pos(r.x), top: pos(r.y), width: size(r.w), height: size(r.h) };
}

const round = (v: number) => Math.round(v * 1000) / 1000;
