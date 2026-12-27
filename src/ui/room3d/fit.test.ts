import { describe, expect, it } from 'vitest';
import { applyFit, fitScan } from './fit';
import type { UpAxis } from './fit';
import { coverage } from './coverage';

const room = { widthFt: 20, depthFt: 16, ceilingFt: 9 };
const RAD = Math.PI / 180;

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rect = { x0: number; y0: number; x1: number; y1: number };

/** Points on the floor, ceiling and walls of a union of plan rectangles, in Design feet. */
function roomPoints(rects: Rect[], ceilingFt: number, perSqFt: number, seed = 1, noiseFt = 0.05): number[] {
  const r = rng(seed);
  const inside = (x: number, y: number) => rects.some((q) => x > q.x0 + 1e-6 && x < q.x1 - 1e-6 && y > q.y0 + 1e-6 && y < q.y1 - 1e-6);
  const out: number[] = [];
  const n = () => (r() * 2 - 1) * noiseFt;
  for (const q of rects) {
    const area = (q.x1 - q.x0) * (q.y1 - q.y0);
    for (let i = 0; i < area * perSqFt; i++) {
      const x = q.x0 + r() * (q.x1 - q.x0);
      const y = q.y0 + r() * (q.y1 - q.y0);
      out.push(x, y, n(), x, y, ceilingFt + n());
    }
    // Walls: the rectangle's edges that do not run through another rectangle's inside.
    const edges: [number, number, number, number][] = [
      [q.x0, q.y0, q.x1, q.y0],
      [q.x0, q.y1, q.x1, q.y1],
      [q.x0, q.y0, q.x0, q.y1],
      [q.x1, q.y0, q.x1, q.y1],
    ];
    for (const [ax, ay, bx, by] of edges) {
      const len = Math.hypot(bx - ax, by - ay);
      for (let i = 0; i < len * ceilingFt * perSqFt; i++) {
        const t = r();
        const x = ax + t * (bx - ax);
        const y = ay + t * (by - ay);
        // Skip wall points that sit inside the union (an inner edge shared by two rectangles).
        const nx = by - ay ? 0.2 : 0;
        const ny = bx - ax ? 0.2 : 0;
        if (inside(x + nx, y + ny) && inside(x - nx, y - ny)) continue;
        out.push(x + n(), y + n(), r() * ceilingFt);
      }
    }
  }
  return out;
}

const box = (): Rect[] => [{ x0: 0, y0: 0, x1: room.widthFt, y1: room.depthFt }];

/** Design feet to a raw scan: scale by k, turn by yawDeg, shift, raise the floor, and order for the up axis. */
function toScan(designPts: number[], k: number, yawDeg: number, shift: [number, number], floorRaw: number, up: UpAxis): Float32Array {
  const c = Math.cos(yawDeg * RAD);
  const s = Math.sin(yawDeg * RAD);
  const out = new Float32Array(designPts.length);
  for (let i = 0; i < designPts.length; i += 3) {
    const x = designPts[i] * k;
    const y = designPts[i + 1] * k;
    const a = c * x - s * y + shift[0];
    const b = s * x + c * y + shift[1];
    const h = designPts[i + 2] * k + floorRaw;
    if (up === 'z') out.set([a, b, h], i);
    else out.set([a, h, b], i);
  }
  return out;
}

/** Largest distance between the fitted points and the originals, allowing the 180 degree turn. */
function maxError(design: number[], fitted: Float32Array): number {
  let direct = 0;
  let turned = 0;
  for (let i = 0; i < design.length; i += 3) {
    const dz = Math.abs(fitted[i + 2] - design[i + 2]);
    direct = Math.max(direct, Math.hypot(fitted[i] - design[i], fitted[i + 1] - design[i + 1]), dz);
    turned = Math.max(turned, Math.hypot(fitted[i] - (room.widthFt - design[i]), fitted[i + 1] - (room.depthFt - design[i + 1])), dz);
  }
  return Math.min(direct, turned);
}

const M_PER_FT = 0.3048;

