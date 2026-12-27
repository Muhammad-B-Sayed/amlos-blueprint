// Room geometry for a CR-N300 aimed at a point. Feet, origin at the front-left corner,
// x across the front wall, y from the front wall toward the rear, z up.
// Contract objects (Camera, Target) fit PointFt and SizedTarget as they are.

import { CR_N300, cropPixels, hfovAtZoom, vfovAtZoom, zoomInRange } from './lens';

const RAD = Math.PI / 180;

export type PointFt = { xFt: number; yFt: number; zFt: number };
export type PlanPointFt = { xFt: number; yFt: number };
/** A box. (xFt, yFt, zFt) is its lowest corner; zFt defaults to 0 (the floor), like a KeepOutArea. */
export type BoxFt = { xFt: number; yFt: number; zFt?: number; widthFt: number; depthFt: number; heightFt: number };
export type SizedTarget = PointFt & { widthIn: number; heightIn: number };
export type RoomSize = { widthFt: number; depthFt: number };
export type Mount = 'upright' | 'ceiling';
/** Pixels in the 3840 × 2160 frame. x grows to the right, y grows downward, (0, 0) is top-left. */
export type PixelPoint = { x: number; y: number };
export type PixelRect = { left: number; top: number; right: number; bottom: number };

type Vec = [number, number, number];
const vec = (p: PointFt): Vec => [p.xFt, p.yFt, p.zFt];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: Vec): Vec => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
};
const wrapDeg = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

export function distanceFt(a: PointFt, b: PointFt): number {
  return Math.hypot(a.xFt - b.xFt, a.yFt - b.yFt, a.zFt - b.zFt);
}

export function planDistanceFt(a: PlanPointFt, b: PlanPointFt): number {
  return Math.hypot(a.xFt - b.xFt, a.yFt - b.yFt);
}

/** Centre of a set of points, used as the aim of a framing with several targets. */
export function aimPoint(points: PointFt[]): PointFt {
  if (points.length === 0) throw new Error('aimPoint needs at least one point');
  const n = points.length;
  return {
    xFt: points.reduce((s, p) => s + p.xFt, 0) / n,
    yFt: points.reduce((s, p) => s + p.yFt, 0) / n,
    zFt: points.reduce((s, p) => s + p.zFt, 0) / n,
  };
}

/** Plan direction from one point to another: atan2(dy, dx) in degrees. 0 is +x, 90 is +y (toward the rear). */
export function bearingDeg(from: PlanPointFt, to: PlanPointFt): number {
  return Math.atan2(to.yFt - from.yFt, to.xFt - from.xFt) / RAD;
}

/** A camera's resting direction: toward the room centre in plan. */
export function homeBearingDeg(camera: PlanPointFt, room: RoomSize): number {
  return bearingDeg(camera, { xFt: room.widthFt / 2, yFt: room.depthFt / 2 });
}

/**
 * Pan and tilt from the camera toward the aim. Tilt is up-positive from level.
 * Pan is the plan bearing minus homeBearingDeg, wrapped to -180..180. Pass
 * homeBearingDeg(camera, room) to get pan from the camera's resting direction.
 */
export function panTiltDeg(camera: PointFt, aim: PointFt, homeBearing = 0): { pan: number; tilt: number } {
  const tilt = Math.atan2(aim.zFt - camera.zFt, planDistanceFt(camera, aim)) / RAD;
  return { pan: wrapDeg(bearingDeg(camera, aim) - homeBearing), tilt };
}

export type Reach = { pan: number; tilt: number; zoom: number; panOk: boolean; tiltOk: boolean; zoomOk: boolean; ok: boolean };

/**
 * Whether the CR-N300 can point at the aim and hold the zoom. A ceiling mount hangs upside down,
 * so its tilt range is measured downward (straight down is +90 and in range).
 */
export function reach(camera: PointFt, aim: PointFt, zoom: number, room: RoomSize, mount: Mount = 'upright'): Reach {
  const { pan, tilt } = panTiltDeg(camera, aim, homeBearingDeg(camera, room));
  const mountTilt = mount === 'ceiling' ? -tilt : tilt;
  const panOk = pan >= CR_N300.panMinDeg && pan <= CR_N300.panMaxDeg;
  const tiltOk = mountTilt >= CR_N300.tiltMinDeg && mountTilt <= CR_N300.tiltMaxDeg;
  const zoomOk = zoomInRange(zoom);
  return { pan, tilt, zoom, panOk, tiltOk, zoomOk, ok: panOk && tiltOk && zoomOk };
}

