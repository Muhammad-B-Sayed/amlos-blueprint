// The plan of the Leipzig council chamber for the Model look: pure numbers, no three.js, so it runs and
// is tested in node. Every shared size comes from COUNCIL_CHAMBER in venue.ts, read fresh each call, so
// when those numbers change the drawing follows. The constants below are this drawing's own choices
// (chair size, how deep the window bays are, panel rhythm) where the contract gives no number.
//
// Plan points are Design feet ({ xFt, yFt }). Plan angles run from +x toward +y, in degrees.
import { COUNCIL_CHAMBER } from '../venue';
import type { Wall } from '../types';

export type PlanPt = { xFt: number; yFt: number };

/** The shape of COUNCIL_CHAMBER that the drawing reads. Tests pass variations of it. */
export type ChamberSpec = {
  box: { widthFt: number; depthFt: number; ceilingFt: number };
  wainscotFt: number;
  coveFt: number;
  door: { centerXFt: number; widthFt: number; heightFt: number; surroundWidthFt: number; surroundTopFt: number };
  windows: { sillFt: number; headFt: number; openings: readonly { centerXFt: number; widthFt: number }[] };
  fireplaces: readonly {
    wall: 'left' | 'right';
    centerYFt: number;
    widthFt: number;
    heightFt: number;
    paintingBottomFt: number;
    paintingTopFt: number;
    paintingWidthFt: number;
  }[];
  cabinets: readonly { centerXFt: number; widthFt: number; depthFt: number; heightFt: number }[];
  table: { topFt: number; topDepthFt: number; closed: boolean; outline: readonly PlanPt[]; chairSpacingFt: number };
  visitorRows: readonly { fromXFt: number; fromYFt: number; toXFt: number; toYFt: number; faceDeg: number; chairs: number }[];
  chandeliers: readonly { xFt: number; yFt: number; diameterFt: number; bottomFt: number }[];
  screens: readonly { xFt: number; yFt: number; widthFt: number; heightFt: number; centreFt: number; faceDeg: number }[];
};

/** The contract, typed as the drawing reads it (a compile error here means the contract changed shape). */
export const CHAMBER: ChamberSpec = COUNCIL_CHAMBER;

// ---------- this drawing's own sizes ----------

/** One council chair: across and front to back, arms included. */
export const CHAIR = { widthFt: 1.9, depthFt: 1.85, seatFt: 1.55 };
/** Chair centres sit this far outside the desk edge (the seat front tucks a little under the top). */
export const CHAIR_BACK_FROM_EDGE_FT = 0.75;
/** A chair never stands closer than this to a wall, the door swing, a fireplace or a cabinet. */
export const CHAIR_CLEAR_FT = 0.95;
/** How far the window bays reach out past the rear wall. */
export const WINDOW_BAY_FT = 2.2;
/** How far a fireplace stands out from its wall. */
export const FIREPLACE_DEPTH_FT = 2;
/** Wainscot panels, centre to centre along a wall. */
export const PANEL_FT = 3.2;

const D2R = Math.PI / 180;

// ---------- the council table ----------

export type DeskRun = {
  a: PlanPt;
  b: PlanPt;
  lengthFt: number;
  /** Unit direction a to b. */
  dir: PlanPt;
  /** Unit normal pointing away from the inside of the loop: the side the chairs are on. */
  out: PlanPt;
  /** The desk top: outer edge a to b, then inner edge b to a, mitred where runs meet. */
  quad: [PlanPt, PlanPt, PlanPt, PlanPt];
  /** Whether each end meets another run (true) or is a free end. */
  joinedA: boolean;
  joinedB: boolean;
  /**
   * At each end, tan of half the turn when the outline turns toward the chairs' side (an inside corner
   * for them), else 0. An outside corner opens space; an inside one pinches it.
   */
  pinchA: number;
  pinchB: number;
};

const sub = (p: PlanPt, q: PlanPt): PlanPt => ({ xFt: p.xFt - q.xFt, yFt: p.yFt - q.yFt });
const add = (p: PlanPt, q: PlanPt, k = 1): PlanPt => ({ xFt: p.xFt + q.xFt * k, yFt: p.yFt + q.yFt * k });
const len = (p: PlanPt) => Math.hypot(p.xFt, p.yFt);
const unit = (p: PlanPt): PlanPt => {
  const l = len(p) || 1;
  return { xFt: p.xFt / l, yFt: p.yFt / l };
};
const cross = (p: PlanPt, q: PlanPt) => p.xFt * q.yFt - p.yFt * q.xFt;

