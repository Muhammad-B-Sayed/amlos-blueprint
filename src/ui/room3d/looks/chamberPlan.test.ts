import { describe, expect, it } from 'vitest';
import {
  CHAIR,
  CHAMBER,
  chairClash,
  chairsOnRun,
  chairSpan,
  chamberChairs,
  councilChairsRaw,
  coveAt,
  deskRuns,
  distToQuad,
  flatCeiling,
  inQuad,
  keepClear,
  distToRect,
  visitorChairsRaw,
  wallRects,
  wallTopFt,
  windowOpenings,
  sunPatches,
  sunDir,
  clipToRect,
  WINDOW_BAY_FT,
  type ChamberSpec,
} from './chamberPlan';

const W = CHAMBER.box.widthFt;
const D = CHAMBER.box.depthFt;

/** The contract with a different table, for checks that must hold for any outline. */
const withTable = (table: Partial<ChamberSpec['table']>, extra: Partial<ChamberSpec> = {}): ChamberSpec => ({ ...CHAMBER, ...extra, table: { ...CHAMBER.table, ...table } });

describe('desk runs', () => {
  it('has one run per outline segment, closing the loop only when closed', () => {
    const n = CHAMBER.table.outline.length;
    expect(deskRuns().length).toBe(CHAMBER.table.closed ? n : n - 1);
    expect(deskRuns(withTable({ closed: true })).length).toBe(n);
  });

  it('puts the desk top round the centreline, topDepthFt deep', () => {
    for (const r of deskRuns()) {
      const mid = { xFt: (r.a.xFt + r.b.xFt) / 2, yFt: (r.a.yFt + r.b.yFt) / 2 };
      expect(inQuad(mid, r.quad)).toBe(true);
      const outer = { xFt: mid.xFt + r.out.xFt * CHAMBER.table.topDepthFt * 0.49, yFt: mid.yFt + r.out.yFt * CHAMBER.table.topDepthFt * 0.49 };
      expect(inQuad(outer, r.quad)).toBe(true);
      const past = { xFt: mid.xFt + r.out.xFt * CHAMBER.table.topDepthFt * 0.51, yFt: mid.yFt + r.out.yFt * CHAMBER.table.topDepthFt * 0.51 };
      expect(inQuad(past, r.quad)).toBe(false);
    }
  });

  it('points the chair side away from the inside of the loop, whichever way the outline runs', () => {
    const reversed = withTable({ outline: [...CHAMBER.table.outline].reverse() });
    for (const spec of [CHAMBER, reversed]) {
      const pts = spec.table.outline;
      const cx = pts.reduce((a, p) => a + p.xFt, 0) / pts.length;
      const cy = pts.reduce((a, p) => a + p.yFt, 0) / pts.length;
      for (const r of deskRuns(spec)) {
        const mid = { xFt: (r.a.xFt + r.b.xFt) / 2, yFt: (r.a.yFt + r.b.yFt) / 2 };
        expect((mid.xFt - cx) * r.out.xFt + (mid.yFt - cy) * r.out.yFt).toBeGreaterThan(0);
      }
    }
  });
});

describe('council chairs', () => {
  it('follows the outline length and chairSpacingFt on every run', () => {
    const runs = deskRuns();
    const raw = councilChairsRaw();
    expect(raw.length).toBe(runs.reduce((a, r) => a + chairsOnRun(r), 0));
    for (const r of runs) {
      const { t0, t1 } = chairSpan(r);
      expect(chairsOnRun(r)).toBe(Math.max(0, Math.floor((t1 - t0) / CHAMBER.table.chairSpacingFt + 1e-6)));
    }
  });

  it('seats more chairs on a longer table and fewer at a wider spacing', () => {
    const line = (len: number) => withTable({ outline: [{ xFt: 10, yFt: 16 }, { xFt: 10 + len, yFt: 16 }] });
    const n20 = councilChairsRaw(line(20)).length;
    const n40 = councilChairsRaw(line(40)).length;
    expect(n40).toBeGreaterThan(n20);
    // One free-ended straight run: whole spacings in its length less a small margin at each end.
    expect(n40).toBe(Math.floor((40 - 0.6) / CHAMBER.table.chairSpacingFt + 1e-6));
    const wide = withTable({ outline: line(40).table.outline, chairSpacingFt: CHAMBER.table.chairSpacingFt * 2 });
    expect(councilChairsRaw(wide).length).toBeLessThan(n40);
  });

  it('keeps chairs at least chairSpacingFt apart along a run', () => {
    for (const r of deskRuns()) {
      const on = councilChairsRaw().filter((c) => Math.abs((c.xFt - r.a.xFt) * r.out.xFt + (c.yFt - r.a.yFt) * r.out.yFt - (CHAMBER.table.topDepthFt / 2 + 0.75)) < 1e-6);
      const along = on.map((c) => (c.xFt - r.a.xFt) * r.dir.xFt + (c.yFt - r.a.yFt) * r.dir.yFt).filter((t) => t > -0.01 && t < r.lengthFt + 0.01).sort((a, b) => a - b);
      for (let i = 1; i < along.length; i++) expect(along[i] - along[i - 1]).toBeGreaterThanOrEqual(CHAMBER.table.chairSpacingFt - 1e-6);
    }
  });

  it('faces each chair toward its desk', () => {
    const runs = deskRuns();
    for (const c of councilChairsRaw()) {
      const f = { xFt: Math.cos((c.facingDeg * Math.PI) / 180), yFt: Math.sin((c.facingDeg * Math.PI) / 180) };
      const ahead = { xFt: c.xFt + f.xFt * 1.2, yFt: c.yFt + f.yFt * 1.2 };
      expect(Math.min(...runs.map((r) => distToQuad(ahead, r.quad)))).toBeLessThan(0.2);
    }
  });
});