// Camera axes for an aim with no roll: forward, right and up.
// The room's axes (x right on the plan, y toward the rear, z up) are left-handed, so the
// camera's right is up × forward, not forward × up. Standing at the rear wall looking at the
// front wall, a larger x is on the camera's right, as it is on the plan.
function axes(camera: PointFt, aim: PointFt) {
  const f = norm(sub(vec(aim), vec(camera)));
  let r = cross([0, 0, 1], f);
  // Looking straight down (or up): keep +x on the right, so the front wall is at the top, like the plan.
  if (Math.hypot(...r) < 1e-9) r = [1, 0, 0];
  r = norm(r);
  return { f, r, u: cross(f, r) };
}

/** A direction in Design axes: [x across, y toward the rear, z up]. */
export type Vec3 = [number, number, number];
export type CameraBasis = { forward: Vec3; right: Vec3; up: Vec3 };

/**
 * The camera's own axes for an aim, in Design axes, the same ones projectPx uses: forward toward
 * the aim, right, and up, with no roll. Looking straight down keeps +x on the right.
 */
export function cameraBasis(camera: PointFt, aim: PointFt): CameraBasis {
  const { f, r, u } = axes(camera, aim);
  return { forward: f, right: r, up: u };
}

/**
 * The inverse of projectPx: the point that lands on pixel px and lies depthFt in front of the
 * camera, measured along its forward axis (not along the ray). Pixels outside the frame are fine.
 */
export function unprojectPx(camera: PointFt, aim: PointFt, zoom: number, px: PixelPoint, depthFt: number): PointFt {
  const { f, r, u } = axes(camera, aim);
  const tx = Math.tan((hfovAtZoom(zoom) / 2) * RAD);
  const ty = Math.tan((vfovAtZoom(zoom) / 2) * RAD);
  const W = CR_N300.widthPx;
  const H = CR_N300.heightPx;
  const xn = ((px.x - W / 2) / (W / 2)) * tx;
  const yn = (-(px.y - H / 2) / (H / 2)) * ty;
  const at = (i: 0 | 1 | 2) => depthFt * (f[i] + xn * r[i] + yn * u[i]);
  return { xFt: camera.xFt + at(0), yFt: camera.yFt + at(1), zFt: camera.zFt + at(2) };
}

const NEAR = 1e-3;

function makeProjector(camera: PointFt, aim: PointFt, zoom: number) {
  const { f, r, u } = axes(camera, aim);
  const c = vec(camera);
  const tx = Math.tan((hfovAtZoom(zoom) / 2) * RAD);
  const ty = Math.tan((vfovAtZoom(zoom) / 2) * RAD);
  const W = CR_N300.widthPx;
  const H = CR_N300.heightPx;
  const toCam = (p: Vec) => {
    const d = sub(p, c);
    return { x: dot(d, r), y: dot(d, u), z: dot(d, f) };
  };
  const toPx = (q: { x: number; y: number; z: number }): PixelPoint => ({
    x: W / 2 + (q.x / q.z / tx) * (W / 2),
    y: H / 2 - (q.y / q.z / ty) * (H / 2),
  });
  return { toCam, toPx };
}

/** Where a point lands in the frame, in pixels, or null if it is behind the camera. May fall outside 0..3840. */
export function projectPx(camera: PointFt, aim: PointFt, zoom: number, point: PointFt): PixelPoint | null {
  const { toCam, toPx } = makeProjector(camera, aim, zoom);
  const q = toCam(vec(point));
  return q.z <= NEAR ? null : toPx(q);
}

export const FULL_FRAME: PixelRect = { left: 0, top: 0, right: CR_N300.widthPx, bottom: CR_N300.heightPx };

export function pointInRect(p: PixelPoint, rect: PixelRect): boolean {
  return p.x >= rect.left && p.x <= rect.right && p.y >= rect.top && p.y <= rect.bottom;
}

/** Whether a point is inside the camera's frame for this aim and zoom. */
export function pointInFrame(camera: PointFt, aim: PointFt, zoom: number, point: PointFt): boolean {
  const p = projectPx(camera, aim, zoom, point);
  return p !== null && pointInRect(p, FULL_FRAME);
}

export function boxCorners(box: BoxFt): PointFt[] {
  const z0 = box.zFt ?? 0;
  const out: PointFt[] = [];
  for (const x of [box.xFt, box.xFt + box.widthFt])
    for (const y of [box.yFt, box.yFt + box.depthFt])
      for (const z of [z0, z0 + box.heightFt]) out.push({ xFt: x, yFt: y, zFt: z });
  return out;
}