/** Signed area of a polygon (positive when it runs anticlockwise with y up). */
export function signedArea(poly: readonly PlanPt[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    s += p.xFt * q.yFt - q.xFt * p.yFt;
  }
  return s / 2;
}

/** Where line p + t*d meets line q + s*e; null when they are parallel. */
function meet(p: PlanPt, d: PlanPt, q: PlanPt, e: PlanPt): PlanPt | null {
  const den = cross(d, e);
  if (Math.abs(den) < 1e-9) return null;
  const t = cross(sub(q, p), e) / den;
  return add(p, d, t);
}

/** The straight runs of desks along the table outline, each with its mitred top. */
export function deskRuns(s: ChamberSpec = CHAMBER): DeskRun[] {
  const pts = s.table.outline;
  const n = pts.length;
  if (n < 2) return [];
  const closed = s.table.closed && n > 2;
  const segs = closed ? n : n - 1;
  // Chairs go on the outside: away from the inside of the loop (an open outline is closed for this).
  const ccw = signedArea(pts) >= 0;
  const h = s.table.topDepthFt / 2;
  const base = Array.from({ length: segs }, (_, i) => {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const dir = unit(sub(b, a));
    const out: PlanPt = ccw ? { xFt: dir.yFt, yFt: -dir.xFt } : { xFt: -dir.yFt, yFt: dir.xFt };
    return { a, b, dir, out, lengthFt: len(sub(b, a)) };
  });
  const prev = (i: number) => (i > 0 ? base[i - 1] : closed ? base[segs - 1] : null);
  const next = (i: number) => (i < segs - 1 ? base[i + 1] : closed ? base[0] : null);
  const halfTan = (r0: { dir: PlanPt }, r1: { dir: PlanPt }) => Math.tan(Math.min(Math.abs(Math.atan2(cross(r0.dir, r1.dir), r0.dir.xFt * r1.dir.xFt + r0.dir.yFt * r1.dir.yFt)), 2.6) / 2);
  const dot = (p: PlanPt, q: PlanPt) => p.xFt * q.xFt + p.yFt * q.yFt;
  /** The corner of run r at its end point (a or b), offset by k (+h outside, -h inside), mitred with the neighbour. */
  const corner = (r: (typeof base)[number], other: (typeof base)[number] | null, at: PlanPt, k: number): PlanPt => {
    const own = add(at, r.out, k);
    if (!other) return own;
    const hit = meet(own, r.dir, add(at, other.out, k), other.dir);
    // A near-reversal would put the mitre far away: fall back to a square end.
    if (!hit || len(sub(hit, own)) > 4 * h) return own;
    return hit;
  };
  return base.map((r, i) => {
    const p = prev(i);
    const q = next(i);
    return {
      ...r,
      quad: [corner(r, p, r.a, h), corner(r, q, r.b, h), corner(r, q, r.b, -h), corner(r, p, r.a, -h)],
      joinedA: !!p,
      joinedB: !!q,
      pinchA: p && -dot(r.out, p.dir) > 1e-6 ? halfTan(p, r) : 0,
      pinchB: q && dot(r.out, q.dir) > 1e-6 ? halfTan(r, q) : 0,
    };
  });
}

export type Chair = { xFt: number; yFt: number; facingDeg: number; kind: 'council' | 'visitor' };

/**
 * How much of a run the chairs may use: trimmed at each end so chairs clear the corner. At a joint the
 * trim grows with how sharply the outline turns there; at a free end it is a small margin.
 */
export function chairSpan(r: DeskRun, s: ChamberSpec = CHAMBER): { t0: number; t1: number } {
  const h = s.table.topDepthFt / 2;
  const off = h + CHAIR_BACK_FROM_EDGE_FT;
  const trim = (joined: boolean, pinch: number) => (joined ? CHAIR.widthFt / 2 + 0.15 + (off + CHAIR.depthFt / 2) * pinch : 0.3);
  return { t0: trim(r.joinedA, r.pinchA), t1: r.lengthFt - trim(r.joinedB, r.pinchB) };
}

