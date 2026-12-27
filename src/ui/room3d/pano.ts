// Maths for the 360 photos look (layers/pano.tsx): where a direction lands in an equirectangular
// picture and back, which photo spot is nearest, the field-of-view clamp and the line-up nudges.
// Plain numbers in Design axes (x across, y toward the rear wall, z up). No three.js import: it runs
// in node, and the photo shader in layers/pano.tsx does the same sums as dirToPanoUv.
//
// Picture convention: u runs 0..1 left to right, v runs 0..1 top to bottom. The middle column
// (u = 0.5) looks along the spot's headingDeg, a plan angle measured from +x toward +y. Seen from
// inside the room, turning right raises the plan angle (facing +y, your left is +x), so the right
// half of the picture holds the larger angles: plan angle = headingDeg + (u - 0.5) * 360.
import type { PointFt, Vec3 } from '../../optics';
import type { PanoSpot } from './RoomScene';

/** The wheel zooms the Walk field of view between these, in degrees (vertical). */
export const FOV_MIN_DEG = 35;
export const FOV_MAX_DEG = 90;
/** The eye counts as standing on a photo spot within this distance, in feet. */
export const ON_SPOT_FT = 0.2;
/** Line-up nudges: one key press. Shift makes it four times bigger. */
export const NUDGE_DEG = 0.5;
export const NUDGE_FT = 0.25;

const DEG = Math.PI / 180;

export function clampFov(deg: number): number {
  if (!Number.isFinite(deg)) return FOV_MAX_DEG;
  return Math.min(FOV_MAX_DEG, Math.max(FOV_MIN_DEG, deg));
}

/** The wheel's next field of view: each notch (deltaY 100) zooms about 10 percent, clamped. */
export function wheelFov(deg: number, deltaY: number): number {
  return clampFov(deg * Math.exp(deltaY * 0.001));
}

/** An angle in degrees folded into [0, 360). */
export function wrapDeg(deg: number): number {
  const d = deg % 360;
  return d < 0 ? d + 360 : d + 0; // + 0 turns -0 into 0
}

/** Where a direction (any length) lands in the picture: u, v in 0..1. */
export function dirToPanoUv(dir: Vec3, headingDeg: number): { u: number; v: number } {
  const [x, y, z] = dir;
  const len = Math.hypot(x, y, z) || 1;
  const plan = Math.atan2(y, x) / DEG;
  const u = wrapDeg(plan - headingDeg + 180) / 360;
  const v = 0.5 - Math.asin(Math.max(-1, Math.min(1, z / len))) / Math.PI;
  return { u, v };
}

/** The unit direction a picture point looks along. The inverse of dirToPanoUv. */
export function panoUvToDir(u: number, v: number, headingDeg: number): Vec3 {
  const plan = (headingDeg + (u - 0.5) * 360) * DEG;
  const elev = (0.5 - v) * Math.PI;
  const c = Math.cos(elev);
  return [c * Math.cos(plan), c * Math.sin(plan), Math.sin(elev)];
}

/** The picture column (0 based) and row a direction lands on, for a picture of the given size. */
export function dirToPixel(dir: Vec3, headingDeg: number, widthPx: number, heightPx: number): { col: number; row: number } {
  const { u, v } = dirToPanoUv(dir, headingDeg);
  return { col: Math.min(widthPx - 1, Math.floor(u * widthPx)), row: Math.min(heightPx - 1, Math.floor(v * heightPx)) };
}

/** The heading in radians the photo shader takes (it adds pi itself, as dirToPanoUv does). */
export function headingRad(headingDeg: number): number {
  return wrapDeg(headingDeg) * DEG;
}

/** A point one foot along the photo's middle column, level with the eye: where Walk faces on arrival. */
export function headingTarget(spot: Pick<PanoSpot, 'eye' | 'headingDeg'>): PointFt {
  const a = spot.headingDeg * DEG;
  return { xFt: spot.eye.xFt + Math.cos(a), yFt: spot.eye.yFt + Math.sin(a), zFt: spot.eye.zFt };
}

const dist = (a: PointFt, b: PointFt) => Math.hypot(a.xFt - b.xFt, a.yFt - b.yFt, a.zFt - b.zFt);
const planDist = (a: PointFt, b: PointFt) => Math.hypot(a.xFt - b.xFt, a.yFt - b.yFt);

/** The spot nearest to a point in plan (height ignored), with its distance in feet. Null with no spots. */
export function nearestSpot<S extends Pick<PanoSpot, 'eye' | 'id'>>(spots: readonly S[], p: Pick<PointFt, 'xFt' | 'yFt'>, exceptId?: string): { spot: S; distanceFt: number } | null {
  let best: { spot: S; distanceFt: number } | null = null;
  for (const s of spots) {
    if (s.id === exceptId) continue;
    const d = planDist(s.eye, { ...p, zFt: 0 });
    if (!best || d < best.distanceFt) best = { spot: s, distanceFt: d };
  }
  return best;
}

