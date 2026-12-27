// Blocked view: does anything solid stand between a camera and what it frames?
// Pure maths on Design units (feet, x across, y toward the rear wall, z up). No three.js.
// This is an advisory 3D estimate, not a Check: the caller supplies the furniture and
// people as simple shapes, and a hit only says the line to the target's centre is cut.
import type { Design } from '../../contract';
import { isPluralLabel } from '../../checks/views';

export type Point3 = { xFt: number; yFt: number; zFt: number };
/** An axis-aligned box. (xFt, yFt, zFt) is its lowest corner; zFt defaults to 0 (the floor). */
export type Box3 = { xFt: number; yFt: number; zFt?: number; widthFt: number; depthFt: number; heightFt: number };
/** A vertical cylinder standing in for a person. (xFt, yFt) is the centre on the floor; zFt is its base, default 0. */
export type Cylinder3 = { xFt: number; yFt: number; zFt?: number; radiusFt: number; heightFt: number };

/**
 * Something that can block a sight line. `targetIds` names the targets that belong to this
 * blocker (a console box for the Console target): lines to those targets ignore it.
 */
export type SightBlocker =
  | ({ kind: 'box'; id: string; label: string; targetIds?: string[] } & Box3)
  | ({ kind: 'person'; id: string; label: string; targetIds?: string[] } & Cylinder3);

/** Contact closer than this to either end of a segment does not count (a hand resting on a bed). */
export const END_TOLERANCE_FT = 0.05;
/** An overlap shorter than this is a graze, not a block. */
const GRAZE_FT = 1e-6;
const PARALLEL = 1e-12;

/** Where a segment first enters a solid. t runs 0 at `from` to 1 at `to`. */
export type SegmentHit = {
  /** Entry, clamped to 0 when `from` is already inside. */
  t: number;
  /** Exit, clamped to 1 when `to` is inside. */
  exitT: number;
  /** Distance from `from` to the entry point. */
  distanceFt: number;
  point: Point3;
};

type Seg = { o: [number, number, number]; d: [number, number, number]; len: number };

function seg(from: Point3, to: Point3): Seg {
  const d: [number, number, number] = [to.xFt - from.xFt, to.yFt - from.yFt, to.zFt - from.zFt];
  return { o: [from.xFt, from.yFt, from.zFt], d, len: Math.hypot(d[0], d[1], d[2]) };
}

/**
 * Narrows [tmin, tmax] to the part of the line inside the open slab lo < p < hi along one axis.
 * Returns null when there is no overlap.
 */
function slab(o: number, d: number, lo: number, hi: number, tmin: number, tmax: number): [number, number] | null {
  if (Math.abs(d) < PARALLEL) return o > lo && o < hi ? [tmin, tmax] : null;
  let t1 = (lo - o) / d;
  let t2 = (hi - o) / d;
  if (t1 > t2) [t1, t2] = [t2, t1];
  const a = Math.max(tmin, t1);
  const b = Math.min(tmax, t2);
  return a < b ? [a, b] : null;
}

/** Turns a line interval inside a solid into a hit on the segment, ignoring end-point contact. */
function toHit(s: Seg, tmin: number, tmax: number, endToleranceFt: number): SegmentHit | null {
  const tol = endToleranceFt / s.len;
  const a = Math.max(tmin, tol);
  const b = Math.min(tmax, 1 - tol);
  if ((b - a) * s.len <= GRAZE_FT) return null;
  const t = Math.max(tmin, 0);
  return {
    t,
    exitT: Math.min(tmax, 1),
    distanceFt: t * s.len,
    point: { xFt: s.o[0] + t * s.d[0], yFt: s.o[1] + t * s.d[1], zFt: s.o[2] + t * s.d[2] },
  };
}

/**
 * Where the segment from `from` to `to` first enters an axis-aligned box (slab method), or null.
 * The box is open: grazing a face, an edge or a corner does not count. Contact within
 * `endToleranceFt` of either end does not count either, so a target resting on a box is not
 * blocked by it. A segment that starts inside the box is hit at t = 0.
 */
export function segmentBox(from: Point3, to: Point3, box: Box3, endToleranceFt = END_TOLERANCE_FT): SegmentHit | null {
  const s = seg(from, to);
  if (s.len < 1e-9) return null;
  const z0 = box.zFt ?? 0;
  let r: [number, number] | null = [-Infinity, Infinity];
  r = slab(s.o[0], s.d[0], box.xFt, box.xFt + box.widthFt, r[0], r[1]);
  if (r) r = slab(s.o[1], s.d[1], box.yFt, box.yFt + box.depthFt, r[0], r[1]);
  if (r) r = slab(s.o[2], s.d[2], z0, z0 + box.heightFt, r[0], r[1]);
  return r ? toHit(s, r[0], r[1], endToleranceFt) : null;
}

/**
 * Where the segment first enters a vertical cylinder (a standing person stand-in), or null.
 * Same rules as segmentBox: open solid, end-point contact ignored.
 */