describe('every chair in the room', () => {
  const specs: [string, ChamberSpec][] = [
    ['the contract', CHAMBER],
    ['a closed loop', withTable({ closed: true })],
    ['a tight U against the walls', withTable({ outline: [{ xFt: 2, yFt: 2 }, { xFt: W - 2, yFt: 2 }, { xFt: W - 2, yFt: D - 2 }, { xFt: 2, yFt: D - 2 }] })],
    ['an L with an inside corner', withTable({ outline: [{ xFt: 20, yFt: 8 }, { xFt: 40, yFt: 8 }, { xFt: 40, yFt: 14 }, { xFt: 30, yFt: 14 }, { xFt: 30, yFt: 24 }] })],
  ];
  for (const [name, spec] of specs) {
    it(`stands on the floor, clear of walls, desks, the door swing and each other: ${name}`, () => {
      const chairs = chamberChairs(spec);
      const runs = deskRuns(spec);
      for (const c of chairs) {
        expect(c.xFt).toBeGreaterThan(CHAIR.widthFt / 2);
        expect(c.xFt).toBeLessThan(spec.box.widthFt - CHAIR.widthFt / 2);
        expect(c.yFt).toBeGreaterThan(CHAIR.depthFt / 2);
        expect(c.yFt).toBeLessThan(spec.box.depthFt - CHAIR.depthFt / 2);
        expect(chairClash(c, spec, runs)).toBeNull();
        for (const r of runs) expect(inQuad(c, r.quad)).toBe(false);
        for (const k of keepClear(spec)) expect(distToRect(c, k)).toBeGreaterThan(0.5);
      }
      for (let i = 0; i < chairs.length; i++)
        for (let j = i + 1; j < chairs.length; j++) expect(Math.hypot(chairs[i].xFt - chairs[j].xFt, chairs[i].yFt - chairs[j].yFt)).toBeGreaterThan(CHAIR.widthFt * 0.9);
    });
  }

  it('keeps the door swing clear', () => {
    const d = CHAMBER.door;
    const swing = keepClear()[0];
    expect(swing.x0).toBeCloseTo(d.centerXFt - d.widthFt / 2);
    expect(swing.x1).toBeCloseTo(d.centerXFt + d.widthFt / 2);
    const inDoor = withTable({}, { visitorRows: [{ fromXFt: d.centerXFt, fromYFt: 1.5, toXFt: d.centerXFt, toYFt: 1.5, faceDeg: 90, chairs: 1 }] });
    expect(chairClash(visitorChairsRaw(inDoor)[0], inDoor)).not.toBeNull();
    expect(chamberChairs(inDoor).filter((c) => c.kind === 'visitor').length).toBe(0);
  });

  it('keeps every visitor chair from the contract that fits', () => {
    const want = CHAMBER.visitorRows.reduce((a, r) => a + r.chairs, 0);
    expect(visitorChairsRaw().length).toBe(want);
  });
});