/** How many chairs a run seats: whole chair spacings that fit in its usable span. */
export function chairsOnRun(r: DeskRun, s: ChamberSpec = CHAMBER): number {
  const { t0, t1 } = chairSpan(r, s);
  return Math.max(0, Math.floor((t1 - t0) / s.table.chairSpacingFt + 1e-6));
}

/** The council chairs round the outside of the table, before any are dropped for clashes. */
export function councilChairsRaw(s: ChamberSpec = CHAMBER): Chair[] {
  const out: Chair[] = [];
  const off = s.table.topDepthFt / 2 + CHAIR_BACK_FROM_EDGE_FT;
  for (const r of deskRuns(s)) {
    const n = chairsOnRun(r, s);
    if (!n) continue;
    const { t0, t1 } = chairSpan(r, s);
    const sp = s.table.chairSpacingFt;
    const start = t0 + (t1 - t0 - n * sp) / 2 + sp / 2;
    const facingDeg = Math.atan2(-r.out.yFt, -r.out.xFt) / D2R;
    for (let k = 0; k < n; k++) {
      const p = add(add(r.a, r.dir, start + k * sp), r.out, off);
      out.push({ ...p, facingDeg, kind: 'council' });
    }
  }
  return out;
}

/** The visitor chairs, row by row, before any are dropped for clashes. */
export function visitorChairsRaw(s: ChamberSpec = CHAMBER): Chair[] {
  const out: Chair[] = [];
  for (const row of s.visitorRows) {
    const n = Math.max(0, Math.round(row.chairs));
    for (let k = 0; k < n; k++) {
      const t = n === 1 ? 0.5 : k / (n - 1);
      out.push({ xFt: row.fromXFt + (row.toXFt - row.fromXFt) * t, yFt: row.fromYFt + (row.toYFt - row.fromYFt) * t, facingDeg: row.faceDeg, kind: 'visitor' });
    }
  }
  return out;
}

// ---------- what a chair must stay clear of ----------

export type Rect = { x0: number; x1: number; y0: number; y1: number };

/** Plan areas no chair may stand in: the door swing, the fireplaces' hearths and the cabinets. */
export function keepClear(s: ChamberSpec = CHAMBER): Rect[] {
  const { widthFt: W } = s.box;
  const d = s.door;
  const out: Rect[] = [{ x0: d.centerXFt - d.widthFt / 2, x1: d.centerXFt + d.widthFt / 2, y0: 0, y1: d.widthFt / 2 + 0.25 }];
  for (const f of s.fireplaces) {
    const y0 = f.centerYFt - f.widthFt / 2;
    const y1 = f.centerYFt + f.widthFt / 2;
    const depth = FIREPLACE_DEPTH_FT + 1; // the hearth in front of it
    out.push(f.wall === 'left' ? { x0: 0, x1: depth, y0, y1 } : { x0: W - depth, x1: W, y0, y1 });
  }
  for (const c of s.cabinets) out.push({ x0: c.centerXFt - c.widthFt / 2, x1: c.centerXFt + c.widthFt / 2, y0: 0, y1: c.depthFt });
  return out;
}

/** Distance from a point to a rectangle (0 inside). */
export function distToRect(p: PlanPt, r: Rect): number {
  const dx = Math.max(r.x0 - p.xFt, 0, p.xFt - r.x1);
  const dy = Math.max(r.y0 - p.yFt, 0, p.yFt - r.y1);
  return Math.hypot(dx, dy);
}

/** Whether a point is inside a convex quad (either winding). */
export function inQuad(p: PlanPt, q: readonly PlanPt[]): boolean {
  let pos = false;
  let neg = false;
  for (let i = 0; i < q.length; i++) {
    const c = cross(sub(q[(i + 1) % q.length], q[i]), sub(p, q[i]));
    if (c > 1e-9) pos = true;
    if (c < -1e-9) neg = true;
  }
  return !(pos && neg);
}

/** Distance from a point to a convex quad's area (0 inside). */
export function distToQuad(p: PlanPt, q: readonly PlanPt[]): number {
  if (inQuad(p, q)) return 0;
  let best = Infinity;
  for (let i = 0; i < q.length; i++) {
    const a = q[i];
    const b = q[(i + 1) % q.length];
    const ab = sub(b, a);
    const t = Math.max(0, Math.min(1, ((p.xFt - a.xFt) * ab.xFt + (p.yFt - a.yFt) * ab.yFt) / (ab.xFt ** 2 + ab.yFt ** 2 || 1)));
    best = Math.min(best, len(sub(p, add(a, ab, t))));
  }
  return best;
}