// The box's outline in the image: its edges clipped at the camera plane, then projected.
function boxOutlinePx(camera: PointFt, aim: PointFt, zoom: number, box: BoxFt): PixelPoint[] {
  const { toCam, toPx } = makeProjector(camera, aim, zoom);
  const cs = boxCorners(box).map((p) => toCam(vec(p)));
  const pts: PixelPoint[] = [];
  for (const q of cs) if (q.z > NEAR) pts.push(toPx(q));
  for (let i = 0; i < 8; i++)
    for (let j = i + 1; j < 8; j++) {
      if (((i ^ j) & ((i ^ j) - 1)) !== 0) continue; // only the 12 edges (corners differing in one axis)
      const a = cs[i];
      const b = cs[j];
      if ((a.z > NEAR) === (b.z > NEAR)) continue;
      const t = (NEAR - a.z) / (b.z - a.z);
      pts.push(toPx({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), z: NEAR }));
    }
  return hull(pts);
}

function hull(points: PixelPoint[]): PixelPoint[] {
  const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const turn = (o: PixelPoint, a: PixelPoint, b: PixelPoint) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: PixelPoint[] = [];
  for (const q of p) {
    while (lower.length >= 2 && turn(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: PixelPoint[] = [];
  for (const q of [...p].reverse()) {
    while (upper.length >= 2 && turn(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

// Separating-axis test between a convex polygon and an axis-aligned rectangle.
function polygonTouchesRect(poly: PixelPoint[], rect: PixelRect): boolean {
  if (poly.length === 0) return false;
  const xs = poly.map((p) => p.x);
  const ys = poly.map((p) => p.y);
  if (Math.max(...xs) < rect.left || Math.min(...xs) > rect.right) return false;
  if (Math.max(...ys) < rect.top || Math.min(...ys) > rect.bottom) return false;
  const rc: PixelPoint[] = [
    { x: rect.left, y: rect.top },
    { x: rect.right, y: rect.top },
    { x: rect.right, y: rect.bottom },
    { x: rect.left, y: rect.bottom },
  ];
  for (let i = 0; i < poly.length && poly.length >= 3; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const n = { x: b.y - a.y, y: a.x - b.x };
    const proj = (q: PixelPoint) => n.x * q.x + n.y * q.y;
    const pp = poly.map(proj);
    const rp = rc.map(proj);
    if (Math.max(...pp) < Math.min(...rp) || Math.max(...rp) < Math.min(...pp)) return false;
  }
  return true;
}

/**
 * Whether any part of a 3D box shows inside a pixel rectangle of the frame (a crop).
 * Ignores walls and anything else that might hide it.
 */
export function boxTouchesRect(camera: PointFt, aim: PointFt, zoom: number, box: BoxFt, rect: PixelRect): boolean {
  return polygonTouchesRect(boxOutlinePx(camera, aim, zoom, box), rect);
}

/** How much of a box is in the camera's frame: 'all', 'part' or 'none'. */
export function boxInFrame(camera: PointFt, aim: PointFt, zoom: number, box: BoxFt): 'all' | 'part' | 'none' {
  if (boxCorners(box).every((c) => pointInFrame(camera, aim, zoom, c))) return 'all';
  return boxTouchesRect(camera, aim, zoom, box, FULL_FRAME) ? 'part' : 'none';
}

/** Pixels (of 3840) across a target's width when the camera is at this zoom. */
export function targetPixels(camera: PointFt, zoom: number, target: SizedTarget): number {
  return cropPixels(distanceFt(camera, target), hfovAtZoom(zoom), target.widthIn);
}

/** Pixels of letter height for writing on a board. Default writing is 1.5 inches. */
export function letterPixels(camera: PointFt, zoom: number, board: PointFt, textHeightIn = 1.5): number {
  return cropPixels(distanceFt(camera, board), hfovAtZoom(zoom), textHeightIn);
}

/**
 * The pixel rectangle a target takes in the frame, centred where it projects,
 * sized by its width and height, grown by margin (0.1 = 10% bigger). Null if behind the camera.
 * It can reach past the frame edges; check it with rectInsideFrame.
 */
export function targetRectPx(camera: PointFt, aim: PointFt, zoom: number, target: SizedTarget, margin = 0): PixelRect | null {
  const c = projectPx(camera, aim, zoom, target);
  if (!c) return null;
  const pxPerIn = cropPixels(distanceFt(camera, target), hfovAtZoom(zoom), 1);
  const hw = (target.widthIn * pxPerIn * (1 + margin)) / 2;
  const hh = (target.heightIn * pxPerIn * (1 + margin)) / 2;
  return { left: c.x - hw, top: c.y - hh, right: c.x + hw, bottom: c.y + hh };
}

export function rectInsideFrame(rect: PixelRect): boolean {
  return rect.left >= 0 && rect.top >= 0 && rect.right <= CR_N300.widthPx && rect.bottom <= CR_N300.heightPx;
}

export function clampRectToFrame(rect: PixelRect): PixelRect {
  const cx = (v: number) => Math.min(CR_N300.widthPx, Math.max(0, v));
  const cy = (v: number) => Math.min(CR_N300.heightPx, Math.max(0, v));
  return { left: cx(rect.left), top: cy(rect.top), right: cx(rect.right), bottom: cy(rect.bottom) };
}

export type ViewCone = { bearingDeg: number; halfAngleDeg: number; apex: PlanPointFt; left: PlanPointFt; right: PlanPointFt };

/**
 * A top-down view cone for drawing: apex at the camera, centre line toward the aim, edges at
 * bearing ± half the horizontal angle, lengthFt long (default: plan distance to the aim).
 * left/right are the edges at lower/higher bearing.
 */
export function viewCone(camera: PlanPointFt, aim: PlanPointFt, zoom: number, lengthFt?: number): ViewCone {
  const b = bearingDeg(camera, aim);
  const half = hfovAtZoom(zoom) / 2;
  const len = lengthFt ?? planDistanceFt(camera, aim);
  const edge = (deg: number): PlanPointFt => {
    const l = len / Math.cos(half * RAD);
    return { xFt: camera.xFt + l * Math.cos(deg * RAD), yFt: camera.yFt + l * Math.sin(deg * RAD) };
  };
  return { bearingDeg: b, halfAngleDeg: half, apex: { xFt: camera.xFt, yFt: camera.yFt }, left: edge(b - half), right: edge(b + half) };
}

/**
 * Projects a 3D line segment into frame pixels, clipping at the camera plane when one end lies
 * behind the camera. Returns null when both ends are behind the camera. Pixels may fall outside 0..3840.
 */
export function projectSegmentPx(
  camera: PointFt,
  aim: PointFt,
  zoom: number,
  a: PointFt,
  b: PointFt,
): [PixelPoint, PixelPoint] | null {
  const { toCam, toPx } = makeProjector(camera, aim, zoom);
  let qa = toCam(vec(a));
  let qb = toCam(vec(b));
  if (qa.z <= NEAR && qb.z <= NEAR) return null;
  if (qa.z <= NEAR) {
    const t = (NEAR - qa.z) / (qb.z - qa.z);
    qa = { x: qa.x + t * (qb.x - qa.x), y: qa.y + t * (qb.y - qa.y), z: NEAR };
  } else if (qb.z <= NEAR) {
    const t = (NEAR - qb.z) / (qa.z - qb.z);
    qb = { x: qb.x + t * (qa.x - qb.x), y: qb.y + t * (qa.y - qb.y), z: NEAR };
  }
  return [toPx(qa), toPx(qb)];
}

/**
 * Projects a 3D polygon into frame pixels, clipping edges against the camera near plane.
 * Returns an empty array when the polygon lies wholly behind the camera. Pixels may fall outside 0..3840.
 */
export function projectPolygonPx(camera: PointFt, aim: PointFt, zoom: number, points: PointFt[]): PixelPoint[] {
  if (points.length < 3) return [];
  const { toCam, toPx } = makeProjector(camera, aim, zoom);
  const camPts = points.map((p) => toCam(vec(p)));
  const clipped: { x: number; y: number; z: number }[] = [];
  for (let i = 0; i < camPts.length; i++) {
    const a = camPts[i];
    const b = camPts[(i + 1) % camPts.length];
    const aIn = a.z > NEAR;
    const bIn = b.z > NEAR;
    if (aIn) clipped.push(a);
    if (aIn !== bIn) {
      const t = (NEAR - a.z) / (b.z - a.z);
      clipped.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), z: NEAR });
    }
  }
  return clipped.length >= 3 ? clipped.map(toPx) : [];
}

/**
 * The projected convex-hull outline of a 3D box in frame pixels, with edges clipped at the camera plane.
 * Empty when the whole box is behind the camera. Pixels may fall outside 0..3840.
 */
export function boxHullPx(camera: PointFt, aim: PointFt, zoom: number, box: BoxFt): PixelPoint[] {
  return boxOutlinePx(camera, aim, zoom, box);
}