describe('windows and walls', () => {
  it('puts every window opening inside the rear wall and under the cove', () => {
    const ops = windowOpenings();
    expect(ops.length).toBeGreaterThan(0);
    for (const o of ops) {
      expect(o.x0).toBeGreaterThanOrEqual(0);
      expect(o.x1).toBeLessThanOrEqual(W);
      expect(o.x1).toBeGreaterThan(o.x0);
      expect(o.sillFt).toBeGreaterThanOrEqual(0);
      expect(o.headFt).toBeLessThan(wallTopFt());
      expect(o.headFt).toBeGreaterThan(o.sillFt);
    }
    for (let i = 1; i < ops.length; i++) expect(ops[i].x0).toBeGreaterThan(ops[i - 1].x1);
  });

  it('clips an opening that runs past the wall and merges two that overlap', () => {
    const spec: ChamberSpec = { ...CHAMBER, windows: { ...CHAMBER.windows, openings: [{ centerXFt: 1, widthFt: 6 }, { centerXFt: 30, widthFt: 6 }, { centerXFt: 33, widthFt: 6 }] } };
    const ops = windowOpenings(spec);
    expect(ops.length).toBe(2);
    expect(ops[0].x0).toBeGreaterThanOrEqual(0);
    expect(ops[1].x0).toBeCloseTo(27);
    expect(ops[1].x1).toBeCloseTo(36);
  });

  it('covers a wall exactly, less its holes', () => {
    const L = W;
    const H = wallTopFt();
    const holes = windowOpenings().map((o) => ({ u0: o.x0, u1: o.x1, z0: o.sillFt, z1: o.headFt }));
    const rects = wallRects(L, H, holes);
    const area = rects.reduce((a, r) => a + (r.u1 - r.u0) * (r.z1 - r.z0), 0);
    const holeArea = holes.reduce((a, h) => a + (h.u1 - h.u0) * (h.z1 - h.z0), 0);
    expect(area).toBeCloseTo(L * H - holeArea, 6);
    for (const r of rects) for (const h of holes) {
      const overlapU = Math.min(r.u1, h.u1) - Math.max(r.u0, h.u0);
      const overlapZ = Math.min(r.z1, h.z1) - Math.max(r.z0, h.z0);
      expect(overlapU > 1e-9 && overlapZ > 1e-9).toBe(false);
    }
  });
});

describe('ceiling', () => {
  it('runs the cove from the wall top up to the flat ceiling', () => {
    expect(coveAt(0).insetFt).toBeCloseTo(0);
    expect(coveAt(0).zFt).toBeCloseTo(CHAMBER.box.ceilingFt - CHAMBER.coveFt);
    expect(coveAt(1).insetFt).toBeCloseTo(CHAMBER.coveFt);
    expect(coveAt(1).zFt).toBeCloseTo(CHAMBER.box.ceilingFt);
    const f = flatCeiling();
    expect(f.x1 - f.x0).toBeCloseTo(W - 2 * CHAMBER.coveFt);
    expect(f.y1 - f.y0).toBeCloseTo(D - 2 * CHAMBER.coveFt);
  });

  it('hangs every chandelier inside the room and below the ceiling', () => {
    for (const c of CHAMBER.chandeliers) {
      expect(c.xFt - c.diameterFt / 2).toBeGreaterThan(0);
      expect(c.xFt + c.diameterFt / 2).toBeLessThan(W);
      expect(c.bottomFt).toBeLessThan(CHAMBER.box.ceilingFt);
    }
  });
});

describe('daylight', () => {
  it('throws one patch per window onto the floor, inside the room, nearer the window wall than the sill height', () => {
    const patches = sunPatches();
    expect(patches.length).toBe(windowOpenings().length);
    const d = sunDir();
    expect(d.yFt).toBeGreaterThan(0); // the sun is on the window side
    for (const poly of patches)
      for (const p of poly) {
        expect(p.xFt).toBeGreaterThanOrEqual(-1e-9);
        expect(p.xFt).toBeLessThanOrEqual(W + 1e-9);
        expect(p.yFt).toBeGreaterThanOrEqual(-1e-9);
        expect(p.yFt).toBeLessThanOrEqual(D + WINDOW_BAY_FT);
      }
    // The head of a window throws light furthest into the room: head height over tan(elevation) from the glass.
    const far = Math.min(...patches[0].map((p) => p.yFt));
    const glassY = D + WINDOW_BAY_FT - 0.12;
    expect(glassY - far).toBeCloseTo((windowOpenings()[0].headFt * d.yFt) / d.zFt, 6);
  });

  it('throws nothing when the sun is behind the window wall', () => {
    expect(sunPatches(CHAMBER, { fromDeg: 270, elevDeg: 30 })).toEqual([]);
  });

  it('clips a patch that runs past the room', () => {
    const poly = clipToRect([{ xFt: -2, yFt: 1 }, { xFt: 3, yFt: 1 }, { xFt: 3, yFt: 4 }, { xFt: -2, yFt: 4 }], { x0: 0, x1: 10, y0: 0, y1: 10 });
    expect(Math.min(...poly.map((p) => p.xFt))).toBeCloseTo(0);
    expect(poly.length).toBe(4);
  });
});