/** Why a chair cannot stand here, or null if it can. */
export function chairClash(c: PlanPt, s: ChamberSpec = CHAMBER, runs = deskRuns(s)): string | null {
  const { widthFt: W, depthFt: D } = s.box;
  const r = CHAIR_CLEAR_FT;
  if (c.xFt < r || c.xFt > W - r || c.yFt < r || c.yFt > D - r) return 'wall';
  for (const k of keepClear(s)) if (distToRect(c, k) < r) return 'keep-clear';
  for (const run of runs) if (distToQuad(c, run.quad) < CHAIR_BACK_FROM_EDGE_FT - 0.05) return 'desk';
  return null;
}

/** Every chair in the room: council chairs then visitors, minus any that would clash with the room or an earlier chair. */
export function chamberChairs(s: ChamberSpec = CHAMBER): Chair[] {
  const runs = deskRuns(s);
  const kept: Chair[] = [];
  const minGap = CHAIR.widthFt * 0.95;
  for (const c of [...councilChairsRaw(s), ...visitorChairsRaw(s)]) {
    if (chairClash(c, s, runs)) continue;
    if (kept.some((k) => Math.hypot(k.xFt - c.xFt, k.yFt - c.yFt) < minGap)) continue;
    kept.push(c);
  }
  return kept;
}

// ---------- walls, windows and openings ----------

export type Opening = { x0: number; x1: number; sillFt: number; headFt: number };

/** The window openings in the rear wall, clipped to the wall and below the cove. */
export function windowOpenings(s: ChamberSpec = CHAMBER): Opening[] {
  const W = s.box.widthFt;
  const top = wallTopFt(s) - 0.6;
  const out: Opening[] = [];
  for (const o of s.windows.openings) {
    const x0 = Math.max(0.6, o.centerXFt - o.widthFt / 2);
    const x1 = Math.min(W - 0.6, o.centerXFt + o.widthFt / 2);
    const sill = Math.max(0, s.windows.sillFt);
    const head = Math.min(top, s.windows.headFt);
    if (x1 - x0 > 0.2 && head - sill > 0.2) out.push({ x0, x1, sillFt: sill, headFt: head });
  }
  out.sort((a, b) => a.x0 - b.x0);
  // Overlapping openings merge into one.
  const merged: Opening[] = [];
  for (const o of out) {
    const last = merged[merged.length - 1];
    if (last && o.x0 < last.x1 + 0.3) {
      last.x1 = Math.max(last.x1, o.x1);
      last.sillFt = Math.min(last.sillFt, o.sillFt);
      last.headFt = Math.max(last.headFt, o.headFt);
    } else merged.push({ ...o });
  }
  return merged;
}

/** Where the walls stop and the cove begins. */
export const wallTopFt = (s: ChamberSpec = CHAMBER) => s.box.ceilingFt - s.coveFt;

export type WallRect = { u0: number; u1: number; z0: number; z1: number };

/**
 * A wall u = 0..lengthFt, z = 0..heightFt, cut into rectangles that cover it except for the holes.
 * Holes must not overlap (windowOpenings merges them).
 */
export function wallRects(lengthFt: number, heightFt: number, holes: readonly WallRect[]): WallRect[] {
  const hs = holes
    .map((h) => ({ u0: Math.max(0, h.u0), u1: Math.min(lengthFt, h.u1), z0: Math.max(0, h.z0), z1: Math.min(heightFt, h.z1) }))
    .filter((h) => h.u1 > h.u0 && h.z1 > h.z0)
    .sort((a, b) => a.u0 - b.u0);
  const out: WallRect[] = [];
  let u = 0;
  for (const h of hs) {
    if (h.u0 > u) out.push({ u0: u, u1: h.u0, z0: 0, z1: heightFt });
    if (h.z0 > 0) out.push({ u0: h.u0, u1: h.u1, z0: 0, z1: h.z0 });
    if (h.z1 < heightFt) out.push({ u0: h.u0, u1: h.u1, z0: h.z1, z1: heightFt });
    u = Math.max(u, h.u1);
  }
  if (u < lengthFt) out.push({ u0: u, u1: lengthFt, z0: 0, z1: heightFt });
  return out;
}

