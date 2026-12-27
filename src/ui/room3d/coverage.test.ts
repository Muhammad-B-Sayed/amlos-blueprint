import { describe, expect, it } from 'vitest';
import { cellCorners, coverage } from './coverage';
import type { SurfaceId } from './coverage';

const room = { widthFt: 20, depthFt: 16, ceilingFt: 9 };

/** A small seeded random generator, so the tests repeat exactly. */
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

type Gen = {
  perSqFt: number;
  noiseFt?: number;
  skip?: SurfaceId[];
  /** Drop a point when this returns true. */
  drop?: (s: SurfaceId, x: number, y: number, z: number) => boolean;
  seed?: number;
};

/** Points scattered over the room's six surfaces, in Design feet. */
function boxPoints({ perSqFt, noiseFt = 0.05, skip = [], drop, seed = 1 }: Gen): Float32Array {
  const r = rng(seed);
  const W = room.widthFt;
  const D = room.depthFt;
  const C = room.ceilingFt;
  const out: number[] = [];
  const surf: [SurfaceId, number, (u: number, v: number, n: number) => [number, number, number]][] = [
    ['floor', W * D, (u, v, n) => [u * W, v * D, n]],
    ['ceiling', W * D, (u, v, n) => [u * W, v * D, C + n]],
    ['front', W * C, (u, v, n) => [u * W, n, v * C]],
    ['rear', W * C, (u, v, n) => [u * W, D + n, v * C]],
    ['left', D * C, (u, v, n) => [n, u * D, v * C]],
    ['right', D * C, (u, v, n) => [W + n, u * D, v * C]],
  ];
  for (const [s, area, at] of surf) {
    if (skip.includes(s)) continue;
    const count = Math.round(area * perSqFt);
    for (let i = 0; i < count; i++) {
      const [x, y, z] = at(r(), r(), (r() * 2 - 1) * noiseFt);
      if (drop?.(s, x, y, z)) continue;
      out.push(x, y, z);
    }
  }
  return new Float32Array(out);
}