export function segmentCylinder(from: Point3, to: Point3, cyl: Cylinder3, endToleranceFt = END_TOLERANCE_FT): SegmentHit | null {
  const s = seg(from, to);
  if (s.len < 1e-9) return null;
  const ox = s.o[0] - cyl.xFt;
  const oy = s.o[1] - cyl.yFt;
  const [dx, dy] = s.d;
  const r2 = cyl.radiusFt * cyl.radiusFt;
  const A = dx * dx + dy * dy;
  const C = ox * ox + oy * oy - r2;
  let tmin: number;
  let tmax: number;
  if (A < PARALLEL) {
    // A vertical segment: inside the disc or not at all.
    if (!(C < 0)) return null;
    tmin = -Infinity;
    tmax = Infinity;
  } else {
    const B = 2 * (dx * ox + dy * oy);
    const disc = B * B - 4 * A * C;
    if (disc <= 0) return null; // misses, or just touches the side
    const q = Math.sqrt(disc);
    tmin = (-B - q) / (2 * A);
    tmax = (-B + q) / (2 * A);
  }
  const z0 = cyl.zFt ?? 0;
  const r = slab(s.o[2], s.d[2], z0, z0 + cyl.heightFt, tmin, tmax);
  return r ? toHit(s, r[0], r[1], endToleranceFt) : null;
}

/** The first hit of a segment against one blocker, whatever its shape. */
export function segmentBlocker(from: Point3, to: Point3, blocker: SightBlocker, endToleranceFt = END_TOLERANCE_FT): SegmentHit | null {
  return blocker.kind === 'box' ? segmentBox(from, to, blocker, endToleranceFt) : segmentCylinder(from, to, blocker, endToleranceFt);
}

export type SightLine = {
  sceneId: string;
  cameraId: string;
  cameraLabel: string;
  targetId: string;
  targetLabel: string;
  /** The camera position. */
  from: Point3;
  /** The target's centre. */
  to: Point3;
  lengthFt: number;
  status: 'clear' | 'blocked';
  /** The nearest blocker on the line, or null when clear. */
  blocker: { id: string; label: string; kind: SightBlocker['kind'] } | null;
  /** Where the line first enters the blocker, or null when clear. */
  hit: Point3 | null;
  /** Distance from the camera to the hit, or null when clear. */
  hitDistanceFt: number | null;
  /** Plain words for a blocked line, such as "Camera B cannot see Probe hand: Console is in the way." Null when clear. */
  note: string | null;
};

export type SightOptions = {
  /** End-point contact tolerance in feet. Default END_TOLERANCE_FT. */
  endToleranceFt?: number;
  /**
   * Target kinds that get no sight line. Default ['room']: a Room target is a wide view drawn on
   * the wall, and a line to its centre says nothing about whether the room is visible.
   */
  skipKinds?: string[];
};

/**
 * For every camera with a framing in this Scene, a sight line to the centre of every target it
 * frames there, tested against the blockers. Each line reports the nearest blocker, the hit point
 * and its distance. A blocker that lists the target in `targetIds` is ignored for that line.
 * Order: cameras as in the Design, targets as in the framing; a target framed twice by one
 * camera gets one line. Unknown target ids are skipped (the references Check reports them).
 */
export function sightLines(design: Design, sceneId: string, blockers: SightBlocker[], options: SightOptions = {}): SightLine[] {
  const tol = options.endToleranceFt ?? END_TOLERANCE_FT;
  const skip = new Set(options.skipKinds ?? ['room']);
  const out: SightLine[] = [];
  for (const camera of design.cameras) {
    const seen = new Set<string>();
    for (const framing of camera.framings) {
      if (framing.sceneId !== sceneId) continue;
      for (const targetId of framing.targetIds) {
        if (seen.has(targetId)) continue;
        seen.add(targetId);
        const target = design.room.targets.find((t) => t.id === targetId);
        if (!target || skip.has(target.kind)) continue;
        const from: Point3 = { xFt: camera.xFt, yFt: camera.yFt, zFt: camera.zFt };
        const to: Point3 = { xFt: target.xFt, yFt: target.yFt, zFt: target.zFt };
        let best: { b: SightBlocker; h: SegmentHit } | null = null;
        for (const b of blockers) {
          if (b.targetIds?.includes(target.id)) continue;
          const h = segmentBlocker(from, to, b, tol);
          if (h && (!best || h.t < best.h.t)) best = { b, h };
        }
        out.push({
          sceneId,
          cameraId: camera.id,
          cameraLabel: camera.label,
          targetId: target.id,
          targetLabel: target.label,
          from,
          to,
          lengthFt: Math.hypot(to.xFt - from.xFt, to.yFt - from.yFt, to.zFt - from.zFt),
          status: best ? 'blocked' : 'clear',
          blocker: best ? { id: best.b.id, label: best.b.label, kind: best.b.kind } : null,
          hit: best ? best.h.point : null,
          hitDistanceFt: best ? best.h.distanceFt : null,
          note: best ? blockedNote(camera.label, target.label, best.b.label) : null,
        });
      }
    }
  }
  return out;
}

/** "Camera B cannot see Probe hand: Console is in the way." */
export function blockedNote(cameraLabel: string, targetLabel: string, blockerLabel: string): string {
  return `${cameraLabel} cannot see ${targetLabel}: ${blockerLabel} ${isPluralLabel(blockerLabel) ? 'are' : 'is'} in the way.`;
}