/** A wall's length and the Design point at distance u along it, depth d in from its face, height z. */
export function wallFrame(wall: Wall, s: ChamberSpec = CHAMBER) {
  const { widthFt: W, depthFt: D } = s.box;
  const along = wall === 'front' || wall === 'rear';
  const lengthFt = along ? W : D;
  const at = (u: number, d: number, z: number): [number, number, number] =>
    wall === 'front' ? [u, d, z] : wall === 'rear' ? [u, D - d, z] : wall === 'left' ? [d, u, z] : [W - d, u, z];
  return { lengthFt, at };
}

// ---------- the ceiling ----------

/**
 * The cove's section, t = 0 at the wall top to 1 where the flat ceiling starts: a quarter circle
 * whose centre is inside the room, so it curves up and out of the eye's way like the real one.
 */
export function coveAt(t: number, s: ChamberSpec = CHAMBER): { insetFt: number; zFt: number } {
  const c = s.coveFt;
  const phi = (Math.PI / 2) * Math.max(0, Math.min(1, t));
  return { insetFt: c * (1 - Math.cos(phi)), zFt: wallTopFt(s) + c * Math.sin(phi) };
}

/** The flat middle of the ceiling, inside the cove. */
export function flatCeiling(s: ChamberSpec = CHAMBER): Rect {
  const c = s.coveFt;
  return { x0: c, x1: s.box.widthFt - c, y0: c, y1: s.box.depthFt - c };
}

/** A unit vector at a plan angle. */
export const planDir = (deg: number): PlanPt => ({ xFt: Math.cos(deg * D2R), yFt: Math.sin(deg * D2R) });

// ---------- daylight ----------

/** Where the drawing's sun is: the plan angle the light comes from (90 is due south, the window side) and its height. */
export const SUN = { fromDeg: 100, elevDeg: 38 };

/** Unit vector from the room toward the sun, in Design axes. */
export function sunDir(sun = SUN): { xFt: number; yFt: number; zFt: number } {
  const a = sun.fromDeg * D2R;
  const e = sun.elevDeg * D2R;
  return { xFt: Math.cos(a) * Math.cos(e), yFt: Math.sin(a) * Math.cos(e), zFt: Math.sin(e) };
}

/**
 * The patch of sunlight each window throws on the floor: its glass (at the back of the bay) projected
 * along the sun's rays, corners in the order sill-left, sill-right, head-right, head-left as seen from
 * inside. Clipped to the floor, the bay included. Empty when the sun is behind the window wall.
 */
export function sunPatches(s: ChamberSpec = CHAMBER, sun = SUN): PlanPt[][] {
  const d = sunDir(sun);
  if (d.yFt <= 0.01 || d.zFt <= 0.01) return [];
  const glassY = s.box.depthFt + WINDOW_BAY_FT - 0.12;
  const onFloor = (x: number, z: number): PlanPt => ({ xFt: x - (d.xFt * z) / d.zFt, yFt: glassY - (d.yFt * z) / d.zFt });
  const out: PlanPt[][] = [];
  for (const o of windowOpenings(s)) {
    const poly = clipToRect([onFloor(o.x0, o.sillFt), onFloor(o.x1, o.sillFt), onFloor(o.x1, o.headFt), onFloor(o.x0, o.headFt)], { x0: 0, x1: s.box.widthFt, y0: 0, y1: glassY });
    if (poly.length >= 3) out.push(poly);
  }
  return out;
}

/** Clip a convex polygon to a rectangle (Sutherland-Hodgman). */
export function clipToRect(poly: PlanPt[], r: Rect): PlanPt[] {
  const edges: [(p: PlanPt) => number][] = [[(p) => p.xFt - r.x0], [(p) => r.x1 - p.xFt], [(p) => p.yFt - r.y0], [(p) => r.y1 - p.yFt]];
  let pts = poly;
  for (const [f] of edges) {
    const next: PlanPt[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const fa = f(a);
      const fb = f(b);
      if (fa >= 0) next.push(a);
      if (fa >= 0 !== fb >= 0) {
        const t = fa / (fa - fb);
        next.push({ xFt: a.xFt + (b.xFt - a.xFt) * t, yFt: a.yFt + (b.yFt - a.yFt) * t });
      }
    }
    pts = next;
    if (!pts.length) break;
  }
  return pts;
}