describe('coverage', () => {
  it('passes a fully covered box', () => {
    const res = coverage(boxPoints({ perSqFt: 20 }), room);
    expect(res.percent).toBe(100);
    expect(res.verdict).toBe('pass');
    expect(res.findings).toEqual([]);
    expect(res.thinCells + res.emptyCells).toBe(0);
    expect(res.pointsUsed).toBe(res.pointsRead);
    expect(res.summary).toMatch(/covers 100%/);
  });

  it('cuts each surface into cells of about 2 ft', () => {
    const res = coverage(new Float32Array(0), room);
    const floor = res.grids.find((g) => g.surface === 'floor')!;
    expect([floor.cols, floor.rows]).toEqual([10, 8]);
    const left = res.grids.find((g) => g.surface === 'left')!;
    expect([left.cols, left.rows]).toEqual([8, 5]); // 9 ft / 2 rounds to 5 rows of 1.8 ft
    expect(left.cellVFt).toBeCloseTo(1.8);
    expect(res.totalCells).toBe(2 * 80 + 2 * 50 + 2 * 40);
  });

  it('asks to record a missing wall again', () => {
    const res = coverage(boxPoints({ perSqFt: 20, skip: ['rear'] }), room);
    expect(res.verdict).toBe('needs-work');
    expect(res.findings[0].words).toBe('Rear wall: record again');
    expect(res.findings[0].region).toBeNull();
    // Floor and side wall points near the rear edge are nearer their own surface, so the rear wall stays empty.
    const rear = res.grids.find((g) => g.surface === 'rear')!;
    expect(rear.status.filter((s) => s === 'covered').length).toBeLessThan(rear.status.length / 2);
    expect(res.findings.every((f) => f.surface === 'rear')).toBe(true);
  });

  it('names a missing corner of the floor', () => {
    const pts = boxPoints({ perSqFt: 20, drop: (s, x, y) => s === 'floor' && x > 20 * (2 / 3) && y < 16 / 3 });
    const res = coverage(pts, room);
    expect(res.findings.map((f) => f.words)).toEqual(['Floor, front right corner: record again']);
    expect(res.verdict).toBe('needs-work');
    expect(res.percent).toBeGreaterThan(85);
  });

  it('names a third of a wall', () => {
    const pts = boxPoints({ perSqFt: 20, drop: (s, x) => s === 'rear' && x < 20 / 3 });
    const res = coverage(pts, room);
    expect(res.findings[0].words).toBe('Rear wall, left third: record again');
    const pts2 = boxPoints({ perSqFt: 20, drop: (s, _x, y) => s === 'left' && y > 16 * (2 / 3) });
    expect(coverage(pts2, room).findings[0].words).toBe('Left wall, rear third: record again');
  });

  it('calls a sparse part thin, not empty', () => {
    const r = rng(9);
    const pts = boxPoints({ perSqFt: 20, drop: (s, _x, _y, z) => s === 'front' && z > 0.75 && r() > 0.12 });
    const res = coverage(pts, room);
    expect(res.findings[0].words).toBe('Front wall: thin');
    expect(res.verdict).toBe('needs-work');
  });

  it('grades a noisy sparse scan by its own median', () => {
    const res = coverage(boxPoints({ perSqFt: 2.5, noiseFt: 0.4, seed: 3 }), room);
    expect(res.medianCount).toBeLessThan(15);
    expect(res.emptyCells).toBe(0);
    expect(res.percent).toBeGreaterThanOrEqual(95);
    expect(res.verdict).toBe('pass');
  });

  it('ignores points far outside the room and points in the middle of it', () => {
    const base = boxPoints({ perSqFt: 5 });
    const r = rng(4);
    const extra: number[] = [];
    for (let i = 0; i < 20000; i++) extra.push(-30 + r() * 20, -30 + r() * 10, r() * 9); // past the front-left corner
    for (let i = 0; i < 20000; i++) extra.push(25 + r() * 20, r() * 16, r() * 9); // past the right wall
    for (let i = 0; i < 5000; i++) extra.push(5 + r() * 10, 5 + r() * 6, 2 + r() * 4); // furniture in the middle
    extra.push(NaN, 1, 1, Infinity, 2, 2);
    const both = new Float32Array(base.length + extra.length);
    both.set(base);
    both.set(extra, base.length);
    const a = coverage(base, room);
    const b = coverage(both, room);
    expect(b.pointsUsed).toBe(a.pointsUsed);
    expect(b.grids.map((g) => [...g.counts])).toEqual(a.grids.map((g) => [...g.counts]));
  });

  it('handles an empty input', () => {
    const res = coverage(new Float32Array(0), room);
    expect(res.pointsRead).toBe(0);
    expect(res.pointsUsed).toBe(0);
    expect(res.medianCount).toBe(0);
    expect(res.percent).toBe(0);
    expect(res.verdict).toBe('needs-work');
    expect(res.summary).toMatch(/No scan points/);
    expect(res.findings.map((f) => f.words).sort()).toEqual(
      ['Ceiling', 'Floor', 'Front wall', 'Left wall', 'Rear wall', 'Right wall'].map((l) => `${l}: record again`).sort(),
    );
  });

  it('subsamples with a stride', () => {
    const pts = boxPoints({ perSqFt: 20 });
    const n = pts.length / 3;
    const res = coverage(pts, room, { stride: 4 });
    expect(res.pointsRead).toBe(Math.ceil(n / 4));
    expect(res.verdict).toBe('pass');
  });

  it('caps the findings and orders the worst first', () => {
    const pts = boxPoints({
      perSqFt: 20,
      drop: (s, x, y, z) => (s === 'ceiling') || (s === 'floor' && x < 6 && y < 5) || (s === 'right' && z > 1 && Math.floor(x * 1000) % 5 !== 0),
    });
    const res = coverage(pts, room, { maxFindings: 2 });
    expect(res.findings).toHaveLength(2);
    expect(res.findings[0].words).toBe('Ceiling: record again');
    expect(res.findings[0].severity).toBeGreaterThanOrEqual(res.findings[1].severity);
    expect(res.moreFindings).toBeGreaterThan(0);
  });

  it('checks only the surfaces asked for', () => {
    const res = coverage(boxPoints({ perSqFt: 20, skip: ['ceiling'] }), room, { surfaces: ['floor', 'front', 'rear', 'left', 'right'] });
    expect(res.grids.map((g) => g.surface)).not.toContain('ceiling');
    expect(res.verdict).toBe('pass');
  });

  it('reads 2 million points in one pass', () => {
    const r = rng(7);
    const n = 2_000_000;
    const pts = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      // Every point on the floor or a wall, picked at random.
      const k = i % 3;
      pts[3 * i] = k === 1 ? 0 : r() * 20;
      pts[3 * i + 1] = k === 2 ? 16 : r() * 16;
      pts[3 * i + 2] = k === 0 ? 0 : r() * 9;
    }
    const t0 = performance.now();
    const res = coverage(pts, room, { surfaces: ['floor', 'left', 'rear'] });
    const ms = performance.now() - t0;
    expect(res.pointsUsed).toBe(n);
    expect(res.verdict).toBe('pass');
    expect(ms).toBeLessThan(2000);
  });

  it('gives cell corners on the right surface', () => {
    const res = coverage(new Float32Array(0), room);
    const rear = res.grids.find((g) => g.surface === 'rear')!;
    const c = cellCorners(rear, 0, 0, room);
    expect(c).toHaveLength(4);
    expect(c.every((p) => p.yFt === 16)).toBe(true);
    expect(c[2]).toEqual({ xFt: 2, yFt: 16, zFt: 1.8 });
    const right = res.grids.find((g) => g.surface === 'right')!;
    expect(cellCorners(right, 7, 4, room)[2]).toEqual({ xFt: 20, yFt: 16, zFt: 9 });
  });
});