describe('fitScan', () => {
  for (const [yaw, up] of [
    [37, 'y'],
    [117.5, 'z'],
    [0, 'y'],
    [90, 'z'],
    [-63.2, 'y'],
  ] as [number, UpAxis][]) {
    it(`recovers a box room turned ${yaw} degrees, scaled to metres and shifted (${up} up)`, () => {
      const design = roomPoints(box(), room.ceilingFt, 12);
      const scan = toScan(design, M_PER_FT, yaw, [3.2, -7.5], 1.4, up);
      const fit = fitScan(scan, up, room);
      expect(fit.poor).toBe(false);
      expect(fit.note).toBeNull();
      expect(fit.quality).toBeGreaterThan(0.9);
      expect(fit.fill).toBe(1);
      expect(fit.scale).toBeCloseTo(1 / M_PER_FT, 1);
      expect(fit.scaleAgreement).toBeGreaterThan(0.98);
      expect(fit.floorHeight).toBeCloseTo(1.4, 1);
      // The yaw undoes the scan's turn, up to the 180 degree ambiguity of a box.
      const undo = (((-yaw % 180) + 180) % 180);
      const d = Math.abs(fit.yawDeg - undo);
      expect(Math.min(d, 180 - d)).toBeLessThan(0.3);
      expect(fit.yawDeg).toBeGreaterThanOrEqual(0);
      expect(fit.yawDeg).toBeLessThan(180);
      expect(maxError(design, applyFit(scan, fit))).toBeLessThan(0.25);
      expect(fit.scanHeightFt).toBeGreaterThan(8.5);
      expect(fit.scanHeightFt).toBeLessThan(9.5);
    });
  }

  it('picks the 90 degree turn whose width and depth agree', () => {
    // A long room: 30 by 12. Turned 90 degrees, its long side runs along the scan's y.
    const long = { widthFt: 30, depthFt: 12, ceilingFt: 9 };
    const design = roomPoints([{ x0: 0, y0: 0, x1: 30, y1: 12 }], 9, 8);
    const fit = fitScan(toScan(design, 1, 90, [0, 0], 0, 'z'), 'z', long);
    expect(fit.scaleAgreement).toBeGreaterThan(0.98);
    expect(fit.scale).toBeCloseTo(1, 1);
    const d = Math.abs(fit.yawDeg - 90);
    expect(Math.min(d, 180 - d)).toBeLessThan(0.3);
  });

  it('is not moved by outliers or stray points past a window', () => {
    const design = roomPoints(box(), room.ceilingFt, 12);
    const clean = toScan(design, M_PER_FT, 23, [1, 2], 0.3, 'y');
    const r = rng(11);
    const extra: number[] = [];
    const nPts = clean.length / 3;
    // 1% scattered anywhere within 3 times the room, in metres.
    for (let i = 0; i < nPts * 0.01; i++) extra.push((r() - 0.5) * 36, (r() - 0.3) * 8, (r() - 0.5) * 36);
    // 1.5% outdoors past the rear wall: design y 17 to 40 ft, seen through a window.
    for (let i = 0; i < nPts * 0.015; i++) extra.push(...toScan([5 + r() * 8, 17 + r() * 23, r() * 6], M_PER_FT, 23, [1, 2], 0.3, 'y'));
    extra.push(NaN, 0, 0);
    const noisy = new Float32Array(clean.length + extra.length);
    noisy.set(clean);
    noisy.set(extra, clean.length);

    const a = fitScan(clean, 'y', room);
    const b = fitScan(noisy, 'y', room);
    expect(Math.abs(b.yawDeg - a.yawDeg)).toBeLessThan(0.3);
    expect(Math.abs(b.scale / a.scale - 1)).toBeLessThan(0.01);
    expect(Math.abs(b.offsetXFt - a.offsetXFt)).toBeLessThan(0.3);
    expect(Math.abs(b.offsetYFt - a.offsetYFt)).toBeLessThan(0.3);
    expect(Math.abs(b.floorHeight - a.floorHeight)).toBeLessThan(0.02);
    expect(b.poor).toBe(false);
    expect(maxError(design, applyFit(clean, b))).toBeLessThan(0.3);
  });

  it('finds the room by its walls when furniture, a lower patio and an open kitchen surround it', () => {
    const r = rng(5);
    const design = roomPoints(box(), room.ceilingFt, 10, 3);
    const extra: number[] = [];
    // Same density as the room's surfaces, 10 points per square foot.
    // A sofa (a block 7 x 3 x 2.6 ft) and a table top (5 x 3 ft at 2.5 ft).
    for (let i = 0; i < 1200; i++) extra.push(3 + r() * 7, 2 + r() * 3, r() * 2.6);
    for (let i = 0; i < 150; i++) extra.push(12 + r() * 5, 8 + r() * 3, 2.5);
    // A patio past a glass right wall: a 14 by 24 ft floor half a foot lower, some plants, no wall.
    for (let i = 0; i < 3400; i++) extra.push(20.5 + r() * 14, -4 + r() * 24, -0.5);
    for (let i = 0; i < 600; i++) extra.push(24 + r() * 8, r() * 16, -0.5 + r() * 5);
    // An open kitchen past the left wall's front half: its floor and its far wall, 12 ft away.
    for (let i = 0; i < 960; i++) extra.push(-12 + r() * 12, r() * 8, 0);
    for (let i = 0; i < 720; i++) extra.push(-12, r() * 8, r() * room.ceilingFt);
    const all = [...design, ...extra];
    const yaw = 33;
    const scan = toScan(all, M_PER_FT, yaw, [2, -1], 0.7, 'y');
    const fit = fitScan(scan, 'y', room);
    expect(fit.method).toBe('walls');
    const undo = (((-yaw % 180) + 180) % 180);
    const d = Math.abs(fit.yawDeg - undo);
    expect(Math.min(d, 180 - d)).toBeLessThan(0.5);
    expect(Math.abs(fit.scale * M_PER_FT - 1)).toBeLessThan(0.02);
    // The room's own floor, not the patio's.
    expect(Math.abs(fit.floorHeight - 0.7)).toBeLessThan(0.05);
    expect(maxError(design, applyFit(toScan(design, M_PER_FT, yaw, [2, -1], 0.7, 'y'), fit))).toBeLessThan(0.4);
  });

  it('reports an L-shaped room as a poor fit', () => {
    // The room's bounding box is 20 by 16, but the rear right quarter is missing.
    const L = [
      { x0: 0, y0: 0, x1: 20, y1: 8 },
      { x0: 0, y0: 8, x1: 10, y1: 16 },
    ];
    const design = roomPoints(L, 9, 12);
    const fit = fitScan(toScan(design, M_PER_FT, 30, [0, 0], 0, 'z'), 'z', room);
    expect(fit.fill).toBeLessThan(0.8);
    expect(fit.quality).toBeLessThan(0.6);
    expect(fit.poor).toBe(true);
    expect(fit.note).toBe('The scan is not a simple box. Line it up by hand.');
  });

  it('still fits a box with no ceiling and furniture hiding part of the floor', () => {
    const all = roomPoints(box(), room.ceilingFt, 12);
    const design: number[] = [];
    for (let i = 0; i < all.length; i += 3) {
      const [x, y, z] = [all[i], all[i + 1], all[i + 2]];
      if (z > room.ceilingFt - 0.3) continue; // no ceiling
      if (z < 0.3 && x > 4 && x < 10 && y > 4 && y < 9) continue; // a table and rug hide the floor here
      design.push(x, y, z);
    }
    const fit = fitScan(toScan(design, M_PER_FT, 71, [2, 2], 0, 'z'), 'z', room);
    expect(fit.poor).toBe(false);
    expect(maxError(design, applyFit(toScan(design, M_PER_FT, 71, [2, 2], 0, 'z'), fit))).toBeLessThan(0.3);
  });

  it('reports a scan whose shape does not match the room size', () => {
    const square = roomPoints([{ x0: 0, y0: 0, x1: 16, y1: 16 }], 9, 12);
    const fit = fitScan(toScan(square, 1, 10, [0, 0], 0, 'z'), 'z', { widthFt: 30, depthFt: 12, ceilingFt: 9 });
    expect(fit.scaleAgreement).toBeLessThan(0.5);
    expect(fit.poor).toBe(true);
    expect(fit.note).toMatch(/does not match the room's width and depth/);
  });

  it('gives up plainly on too few points', () => {
    const fit = fitScan(new Float32Array(30), 'y', room);
    expect(fit.poor).toBe(true);
    expect(fit.quality).toBe(0);
    expect(fit.note).toBe('Too few scan points to line up. Line it up by hand.');
    expect(fitScan(new Float32Array(0), 'z', room).poor).toBe(true);
  });

  it('feeds the coverage check: a fitted full scan passes', () => {
    const design = roomPoints(box(), room.ceilingFt, 12);
    const scan = toScan(design, M_PER_FT, 52, [-4, 9], 0.9, 'y');
    const fit = fitScan(scan, 'y', room);
    const res = coverage(applyFit(scan, fit), room);
    expect(res.verdict).toBe('pass');
  });

  it('fits 2 million points quickly', () => {
    const design = roomPoints(box(), room.ceilingFt, 12);
    const one = toScan(design, M_PER_FT, 14, [0, 0], 0, 'y');
    const big = new Float32Array(2_000_000 * 3);
    for (let i = 0; i < big.length; i += one.length) big.set(one.subarray(0, Math.min(one.length, big.length - i)), i);
    const t0 = performance.now();
    const fit = fitScan(big, 'y', room);
    const t1 = performance.now();
    const out = applyFit(big, fit);
    const t2 = performance.now();
    expect(fit.poor).toBe(false);
    expect(out.length).toBe(big.length);
    expect(t1 - t0).toBeLessThan(1500);
    expect(t2 - t1).toBeLessThan(1000);
  });
});

describe('applyFit', () => {
  it('maps the axes without negating any, for both up axes', () => {
    const fit = { upAxis: 'z' as UpAxis, yawDeg: 0, scale: 2, offsetXFt: 1, offsetYFt: 3, floorHeight: 0.5 };
    expect([...applyFit(new Float32Array([1, 2, 3]), fit)]).toEqual([3, 7, 5]);
    expect([...applyFit(new Float32Array([1, 3, 2]), { ...fit, upAxis: 'y' })]).toEqual([3, 7, 5]);
  });

  it('turns by yaw counter-clockwise in plan', () => {
    const fit = { upAxis: 'z' as UpAxis, yawDeg: 90, scale: 1, offsetXFt: 0, offsetYFt: 0, floorHeight: 0 };
    const [x, y] = applyFit(new Float32Array([1, 0, 0]), fit);
    expect(x).toBeCloseTo(0);
    expect(y).toBeCloseTo(1);
  });

  it('writes into a given buffer and refuses a short one', () => {
    const fit = { upAxis: 'z' as UpAxis, yawDeg: 0, scale: 1, offsetXFt: 0, offsetYFt: 0, floorHeight: 0 };
    const out = new Float32Array(6);
    expect(applyFit(new Float32Array([1, 2, 3, 4, 5, 6]), fit, out)).toBe(out);
    expect(() => applyFit(new Float32Array(6), fit, new Float32Array(3))).toThrow();
  });
});