/** True when an eye stands on the spot (within ON_SPOT_FT). */
export function onSpot(eye: PointFt, spot: Pick<PanoSpot, 'eye'>): boolean {
  return dist(eye, spot.eye) <= ON_SPOT_FT;
}

/**
 * The next spot in a plan direction from the current one: the nearest spot within 60 degrees either
 * side of the direction, or null. The up arrow uses the look direction, the down arrow its reverse.
 */
export function spotAhead<S extends Pick<PanoSpot, 'eye' | 'id'>>(spots: readonly S[], fromId: string, dir: Vec3): S | null {
  const from = spots.find((s) => s.id === fromId);
  const l = Math.hypot(dir[0], dir[1]);
  if (!from || l < 1e-6) return null;
  let best: { s: S; d: number } | null = null;
  for (const s of spots) {
    if (s.id === fromId) continue;
    const dx = s.eye.xFt - from.eye.xFt;
    const dy = s.eye.yFt - from.eye.yFt;
    const d = Math.hypot(dx, dy);
    if (d < 1e-6) continue;
    const cos = (dx * dir[0] + dy * dir[1]) / (d * l);
    if (cos < Math.cos(60 * DEG)) continue;
    if (!best || d < best.d) best = { s, d };
  }
  return best?.s ?? null;
}

/** "Nearest 360 photo, taken 6 ft from this camera. Framing is approximate." */
export function nearestPhotoNote(distanceFt: number): string {
  const ft = distanceFt < 1 ? 'less than 1 ft' : `${Math.round(distanceFt)} ft`;
  return `Nearest 360 photo, taken ${ft} from this camera. Framing is approximate.`;
}

export type NudgeKey = '[' | ']' | 'a' | 'd' | 'w' | 's' | 'r' | 'f';

/**
 * The line-up helper's keys: [ and ] turn the photo by NUDGE_DEG, A and D move the spot along x,
 * W and S along y (W toward the rear wall), R and F up and down, each by NUDGE_FT. Shift: four times.
 * Returns the moved spot, or null for any other key.
 */
export function nudgeSpot<S extends Pick<PanoSpot, 'eye' | 'headingDeg'>>(spot: S, key: string, shift = false): S | null {
  const k = key.toLowerCase();
  const m = shift ? 4 : 1;
  const r = (v: number) => Math.round(v * 1000) / 1000;
  const eye = { ...spot.eye };
  let heading = spot.headingDeg;
  switch (k) {
    case '[':
    case '{':
      heading -= NUDGE_DEG * m;
      break;
    case ']':
    case '}':
      heading += NUDGE_DEG * m;
      break;
    case 'a':
      eye.xFt -= NUDGE_FT * m;
      break;
    case 'd':
      eye.xFt += NUDGE_FT * m;
      break;
    case 'w':
      eye.yFt += NUDGE_FT * m;
      break;
    case 's':
      eye.yFt -= NUDGE_FT * m;
      break;
    case 'r':
      eye.zFt += NUDGE_FT * m;
      break;
    case 'f':
      eye.zFt -= NUDGE_FT * m;
      break;
    default:
      return null;
  }
  return { ...spot, eye: { xFt: r(eye.xFt), yFt: r(eye.yFt), zFt: r(eye.zFt) }, headingDeg: r(wrapDeg(heading)) };
}

/** The line to paste into the fixture for a tuned spot. */
export function spotSource(spot: Pick<PanoSpot, 'eye' | 'headingDeg'>): string {
  const { xFt, yFt, zFt } = spot.eye;
  return `eye: { xFt: ${xFt}, yFt: ${yFt}, zFt: ${zFt} }, headingDeg: ${spot.headingDeg},`;
}

/** The box the photo is drawn on: the room plus every spot and camera, grown by padFt. Feet, Design axes. */
export function photoBox(room: { widthFt: number; depthFt: number; ceilingFt: number }, points: PointFt[], padFt = 1): { min: PointFt; max: PointFt } {
  const min = { xFt: 0, yFt: 0, zFt: 0 };
  const max = { xFt: room.widthFt, yFt: room.depthFt, zFt: room.ceilingFt };
  for (const p of points) {
    min.xFt = Math.min(min.xFt, p.xFt);
    min.yFt = Math.min(min.yFt, p.yFt);
    min.zFt = Math.min(min.zFt, p.zFt);
    max.xFt = Math.max(max.xFt, p.xFt);
    max.yFt = Math.max(max.yFt, p.yFt);
    max.zFt = Math.max(max.zFt, p.zFt);
  }
  return {
    min: { xFt: min.xFt - padFt, yFt: min.yFt - padFt, zFt: min.zFt - padFt },
    max: { xFt: max.xFt + padFt, yFt: max.yFt + padFt, zFt: max.zFt + padFt },
  };
}

/** Reads ?panoTune=1 from a query string. */
export function tuneOn(search: string): boolean {
  try {
    return new URLSearchParams(search).get('panoTune') === '1';
  } catch {
    return false;
  }
}
