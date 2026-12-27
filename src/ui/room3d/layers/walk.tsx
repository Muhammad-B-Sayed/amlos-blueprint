// Walk and Camera views (replaces the built-in 'views' layer). Moves the eye when the view changes:
// Overview orbits the room, Walk stands in the room like a street-view walk (drag to look, click
// the floor to step, arrow keys turn and step, named spots, eye height, a small floor plan), Camera
// sits in a camera with its exact frame (cameraPose from views.ts, unchanged) plus previous / next.
// In Overview and Walk a small inset shows what the selected camera frames: a second render of the
// same scene into a scissor rectangle, drawn only when the main picture is drawn.
import * as THREE from 'three';
import { useEffect, useReducer, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { PointFt, Vec3 } from '../../../optics';
import type { Layer, LayerCtx, LayerDef, LayerPanelProps, RoomPointer, RoomScene, UiState, ViewPose } from '../RoomScene';
import { clearGroup } from '../RoomScene';
import { dirToThree, toThree } from '../coords';
import { overlaysOn } from '../show';
import { segmentBox } from '../sight';
import type { CameraPose, CropWindow, Quad, RoomModel, WalkSpot } from '../types';
import { EYE_FT, STATUS_COLOR } from '../types';
import { CONVOCATION_HALL, bayOf, hallPoint } from '../venue';
// The hall drawing's own plan (raised tiers, doors, aisles), so Walk climbs the tiers the drawing shows.
import { balconyDepthAt, doorPlaces, forkEnds, inTiers, tierFloorFt, tierRowAt, toPlan as hallPlanPoint } from '../looks/hallPlan';
import { cameraPose, overviewPose, viewCamera } from './views';
import './walk.css';

// Room3D and older code import these from views.ts; they stay there and are re-exported here.
export { cameraPose, overviewPose, viewCamera, walkSpot, walkPose } from './views';

// ---------- pure helpers (tested in walk.test.ts) ----------

export const WALK_FOV_DEG = 62;
/** The eye keeps at least this far from every wall. */
export const WALL_GAP_FT = 1;
/** The eye keeps this far outside furniture footprints. */
export const FURNITURE_GAP_FT = 0.5;
/** Lowest eye height on the slider. */
export const EYE_MIN_FT = 2;
/** One arrow-key step and one arrow-key turn. */
export const STEP_FT = 2;
export const TURN_DEG = 20;

type PlanPt = { xFt: number; yFt: number };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round1 = (v: number) => Math.round(v * 10) / 10;

/** The eye height range for a room: 2 ft up to just under the ceiling. */
export function eyeRange(model: RoomModel): { min: number; max: number } {
  return { min: EYE_MIN_FT, max: Math.max(EYE_MIN_FT + 0.5, round1(model.shell.ceilingFt - 0.3)) };
}

/** Footprints the eye may not stand in: every solid but Keep-out areas, grown by the furniture gap. */
function footprints(model: RoomModel, gap = FURNITURE_GAP_FT) {
  return model.solids
    .filter((s) => s.kind !== 'keep-out')
    .map((s) => ({ x0: s.bounds.xFt - gap, x1: s.bounds.xFt + s.bounds.widthFt + gap, y0: s.bounds.yFt - gap, y1: s.bounds.yFt + s.bounds.depthFt + gap }));
}

/**
 * Where the eye lands when the person asks for plan point p: inside the room, at least 1 ft from the
 * walls, and outside every furniture footprint (pushed out the shortest way). Null if no free floor is near.
 */
export function freeSpot(model: RoomModel, p: PlanPt): PlanPt | null {
  const { widthFt: W, depthFt: D } = model.shell;
  const lo = WALL_GAP_FT;
  return freeSpotIn(footprints(model), (q) => ({ xFt: clamp(q.xFt, lo, Math.max(lo, W - lo)), yFt: clamp(q.yFt, lo, Math.max(lo, D - lo)) }), p);
}

type Footprint = ReturnType<typeof footprints>[number];

/** freeSpot inside any walkable area: `keep` moves a plan point into the area, `boxes` are the footprints to stay out of. */
function freeSpotIn(boxes: Footprint[], keep: (p: PlanPt) => PlanPt, p: PlanPt): PlanPt | null {
  const fx = (x: number, y: number) => keep({ xFt: x, yFt: y });
  const hit = (x: number, y: number) => boxes.find((b) => x > b.x0 + 1e-9 && x < b.x1 - 1e-9 && y > b.y0 + 1e-9 && y < b.y1 - 1e-9);
  let { xFt: x, yFt: y } = fx(p.xFt, p.yFt);
  for (let i = 0; i < 8; i++) {
    const b = hit(x, y);
    if (!b) return { xFt: x, yFt: y };
    // Out the nearest side that is still inside the room.
    const exits = [
      { d: x - b.x0, x: b.x0, y },
      { d: b.x1 - x, x: b.x1, y },
      { d: y - b.y0, x, y: b.y0 },
      { d: b.y1 - y, x, y: b.y1 },
    ]
      .map((e) => {
        const q = fx(e.x, e.y);
        return { ...e, x: q.xFt, y: q.yFt };
      })
      .filter((e) => !hit(e.x, e.y))
      .sort((a, b2) => a.d - b2.d);
    if (exits.length) return { xFt: exits[0].x, yFt: exits[0].y };
    const all = [
      { d: x - b.x0, x: b.x0, y },
      { d: b.x1 - x, x: b.x1, y },
      { d: y - b.y0, x, y: b.y0 },
      { d: b.y1 - y, x, y: b.y1 },
    ].sort((a, b2) => a.d - b2.d)[0];
    ({ xFt: x, yFt: y } = fx(all.x, all.y));
  }
  // Crowded: search rings around p for free floor.
  for (let r = 0.5; r <= 12; r += 0.5)
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const c = fx(p.xFt + Math.cos(a) * r, p.yFt + Math.sin(a) * r);
      if (!hit(c.xFt, c.yFt)) return c;
    }
  return null;
}

/** What Walk looks at by default: the first thing a camera frames in this Scene that is not on a wall, else the room's middle. */
export function mainLookPoint(model: RoomModel): PointFt {
  for (const c of model.crops) {
    const s = model.solids.find((x) => x.id === c.targetId && x.from === 'target' && x.kind !== 'board');
    if (s) return { xFt: s.bounds.xFt + s.bounds.widthFt / 2, yFt: s.bounds.yFt + s.bounds.depthFt / 2, zFt: s.bounds.zFt + s.bounds.heightFt + 0.3 };
  }
  const { widthFt: W, depthFt: D } = model.shell;
  return { xFt: W / 2, yFt: D / 2, zFt: 3 };
}

/**
 * The Walk spots: the model's, with the door and the back of the room turned toward the main subject.
 * The back of the room steps aside when a camera hangs right above it, so that camera's lines and
 * cone do not run through the middle of the view.
 */
export function walkSpots(model: RoomModel): WalkSpot[] {
  const look = mainLookPoint(model);
  return model.spots.map((s) => {
    if (s.kind === 'door') return { ...s, lookAt: look };
    if (s.kind !== 'room') return s;
    const near = (x: number, y: number) => model.cameras.some((c) => Math.hypot(c.position.xFt - x, c.position.yFt - y) < 2.5);
    for (const dx of [0, -3, 3, -5, 5]) {
      const p = freeSpot(model, { xFt: s.eye.xFt + dx, yFt: s.eye.yFt });
      if (p && !near(p.xFt, p.yFt)) return { ...s, eye: { ...s.eye, ...p }, lookAt: look };
    }
    return { ...s, lookAt: look };
  });
}

/** How far the eye at `eye` sees toward `to` before a solid blocks it (the target's own solid does not count). */
function clearRun(model: RoomModel, eye: PointFt, to: PointFt): number {
  let t = 1;
  for (const s of model.solids) {
    if (s.kind === 'keep-out') continue;
    const b = s.bounds;
    const holdsTo = to.xFt >= b.xFt && to.xFt <= b.xFt + b.widthFt && to.yFt >= b.yFt && to.yFt <= b.yFt + b.depthFt && to.zFt >= b.zFt - 0.5 && to.zFt <= b.zFt + b.heightFt + 0.5;
    if (holdsTo) continue;
    const h = segmentBox(eye, to, { xFt: b.xFt, yFt: b.yFt, zFt: b.zFt, widthFt: b.widthFt, depthFt: b.depthFt, heightFt: b.heightFt });
    if (h) t = Math.min(t, h.t);
  }
  return t;
}

/**
 * The spot Walk opens on: a door or the back of the room, whichever sees the main subject with
 * nothing in the way (a door first when both do). Never a spot with furniture in your face.
 */
export function startSpot(model: RoomModel): WalkSpot | undefined {
  const spots = walkSpots(model);
  const candidates = spots.filter((s) => s.kind === 'door' || s.kind === 'room');
  let best: { s: WalkSpot; score: number } | null = null;
  for (const [i, s] of candidates.entries()) {
    const t = clearRun(model, s.eye, s.lookAt);
    const score = (t < 1 ? 100 + (1 - t) * 50 : 0) + i * 0.01;
    if (!best || score < best.score) best = { s, score };
  }
  return best?.s ?? spots[0];
}

/** Turns a look direction about the vertical. Positive degrees turn left (as seen by the walker). */
export function turnDir(dir: Vec3, deg: number): Vec3 {
  const a = (deg * Math.PI) / 180;
  const [dx, dy, dz] = dir;
  // The room's axes are left-handed seen from above: facing +y, your left is +x.
  return [dx * Math.cos(a) + dy * Math.sin(a), -dx * Math.sin(a) + dy * Math.cos(a), dz];
}

/** One step along the plan heading of `dir` (pitch ignored), landing on free floor. */
export function stepFrom(model: RoomModel, eye: PointFt, dir: Vec3, ft: number): PointFt {
  const l = Math.hypot(dir[0], dir[1]);
  if (l < 1e-6) return eye;
  const p = freeSpot(model, { xFt: eye.xFt + (dir[0] / l) * ft, yFt: eye.yFt + (dir[1] / l) * ft });
  return p ? { ...p, zFt: eye.zFt } : eye;
}

/** The camera before or after `id` in the model's order, wrapping round. */
export function cycleCamera(model: RoomModel, id: string | null, step: 1 | -1): string | null {
  const n = model.cameras.length;
  if (!n) return null;
  const at = model.cameras.findIndex((c) => c.id === id);
  return model.cameras[(((at < 0 ? 0 : at + step) % n) + n) % n].id;
}

/** The camera the inset shows: the selected camera, else the current camera. */
export function insetCamera(model: RoomModel, ui: Pick<UiState, 'selectedId' | 'cameraId'>): CameraPose | undefined {
  return model.cameras.find((c) => c.id === ui.selectedId) ?? viewCamera(model, ui.cameraId);
}

export function zoomText(pose: CameraPose): string {
  return `${round1(pose.zoom)}x`;
}

/** "Camera B, 12x", with a plain note when the camera frames nothing in this Mode. */
export function insetTitle(pose: CameraPose, sceneLabel: string): string {
  return pose.aim ? `${pose.label}, ${zoomText(pose)}` : `${pose.label}, frames nothing in ${sceneLabel}`;
}

/** A three.js camera with exactly the optics' frame: same position, basis, vertical angle and aspect. */
export function poseCamera(pose: CameraPose, cam = new THREE.PerspectiveCamera()): THREE.PerspectiveCamera {
  const r = new THREE.Vector3(...dirToThree(pose.basis.right));
  const u = new THREE.Vector3(...dirToThree(pose.basis.up));
  const f = new THREE.Vector3(...dirToThree(pose.basis.forward)).negate();
  cam.position.set(...toThree(pose.position));
  cam.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, f));
  cam.fov = pose.vfovDeg;
  cam.aspect = pose.aspect;
  cam.near = 0.05;
  cam.far = 500;
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld(true);
  return cam;
}

// ---------- the hall (venue mode) ----------
//
// With a venue (venue.ts) the eye walks the hall's real floors instead of the box: the round main
// floor (the bowl), the stage platform, which you step up onto across its lip, and the two balconies,
// raked from front to back. ui.eyeFt is then the eye's height above the floor you stand on, so
// Sitting and Standing keep you on a balcony. A plain room behaves exactly as before (floor 0).
// Pure functions on plain numbers; every size comes from CONVOCATION_HALL.

export type HallLevel = 'floor' | 'stage' | 'first' | 'second';
type Balcony = (typeof CONVOCATION_HALL.balconies)[number];
const HALL = CONVOCATION_HALL;
const HALL_LEVELS: HallLevel[] = ['floor', 'stage', 'first', 'second'];
export const HALL_LEVEL_NAME: Record<HallLevel, string> = { floor: 'main floor', stage: 'stage', first: 'first balcony', second: 'second balcony' };
/** One arrow-key step in the hall, where 2 ft steps take a minute to cross the floor. */
export const HALL_STEP_FT = 6;
/** The eye keeps this far inside the bowl wall, behind a balcony rail and short of the organ console. */
export const HALL_GAP_FT = 1.5;
/** Overview may pull back this far in the hall (RoomScene's orbit limit, 120 ft, is for rooms). */
export const HALL_ORBIT_MAX_FT = 260;
const RAD = Math.PI / 180;

/** True when the Walk layer should treat the room as the drawn hall. */
export function isHall(venue: LayerCtx['venue']): boolean {
  return venue?.id === HALL.id;
}

/** A plan point as distances from the hall's centre: `a` along the axis toward the stage, `s` across it, `r` from the centre. */
export function hallAxes(p: PlanPt): { a: number; s: number; r: number } {
  const dx = p.xFt - HALL.center.xFt;
  const dy = p.yFt - HALL.center.yFt;
  const ux = Math.cos(HALL.stageDeg * RAD);
  const uy = Math.sin(HALL.stageDeg * RAD);
  return { a: dx * ux + dy * uy, s: -dx * uy + dy * ux, r: Math.hypot(dx, dy) };
}

function fromAxes(a: number, s: number): PlanPt {
  const ux = Math.cos(HALL.stageDeg * RAD);
  const uy = Math.sin(HALL.stageDeg * RAD);
  return { xFt: HALL.center.xFt + a * ux - s * uy, yFt: HALL.center.yFt + a * uy + s * ux };
}

/**
 * The stage's front edge: a circular arc through the lip on the axis and the two tips of the stage's
 * chord, which sit on the bowl wall. `k` is the arc's centre along the axis.
 */
export function stageLip(): { k: number; radiusFt: number; tipA: number; halfChordFt: number } {
  const R = HALL.bowlRadiusFt;
  const half = HALL.stage.chordFt / 2;
  const lip = HALL.stage.lipFromCentreFt;
  const tipA = Math.sqrt(Math.max(0, R * R - half * half));
  const k = (half * half + tipA * tipA - lip * lip) / (2 * Math.max(1e-6, tipA - lip));
  return { k, radiusFt: k - lip, tipA, halfChordFt: half };
}

/** On the stage platform (inside the lip arc and the bowl). */
export function onStage(p: PlanPt): boolean {
  const { a, s, r } = hallAxes(p);
  const lip = stageLip();
  return r < HALL.bowlRadiusFt && Math.hypot(a - lip.k, s) < lip.radiusFt;
}

/** How far up the stage the eye may walk: to the organ console, short of the choir tiers behind it. */
const stageLimitA = () => HALL.stage.lipFromCentreFt + HALL.stage.console.frontFromLipFt - HALL_GAP_FT;

const balconyOf = (level: 'first' | 'second'): Balcony => HALL.balconies.find((b) => b.id === level)!;
const planAngle = (p: PlanPt) => Math.atan2(p.yFt - HALL.center.yFt, p.xFt - HALL.center.xFt) / RAD;

/** True when a plan point is over a balcony's deck (front rail to rear wall), outside the organ bay. */
function overBalcony(level: 'first' | 'second', p: PlanPt, slackFt = 0): boolean {
  const b = balconyOf(level);
  const r = hallAxes(p).r;
  const bay = bayOf(planAngle(p));
  // A faceted front is straight between the piers, so its rail is further out than its radius off the bay's centreline.
  return bay !== 0 && balconyDepthAt(b, p, bay) >= b.frontRadiusFt - slackFt && r <= b.rearRadiusFt + slackFt;
}

/** The floor's height under a plan point on a level. Balcony decks rise in a straight rake from the rail to the rear. */
export function hallFloorFt(level: HallLevel, p: PlanPt): number {
  if (level === 'floor') return mainFloorFt(p);
  if (level === 'stage') return HALL.stage.platformFt;
  const b = balconyOf(level);
  const f = clamp((hallAxes(p).r - b.frontRadiusFt) / (b.rearRadiusFt - b.frontRadiusFt), 0, 1);
  return b.deckFrontFt + (b.deckRearFt - b.deckFrontFt) * f;
}

/** The main floor's height: flat in the middle, then the drawing's raised tiers rising row by row toward the wall. */
export function mainFloorFt(p: PlanPt): number {
  return inTiers(p) ? tierFloorFt(Math.max(0, tierRowAt(hallAxes(p).r))) : 0;
}

/** The level a point at height zFt stands on: the highest floor under it that is not above it. */
export function hallLevelAt(p: PointFt): HallLevel {
  for (const level of ['second', 'first'] as const) if (overBalcony(level, p, 0.6) && hallFloorFt(level, p) <= p.zFt + 0.01) return level;
  return onStage(p) && p.zFt >= HALL.stage.platformFt ? 'stage' : 'floor';
}

/** Moves a plan point onto the main floor or the stage: inside the bowl, and on the stage short of the console. */
function groundKeep(p: PlanPt): PlanPt {
  let { a, s, r } = hallAxes(p);
  const R = HALL.bowlRadiusFt - HALL_GAP_FT;
  if (r > R) {
    a *= R / r;
    s *= R / r;
  }
  const lim = stageLimitA();
  if (a > lim && onStage(fromAxes(a, s))) a = lim;
  return fromAxes(a, s);
}

/** Moves a plan point onto a balcony's deck: behind the rail, before the rear wall, outside the organ bay. */
function balconyKeep(level: 'first' | 'second', p: PlanPt): PlanPt {
  const b = balconyOf(level);
  const r = clamp(hallAxes(p).r, b.frontRadiusFt + HALL_GAP_FT, b.rearRadiusFt - HALL_GAP_FT);
  let ang = planAngle(p);
  if (bayOf(ang) === 0) {
    const off = ((((ang - HALL.stageDeg) % 360) + 540) % 360) - 180; // -180..180 from the axis
    ang = HALL.stageDeg + Math.sign(off || 1) * (HALL.bayDeg / 2 + 0.5);
  }
  const q = hallPoint(r, ang);
  return { xFt: q.xFt, yFt: q.yFt };
}

export type HallStand = { p: PlanPt; level: HallLevel };

/**
 * Where the eye lands in the hall for plan point p. On a balcony it stays on that balcony (clamped to
 * the deck) when `stay` is set or p is over the deck; otherwise it lands on the main floor or the
 * stage, whichever p is over, out of furniture footprints. The stage lip is a step up, not a wall.
 */
export function hallStand(model: RoomModel, p: PlanPt, from: HallLevel, stay = false): HallStand | null {
  if ((from === 'first' || from === 'second') && (stay || overBalcony(from, p))) return { p: balconyKeep(from, p), level: from };
  const q = freeSpotIn(footprints(model), groundKeep, p);
  if (!q) return null;
  return { p: q, level: onStage(q) ? 'stage' : 'floor' };
}

/** Where a click lands in the hall: the first floor surface the ray meets (a balcony deck, the stage or the main floor). */
export function hallLanding(model: RoomModel, ray: { origin: PointFt; dir: Vec3 }): HallStand | null {
  const { origin: o, dir } = ray;
  if (dir[2] > -1e-3) return null;
  let best: { t: number; level: HallLevel; p: PlanPt } | null = null;
  for (const level of HALL_LEVELS) {
    let z = level === 'first' || level === 'second' ? balconyOf(level).deckFrontFt : level === 'stage' ? HALL.stage.platformFt : 0;
    let hit: { t: number; p: PlanPt } | null = null;
    for (let i = 0; i < 4; i++) {
      const t = (z - o.zFt) / dir[2];
      if (t <= 0) {
        hit = null;
        break;
      }
      hit = { t, p: { xFt: o.xFt + dir[0] * t, yFt: o.yFt + dir[1] * t } };
      z = hallFloorFt(level, hit.p); // a raked deck or the tiers: meet the floor where it is, a few passes
    }
    if (!hit) continue;
    const on = level === 'floor' ? hallAxes(hit.p).r < HALL.bowlRadiusFt && !onStage(hit.p) : level === 'stage' ? onStage(hit.p) : overBalcony(level, hit.p);
    if (on && (!best || hit.t < best.t)) best = { ...hit, level };
  }
  if (!best) return null;
  return hallStand(model, best.p, best.level, best.level === 'first' || best.level === 'second');
}

/** The eye height range above a floor at floorFt: 2 ft up to just under the ceiling. */
function eyeRangeAbove(model: RoomModel, floorFt: number): { min: number; max: number } {
  return { min: EYE_MIN_FT, max: Math.max(EYE_MIN_FT + 0.5, round1(model.shell.ceilingFt - 0.3 - floorFt)) };
}

/**
 * The hall's Walk spots: the main doors, the centre aisle half way back, the lectern on the stage,
 * the front row of each balcony, then each camera. Eyes are at standing height above each spot's floor.
 */
export function hallSpots(model: RoomModel): WalkSpot[] {
  const eye = EYE_FT.standing;
  const R = HALL.bowlRadiusFt;
  const lip = HALL.stage.lipFromCentreFt;
  const rear = HALL.stageDeg + 180;
  const lecturer = model.solids.find((s) => s.kind === 'person' && onStage({ xFt: s.bounds.xFt + s.bounds.widthFt / 2, yFt: s.bounds.yFt + s.bounds.depthFt / 2 }));
  const lecturerAt = lecturer ? hallAxes({ xFt: lecturer.bounds.xFt + lecturer.bounds.widthFt / 2, yFt: lecturer.bounds.yFt + lecturer.bounds.depthFt / 2 }) : { a: lip + 4, s: 0 };
  const stageLook: PointFt = { ...fromAxes(lecturerAt.a, lecturerAt.s), zFt: HALL.stage.platformFt + eye };
  const at = (p: PlanPt, zFt: number): PointFt => ({ xFt: round1(p.xFt), yFt: round1(p.yFt), zFt: round1(zFt) });
  const ground = (p: PlanPt) => hallStand(model, p, 'floor')?.p ?? p;
  const spots: WalkSpot[] = [];
  const onFloor = (p: PlanPt) => at(p, mainFloorFt(p) + eye);
  // The main doors: where the drawing's entrance tunnel from the rear lobby opens onto the main floor, 3 ft in.
  const tunnel = doorPlaces().find((d) => d.kind === 'vomitory');
  const t0 = tunnel ? hallAxes(tunnel.center) : null;
  const doorAt = t0 ? fromAxes(t0.a * (1 - 3 / t0.r), t0.s * (1 - 3 / t0.r)) : fromAxes(-(R - 2.5), 0);
  spots.push({ id: 'door:main', label: 'Main doors', kind: 'door', eye: onFloor(ground(doorAt)), lookAt: stageLook });
  // Half way from the stage lip to the back of the bowl, in the aisle. Behind the centre the drawing's
  // centre aisle forks round block B, so the spot is on the fork at that depth.
  const half = (lip - R) / 2;
  const fork = hallAxes(hallPlanPoint(forkEnds()[1])); // the fork runs from the hall's centre to here
  const aisleAt = fork.a < half ? fromAxes(half, (fork.s * half) / fork.a) : fromAxes(half, 0);
  spots.push({ id: 'room:aisle', label: 'Centre aisle, half way back', kind: 'room', eye: onFloor(ground(aisleAt)), lookAt: stageLook });
  // Beside and just behind the lecturer, toward the axis, looking out at the hall.
  const side = lecturerAt.s === 0 ? 3 : -Math.sign(lecturerAt.s) * 3;
  const lectern = ground(fromAxes(Math.min(stageLimitA(), lecturerAt.a + 1.5), lecturerAt.s + side));
  const first = balconyOf('first');
  spots.push({
    id: 'stage:lectern',
    label: 'Lectern',
    kind: 'target',
    eye: at(lectern, HALL.stage.platformFt + eye),
    lookAt: { ...hallPoint(first.frontRadiusFt, rear), zFt: first.deckFrontFt + eye },
    ...(lecturer ? { subjectId: lecturer.id } : {}),
  });
  for (const level of ['first', 'second'] as const) {
    const b = balconyOf(level);
    // The front row, a few degrees off the axis so a camera on the rail is not in the middle of the view.
    const p = hallPoint(b.frontRadiusFt + 2.5, rear + 6);
    spots.push({ id: `balcony:${level}`, label: `${level === 'first' ? 'First' : 'Second'} balcony, front row`, kind: 'room', eye: at(p, hallFloorFt(level, p) + eye), lookAt: stageLook });
  }
  for (const s of model.spots) if (s.kind === 'camera') spots.push(s);
  return spots;
}

/** The spot Walk opens on in the hall: the centre aisle, which sees the stage and both balconies. */
export function hallStartSpot(model: RoomModel): WalkSpot | undefined {
  const spots = hallSpots(model);
  return spots.find((s) => s.id === 'room:aisle') ?? spots[0];
}

// ---------- the layer ----------

const v3 = (p: PointFt) => new THREE.Vector3(...toThree(p));

function quadEdges(q: Quad): THREE.Vector3[] {
  const p = q.map(v3);
  return [p[0], p[1], p[1], p[2], p[2], p[3], p[3], p[0]];
}

function insetCrop(w: CropWindow, scan: boolean): THREE.Group {
  const g = new THREE.Group();
  const color = STATUS_COLOR[w.status];
  const line = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(quadEdges(w.corners)), new THREE.LineBasicMaterial({ color, depthTest: false }));
  line.renderOrder = 12;
  g.add(line);
  if (!scan) {
    const geo = new THREE.BufferGeometry().setFromPoints(w.corners.map(v3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const fill = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: w.status === 'pass' ? 0.12 : 0.22, side: THREE.DoubleSide, depthWrite: false, depthTest: false }));
    fill.renderOrder = 11;
    g.add(fill);
  }
  return g;
}

type Snapshot = { eye: PointFt | null; dir: Vec3; hfovDeg: number };

export class WalkLayer implements Layer {
  readonly id = 'walk';
  readonly group = new THREE.Group();
  private readonly room: RoomScene;
  private ctx: LayerCtx | null = null;

  // Where the view is.
  private viewKey = '';
  private lastView: UiState['view'] | null = null;
  private lastSpotId: string | null = null;
  private lastEye = NaN;
  private lastReset = -1;
  private lastDesignId = '';
  /** The walker's eye, in feet. Null until Walk is first opened. */
  at: PointFt | null = null;
  /** The spot the walker stands on, until they step away. */
  standingOn: string | null = null;
  /** The floor the walker stands on. Always 'floor' in a plain room; in the hall also the stage or a balcony. */
  level: HallLevel = 'floor';

  // The landing ring under the pointer.
  private ring: THREE.Group;

  // The inset.
  insetOpen = true;
  insetEl: HTMLElement | null = null;
  private insetCam = new THREE.PerspectiveCamera();
  private insetPose: CameraPose | null = null;
  private insetCrops = new THREE.Group();
  private insetKey = '';
  private inInset = false;
  private hiddenNow: THREE.Object3D[] = [];
  private prevBefore: THREE.Scene['onBeforeRender'];
  private prevAfter: THREE.Scene['onAfterRender'];
  private readonly onBefore: THREE.Scene['onBeforeRender'];
  private readonly onAfter: THREE.Scene['onAfterRender'];

  // Panel subscribers (live position and heading for the floor plan).
  private listeners = new Set<() => void>();
  private notifyRaf = 0;
  private version = 0;
  private readonly onControls = () => this.notify();
  private readonly onKeyDown = (e: KeyboardEvent) => this.handleArrows(e);

  constructor(room: RoomScene) {
    this.room = room;
    this.group.name = 'walk';
    this.ring = this.makeRing();
    this.ring.visible = false;
    this.insetCrops.visible = false;
    this.insetCrops.name = 'walk:inset-crops';
    this.group.add(this.ring, this.insetCrops);

    const scene = room.scene;
    this.prevBefore = scene.onBeforeRender;
    this.prevAfter = scene.onAfterRender;
    // Chained, so another layer's scene hooks keep working.
    this.onBefore = (...args) => {
      this.prevBefore.apply(scene, args);
      if (!this.inInset && args[2] === this.room.camera) this.hideNearEye();
    };
    this.onAfter = (...args) => {
      this.prevAfter.apply(scene, args);
      if (this.inInset || args[2] !== this.room.camera) return;
      this.restoreHidden();
      this.drawInset(args[0]);
    };
    scene.onBeforeRender = this.onBefore;
    scene.onAfterRender = this.onAfter;
    room.controls.addEventListener('update', this.onControls);
    window.addEventListener('keydown', this.onKeyDown);
  }

  private makeRing(): THREE.Group {
    const g = new THREE.Group();
    g.name = 'walk:landing';
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.55, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.08, 20), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
    for (const m of [ring, dot]) {
      m.rotation.x = -Math.PI / 2;
      m.renderOrder = 8;
      g.add(m);
    }
    return g;
  }

  // ---------- context ----------

  update(ctx: LayerCtx): void {
    this.ctx = ctx;
    const { ui, model } = ctx;
    if (ctx.design.id !== this.lastDesignId) {
      // Another room: forget where we stood.
      if (this.lastDesignId) this.at = null;
      this.level = 'floor';
      this.lastDesignId = ctx.design.id;
    }
    if (ui.view !== 'walk' && this.ring.visible) this.ring.visible = false;
    this.updateInsetCrops(ctx);

    const first = this.lastView === null;
    const prevView = this.lastView;
    const viewChanged = ui.view !== prevView;
    this.lastView = ui.view;
    // Leaving Walk: remember which way you looked, to stand the same way when you come back.
    if (prevView === 'walk' && viewChanged && this.at) this.lastDir = this.heading().dir;

    if (ui.view === 'walk') {
      this.viewKey = 'walk';
      const reset = !first && !viewChanged && ui.resetTick !== this.lastReset;
      this.lastReset = ui.resetTick;
      const spotChanged = ui.spotId !== this.lastSpotId;
      this.lastSpotId = ui.spotId;
      if (first || reset || spotChanged || !this.at) {
        const spot = (ui.spotId && this.spots(model).find((s) => s.id === ui.spotId)) || (this.hall ? hallStartSpot(model) : startSpot(model));
        if (spot) this.goSpot(spot, !first);
      } else if (viewChanged) {
        // Back to Walk: stand where you left off.
        this.walkTo({ ...this.at, zFt: this.at.zFt }, this.lastDir ?? this.heading().dir, true);
      } else if (ui.eyeFt !== this.lastEye) {
        this.lastEye = ui.eyeFt;
        this.walkTo({ ...this.at, zFt: this.floorFt() + ui.eyeFt }, this.heading().dir, true);
      }
      this.notify();
      return;
    }
    this.lastReset = ui.resetTick;

    if (ui.view === 'camera') {
      const cam = viewCamera(model, ui.cameraId);
      if (!cam) return;
      if (ui.cameraId !== cam.id) ctx.act.setUi({ cameraId: cam.id });
      const pose = cameraPose(cam);
      const key = JSON.stringify(['camera', cam.id, cam.position, cam.lookAt, cam.vfovDeg, ui.resetTick]);
      if (key === this.viewKey) return;
      this.viewKey = key;
      // camera-controls' setLookAt keeps the exact aim at any tilt (its tilt limits only stop user drags),
      // so a camera looking straight down keeps +x on the right and the front wall at the top.
      void this.room.flyTo(pose, !first);
      return;
    }

    const key = JSON.stringify(['overview', model.shell.widthFt, model.shell.depthFt, ui.resetTick, this.hall]);
    if (key === this.viewKey) return;
    this.viewKey = key;
    void this.room.flyTo(overviewPose(model), !first);
    // The Overview pose for a 128 ft hall is about 225 ft out; RoomScene's orbit limit of 120 ft would
    // snap it in on the first wheel turn. flyTo has just set the orbit limits, so widen this one.
    if (this.hall) this.room.controls.maxDistance = HALL_ORBIT_MAX_FT;
  }

  /** True when the room is the drawn hall, so Walk uses its floors, spots and plan. */
  get hall(): boolean {
    return isHall(this.ctx?.venue);
  }

  /** The height of the floor under the walker: 0 in a plain room. */
  floorFt(): number {
    return this.hall && this.at ? hallFloorFt(this.level, this.at) : 0;
  }

  /** The Walk spots for this room. */
  spots(model: RoomModel): WalkSpot[] {
    return this.hall ? hallSpots(model) : walkSpots(model);
  }

  /** The eye height range where the walker stands (above the floor under them). */
  eyeRange(model: RoomModel): { min: number; max: number } {
    return this.hall ? eyeRangeAbove(model, this.floorFt()) : eyeRange(model);
  }

  private lastDir: Vec3 | null = null;

  /** The way the eye looks now (end values while a move runs). */
  heading(): { eye: PointFt; dir: Vec3 } {
    const { eye, target } = this.room.currentPose();
    const d: Vec3 = [target.xFt - eye.xFt, target.yFt - eye.yFt, target.zFt - eye.zFt];
    const l = Math.hypot(...d) || 1;
    return { eye, dir: [d[0] / l, d[1] / l, d[2] / l] };
  }

  private walkTo(eye: PointFt, dir: Vec3, animate: boolean): void {
    this.at = eye;
    this.lastDir = dir;
    const target = { xFt: eye.xFt + dir[0], yFt: eye.yFt + dir[1], zFt: eye.zFt + dir[2] };
    void this.room.flyTo({ eye, target, fovDeg: WALK_FOV_DEG, letterbox: null, controls: 'look' }, animate);
    this.notify();
  }

  /**
   * Stand on a named spot. A camera spot puts the eye at the camera, and the height follows it.
   * In the hall a spot keeps its floor (a balcony, the stage), and the eye height is above that floor.
   */
  goSpot(spot: WalkSpot, animate = true): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.level = this.hall ? hallLevelAt(spot.eye) : 'floor';
    const floor = this.hall ? hallFloorFt(this.level, spot.eye) : 0;
    const range = this.hall ? eyeRangeAbove(ctx.model, floor) : eyeRange(ctx.model);
    const eyeFt = spot.kind === 'camera' ? spot.eye.zFt - floor : ctx.ui.eyeFt;
    const eye = { ...spot.eye, zFt: floor + eyeFt };
    const d: Vec3 = [spot.lookAt.xFt - eye.xFt, spot.lookAt.yFt - eye.yFt, spot.lookAt.zFt - eye.zFt];
    const l = Math.hypot(...d) || 1;
    this.standingOn = spot.id;
    this.lastSpotId = spot.id;
    this.lastEye = clamp(round1(eyeFt), range.min, range.max);
    this.walkTo(eye, [d[0] / l, d[1] / l, d[2] / l], animate);
    ctx.act.setUi({ spotId: spot.id, eyeFt: this.lastEye });
  }

  goSpotId(id: string): void {
    const spot = this.ctx && this.spots(this.ctx.model).find((s) => s.id === id);
    if (spot) this.goSpot(spot);
  }

  /** Step to a plan point (free floor near it), keeping the heading and eye height. */
  stepTo(p: PlanPt): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.hall) {
      const stand = hallStand(ctx.model, p, this.level);
      if (stand) this.standOn(stand);
      return;
    }
    const free = freeSpot(ctx.model, p);
    if (!free) return;
    const z = this.at?.zFt ?? ctx.ui.eyeFt;
    this.standingOn = null;
    this.walkTo({ ...free, zFt: z }, this.heading().dir, true);
  }

  /** In the hall: stand at a plan point on a level, the eye at the walker's height above that floor. */
  standOn(stand: HallStand): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.level = stand.level;
    this.standingOn = null;
    this.walkTo({ ...stand.p, zFt: hallFloorFt(stand.level, stand.p) + ctx.ui.eyeFt }, this.heading().dir, true);
  }

  /** Set the eye height (above the floor under the walker). */
  setEye(eyeFt: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const r = this.eyeRange(ctx.model);
    ctx.act.setUi({ eyeFt: clamp(round1(eyeFt), r.min, r.max) });
  }

  turn(deg: number): void {
    if (!this.at) return;
    this.walkTo(this.at, turnDir(this.heading().dir, deg), true);
  }

  step(ft: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.at) return;
    const { dir } = this.heading();
    if (this.hall) {
      const l = Math.hypot(dir[0], dir[1]);
      if (l < 1e-6) return;
      // A step never walks off a balcony; on the ground it steps up onto the stage or down off it.
      const stand = hallStand(ctx.model, { xFt: this.at.xFt + (dir[0] / l) * ft, yFt: this.at.yFt + (dir[1] / l) * ft }, this.level, true);
      if (stand) this.standOn(stand);
      return;
    }
    const next = stepFrom(ctx.model, this.at, dir, ft);
    this.standingOn = null;
    this.walkTo(next, dir, true);
  }

  private handleArrows(e: KeyboardEvent): void {
    const ctx = this.ctx;
    if (!ctx || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (!/^Arrow(Left|Right|Up|Down)$/.test(e.key)) return;
    const t = e.target as HTMLElement | null;
    if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
    if (!this.room.container.isConnected || this.room.container.offsetParent === null) return;
    const { view } = ctx.ui;
    if (view === 'camera') {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const next = cycleCamera(ctx.model, viewCamera(ctx.model, ctx.ui.cameraId)?.id ?? null, e.key === 'ArrowLeft' ? -1 : 1);
      if (next) ctx.act.setUi({ cameraId: next });
      e.preventDefault();
      return;
    }
    if (view !== 'walk') return;
    e.preventDefault();
    if (e.key === 'ArrowLeft') this.turn(TURN_DEG);
    else if (e.key === 'ArrowRight') this.turn(-TURN_DEG);
    else {
      const ft = this.hall ? HALL_STEP_FT : STEP_FT;
      this.step(e.key === 'ArrowUp' ? ft : -ft);
    }
  }

  // ---------- pointer: the landing ring and click to step ----------

  private landing(e: RoomPointer): HallStand | null {
    if (!this.ctx || e.ray.dir[2] > -1e-3) return null;
    if (this.hall) return hallLanding(this.ctx.model, e.ray);
    const hit = e.hitPlane(0);
    const p = hit ? freeSpot(this.ctx.model, hit) : null;
    return p ? { p, level: 'floor' } : null;
  }

  /** Puts the landing ring on the floor at a stand. In the hall it grows with distance so it stays visible far off. */
  private placeRing(stand: HallStand): void {
    const { p, level } = stand;
    const floor = this.hall ? hallFloorFt(level, p) : 0;
    this.ring.position.set(p.xFt, floor + 0.02, p.yFt);
    const far = this.hall && this.at ? Math.hypot(p.xFt - this.at.xFt, p.yFt - this.at.yFt, floor - this.at.zFt) : 0;
    this.ring.scale.setScalar(Math.max(1, far / 14));
  }

  pointer(e: RoomPointer, ctx: LayerCtx) {
    if (ctx.ui.view !== 'walk') return;
    if (e.type === 'hover') {
      const stand = this.landing(e);
      if (stand) this.placeRing(stand);
      if (stand || this.ring.visible) this.room.invalidate();
      this.ring.visible = !!stand;
      this.room.setCursor(stand ? 'pointer' : null);
      return;
    }
    if (e.type === 'click' && e.button === 0) {
      const stand = this.landing(e);
      if (!stand) return;
      if (this.hall) this.standOn(stand);
      else this.stepTo(stand.p);
      this.placeRing(stand);
      return 'handled';
    }
  }

  // ---------- drawing tweaks around the main render ----------

  /** In Walk, a camera body right at the eye (standing on a camera spot) would fill the view: hide it for the main picture. */
  private hideNearEye(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.ui.view !== 'walk' || !this.at) return;
    const at = this.at;
    const near = ctx.model.cameras.filter((c) => Math.hypot(c.position.xFt - at.xFt, c.position.yFt - at.yFt, c.position.zFt - at.zFt) < 0.9).map((c) => c.id);
    if (near.length) this.hideCameraBodies(near);
  }

  private hideCameraBodies(ids: string[]): void {
    this.room.scene.traverse((o) => {
      const tag = o.userData?.pick as { kind?: string; id?: string } | undefined;
      if (o.visible && tag?.kind === 'camera' && tag.id && ids.includes(tag.id)) {
        o.visible = false;
        this.hiddenNow.push(o);
      }
    });
  }

  private restoreHidden(): void {
    for (const o of this.hiddenNow) o.visible = true;
    this.hiddenNow = [];
  }

  private updateInsetCrops(ctx: LayerCtx): void {
    const pose = ctx.ui.view === 'camera' ? undefined : insetCamera(ctx.model, ctx.ui);
    this.insetPose = pose ?? null;
    const on = overlaysOn(ctx.ui);
    const key = JSON.stringify([pose?.id, pose?.position, pose?.basis, pose?.vfovDeg, pose?.crops.map((c) => [c.corners, c.status]), on, ctx.ui.look]);
    if (key === this.insetKey) return;
    this.insetKey = key;
    clearGroup(this.insetCrops);
    if (pose) {
      poseCamera(pose, this.insetCam);
      if (on) for (const w of pose.crops) this.insetCrops.add(insetCrop(w, ctx.ui.look === 'scan'));
    }
  }

  /** The inset: the selected camera's frame, drawn into its box right after the main picture. */
  private drawInset(renderer: THREE.WebGLRenderer): void {
    const ctx = this.ctx;
    const el = this.insetEl;
    const pose = this.insetPose;
    if (!ctx || !el || !pose || !this.insetOpen || ctx.ui.view === 'camera') return;
    const c = this.room.container.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return;
    const size = renderer.getSize(new THREE.Vector2());
    const x = r.left - c.left;
    const y = r.top - c.top;
    // Letterboxed to the optics' aspect, so the frame is the camera's exact frame.
    const w = Math.min(r.width, r.height * pose.aspect);
    const h = w / pose.aspect;
    const gy = size.y - y - h;
    renderer.setScissorTest(true);
    renderer.setViewport(x, gy, w, h);
    renderer.setScissor(x, gy, w, h);
    renderer.setClearColor(0x121418, 1);
    renderer.clear();
    // Inside the camera: hide its own body, the other crop windows and the landing ring; show its crops.
    const hidden: THREE.Object3D[] = [];
    this.room.scene.traverse((o) => {
      const tag = o.userData?.pick as { kind?: string; id?: string } | undefined;
      const own = tag?.kind === 'camera' && tag.id === pose.id;
      const crop = typeof o.name === 'string' && o.name.startsWith('crop:');
      if (o.visible && (own || crop)) {
        o.visible = false;
        hidden.push(o);
      }
    });
    const ringWas = this.ring.visible;
    this.ring.visible = false;
    this.insetCrops.visible = true;
    this.inInset = true;
    try {
      renderer.render(this.room.scene, this.insetCam);
    } finally {
      this.inInset = false;
      this.insetCrops.visible = false;
      this.ring.visible = ringWas;
      for (const o of hidden) o.visible = true;
      const vp = this.room.viewport();
      renderer.setViewport(vp.x, size.y - vp.y - vp.h, vp.w, vp.h);
      renderer.setScissor(vp.x, size.y - vp.y - vp.h, vp.w, vp.h);
    }
  }

  setInset(open: boolean): void {
    this.insetOpen = open;
    this.room.invalidate();
    this.notify();
  }

  // ---------- panel feed ----------

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getVersion = (): number => this.version;

  private notify(): void {
    if (this.notifyRaf) return;
    this.notifyRaf = requestAnimationFrame(() => {
      this.notifyRaf = 0;
      this.version++;
      for (const fn of this.listeners) fn();
    });
  }

  snapshot(): Snapshot {
    const vp = this.room.viewport();
    const aspect = vp.w / Math.max(1, vp.h);
    const hfovDeg = (2 * Math.atan(Math.tan(((WALK_FOV_DEG / 2) * Math.PI) / 180) * aspect) * 180) / Math.PI;
    return { eye: this.at, dir: this.heading().dir, hfovDeg };
  }

  dispose(): void {
    const scene = this.room.scene;
    if (scene.onBeforeRender === this.onBefore) scene.onBeforeRender = this.prevBefore;
    if (scene.onAfterRender === this.onAfter) scene.onAfterRender = this.prevAfter;
    this.room.controls.removeEventListener('update', this.onControls);
    window.removeEventListener('keydown', this.onKeyDown);
    cancelAnimationFrame(this.notifyRaf);
    this.restoreHidden();
    this.listeners.clear();
    clearGroup(this.insetCrops);
    clearGroup(this.group);
  }
}

// ---------- panel ----------

function useLayer(room: RoomScene | null): WalkLayer | undefined {
  const layer = room?.getLayer<WalkLayer>('walk');
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => (layer ? layer.subscribe(bump) : undefined), [layer]);
  return layer;
}

/** The hall's outline for the floor plan: the outer wall, the bowl, the balcony fronts and the stage, in plan feet. */
function HallOutline({ k }: { k: number }) {
  const c = HALL.center;
  const lip = stageLip();
  const tipL = fromAxes(lip.tipA, -lip.halfChordFt);
  const tipR = fromAxes(lip.tipA, lip.halfChordFt);
  const R = HALL.bowlRadiusFt;
  // The stage: the lip arc from tip to tip, then the bowl wall back round the stage side.
  const stage = `M${tipL.xFt},${tipL.yFt} A${lip.radiusFt},${lip.radiusFt} 0 0 ${sweep(tipL, tipR, fromAxes(HALL.stage.lipFromCentreFt, 0))} ${tipR.xFt},${tipR.yFt} A${R},${R} 0 0 ${sweep(tipR, tipL, fromAxes(R, 0))} ${tipL.xFt},${tipL.yFt} Z`;
  const outer = Math.max(...HALL.balconies.map((b) => b.rearRadiusFt));
  return (
    <g>
      <circle cx={c.xFt} cy={c.yFt} r={outer} style={{ fill: '#16181b', stroke: 'var(--line)', strokeWidth: 0.1 * k }} />
      <circle className="r3w-plan-room" cx={c.xFt} cy={c.yFt} r={R} style={{ strokeWidth: 0.18 * k }} />
      {HALL.balconies.map((b) => (
        <circle key={b.id} cx={c.xFt} cy={c.yFt} r={b.frontRadiusFt} style={{ fill: 'none', stroke: 'var(--grey)', strokeWidth: 0.1 * k, strokeDasharray: `${0.5 * k} ${0.35 * k}` }} />
      ))}
      <path d={stage} style={{ fill: '#3a3d44', stroke: 'var(--grey)', strokeWidth: 0.1 * k }} />
    </g>
  );
}

const capitalFirst = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** SVG arc sweep flag (0 or 1) for the arc from a to b that passes through m. */
function sweep(a: PlanPt, b: PlanPt, m: PlanPt): 0 | 1 {
  const cross = (b.xFt - a.xFt) * (m.yFt - a.yFt) - (b.yFt - a.yFt) * (m.xFt - a.xFt);
  // SVG's y runs down the page like the plan's y, so a positive cross product means a clockwise turn on screen.
  return cross > 0 ? 0 : 1;
}

function FloorPlan({ model, layer, ui }: { model: RoomModel; layer: WalkLayer; ui: UiState }) {
  const { widthFt: W, depthFt: D } = model.shell;
  const snap = layer.snapshot();
  const svgRef = useRef<SVGSVGElement>(null);
  const hall = layer.hall;
  // Marks are drawn in feet; in a big room they grow so they stay readable.
  const k = hall ? Math.max(1, Math.max(W, D) / 30) : 1;
  const pad = 0.8 * k;
  const onClick = (e: ReactPointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    const vw = W + pad * 2;
    const vh = D + pad * 2;
    const s = Math.min(r.width / vw, r.height / vh);
    const ox = r.left + (r.width - vw * s) / 2;
    const oy = r.top + (r.height - vh * s) / 2;
    layer.stepTo({ xFt: (e.clientX - ox) / s - pad, yFt: (e.clientY - oy) / s - pad });
  };
  const eye = snap.eye;
  let wedge = '';
  if (eye) {
    const l = Math.hypot(snap.dir[0], snap.dir[1]);
    const a = l > 1e-6 ? Math.atan2(snap.dir[1], snap.dir[0]) : 0;
    const half = ((Math.min(snap.hfovDeg, 150) / 2) * Math.PI) / 180;
    const R = Math.max(3, Math.min(W, D) * 0.28);
    const p1 = [eye.xFt + Math.cos(a - half) * R, eye.yFt + Math.sin(a - half) * R];
    const p2 = [eye.xFt + Math.cos(a + half) * R, eye.yFt + Math.sin(a + half) * R];
    wedge = `M${eye.xFt},${eye.yFt} L${p1[0]},${p1[1]} A${R},${R} 0 0 1 ${p2[0]},${p2[1]} Z`;
  }
  return (
    <div className="r3w-plan" aria-label="Floor plan. Click to step there.">
      <div className="r3w-cap">
        <span>Floor plan</span>
        <span className="r3w-dim">{hall ? 'Stage at top' : 'Front wall at top'}</span>
      </div>
      <svg ref={svgRef} viewBox={`${-pad} ${-pad} ${W + pad * 2} ${D + pad * 2}`} role="img" aria-label="Where you stand and which way you look" onPointerDown={onClick}>
        {hall ? <HallOutline k={k} /> : <rect className="r3w-plan-room" x={0} y={0} width={W} height={D} />}
        {model.solids
          .filter((s) => !(hall && s.kind === 'board')) // in the hall a board's slab is on the box wall, not where the screen is
          .map((s) => (
            <rect key={s.id} className={s.kind === 'keep-out' ? 'r3w-plan-ko' : 'r3w-plan-solid'} x={s.bounds.xFt} y={s.bounds.yFt} width={s.bounds.widthFt} height={s.bounds.depthFt} style={hall ? { strokeWidth: 0.1 * k, strokeDasharray: `${0.3 * k} ${0.2 * k}` } : undefined} />
          ))}
        {model.cameras.map((c) => (
          <g key={c.id} className={`r3w-plan-cam${c.id === ui.selectedId || c.id === ui.cameraId ? ' on' : ''}`}>
            <circle cx={c.position.xFt} cy={c.position.yFt} r={0.75 * k} style={hall ? { strokeWidth: 0.12 * k } : undefined} />
            <text x={c.position.xFt} y={c.position.yFt + 0.38 * k} style={hall ? { fontSize: `${1.1 * k}px` } : undefined}>
              {c.label.replace(/^Camera\s+/i, '').slice(0, 2)}
            </text>
          </g>
        ))}
        {eye && (
          <g className="r3w-plan-me">
            <path d={wedge} style={hall ? { strokeWidth: 0.1 * k } : undefined} />
            <circle cx={eye.xFt} cy={eye.yFt} r={0.42 * k} style={hall ? { strokeWidth: 0.14 * k } : undefined} />
          </g>
        )}
      </svg>
    </div>
  );
}

function WalkPanel({ model, ui, room, layer }: LayerPanelProps & { layer: WalkLayer }) {
  const spots = layer.spots(model);
  const places = spots.filter((s) => s.kind !== 'camera');
  const cams = spots.filter((s) => s.kind === 'camera');
  const range = layer.eyeRange(model);
  const floor = layer.floorFt();
  const heightCam = insetCamera(model, ui);
  // The camera's height above the floor you stand on (the same as its height in a plain room).
  const camEye = heightCam ? heightCam.position.zFt - floor : null;
  const eye = clamp(ui.eyeFt, range.min, range.max);
  const on = (h: number) => Math.abs(ui.eyeFt - h) < 0.05;
  const spotButton = (s: WalkSpot) => (
    <button key={s.id} type="button" className={s.id === layer.standingOn ? 'on' : ''} aria-pressed={s.id === layer.standingOn} onClick={() => layer.goSpotId(s.id)}>
      {s.label}
    </button>
  );
  return (
    <>
      <div className="r3w-spots" role="group" aria-label="Where to stand">
        {places.map(spotButton)}
        {cams.length > 0 && <span className="r3w-sep" />}
        {cams.map(spotButton)}
        <span className="r3w-hint">
          {layer.hall
            ? `On the ${HALL_LEVEL_NAME[layer.level]}. Click a floor, the stage or a balcony to step there. Drag to look. Arrow keys turn and step.`
            : 'Click the floor to step there. Drag to look. Arrow keys turn and step.'}
        </span>
      </div>
      <div className="r3w-right">
        <FloorPlan model={model} layer={layer} ui={ui} />
        <div className="r3w-height" role="group" aria-label="Eye height">
          <div className="r3w-cap">
            <span>Eye height</span>
            <b>{`${round1(eye)} ft`}</b>
          </div>
          {layer.hall && <div className="r3w-dim" style={{ marginTop: -3, marginBottom: 5 }}>{`${capitalFirst(HALL_LEVEL_NAME[layer.level])}${floor > 0.05 ? `, floor at ${round1(floor)} ft` : ''}`}</div>}
          <div className="r3w-row">
            <button type="button" className={on(EYE_FT.sitting) ? 'on' : ''} aria-pressed={on(EYE_FT.sitting)} onClick={() => layer.setEye(EYE_FT.sitting)}>
              Sitting
            </button>
            <button type="button" className={on(EYE_FT.standing) ? 'on' : ''} aria-pressed={on(EYE_FT.standing)} onClick={() => layer.setEye(EYE_FT.standing)}>
              Standing
            </button>
            <button
              type="button"
              className={camEye !== null && on(camEye) ? 'on' : ''}
              disabled={camEye === null || (layer.hall && camEye < range.min)}
              title={heightCam ? `${heightCam.label} is ${round1(heightCam.position.zFt)} ft up` : 'No camera selected'}
              onClick={() => camEye !== null && layer.setEye(camEye)}
            >
              Camera height
            </button>
          </div>
          <input
            type="range"
            aria-label="Eye height in feet"
            min={range.min}
            max={range.max}
            step={0.1}
            value={eye}
            onChange={(e) => layer.setEye(Number(e.target.value))}
          />
          <div className="r3w-scale">
            <span>{`${range.min} ft`}</span>
            <span>{`${range.max} ft`}</span>
          </div>
        </div>
      </div>
      {room && <Inset model={model} ui={ui} layer={layer} />}
    </>
  );
}

function Inset({ model, ui, layer }: { model: RoomModel; ui: UiState; layer: WalkLayer }) {
  const pose = insetCamera(model, ui);
  if (!pose || ui.show.clean) return null;
  if (!layer.insetOpen)
    return (
      <button type="button" className="r3w-inset-open" onClick={() => layer.setInset(true)}>
        {`Show ${pose.label} view`}
      </button>
    );
  return (
    <div className="r3w-inset" data-status={pose.status}>
      <div className="r3w-inset-head">
        <b>{insetTitle(pose, model.sceneLabel)}</b>
        <button type="button" aria-label="Close camera view inset" title="Close" onClick={() => layer.setInset(false)}>
          ×
        </button>
      </div>
      <div
        className="r3w-inset-frame"
        style={{ aspectRatio: `${pose.aspect}` }}
        ref={(el) => {
          layer.insetEl = el;
        }}
      />
    </div>
  );
}

function CameraBar({ model, ui, act }: LayerPanelProps) {
  const cam = viewCamera(model, ui.cameraId);
  if (!cam) return null;
  const n = model.cameras.length;
  const at = model.cameras.findIndex((c) => c.id === cam.id);
  const go = (step: 1 | -1) => {
    const id = cycleCamera(model, cam.id, step);
    if (id) act.setUi({ cameraId: id });
  };
  return (
    <div className="r3w-cambar" data-status={cam.status}>
      <button type="button" onClick={() => go(-1)} disabled={n < 2} aria-label="Previous camera" title="Previous camera (left arrow)">
        ‹
      </button>
      <div className="r3w-cambar-title">
        <b>{cam.label}</b>
        <span>{cam.aim ? `${zoomText(cam)}, ${model.sceneLabel}` : `Frames nothing in ${model.sceneLabel}`}</span>
        {n > 1 && <span className="r3w-dim">{`${at + 1} of ${n}`}</span>}
      </div>
      <button type="button" onClick={() => go(1)} disabled={n < 2} aria-label="Next camera" title="Next camera (right arrow)">
        ›
      </button>
    </div>
  );
}

function Panel(props: LayerPanelProps) {
  const layer = useLayer(props.room);
  if (!layer) return null;
  // Panoramas are drawn only for the main eye. An inset would show an empty box.
  if (props.panos && props.ui.look === 'scan' && !props.ui.scan && props.ui.view !== 'camera') return null;
  if (props.ui.view === 'camera') return <CameraBar {...props} />;
  if (props.ui.view === 'walk') return <WalkPanel {...props} layer={layer} />;
  return props.room ? <Inset model={props.model} ui={props.ui} layer={layer} /> : null;
}

const def: LayerDef = {
  id: 'walk',
  order: -10,
  replaces: ['views'],
  provides: ['ui:spots'],
  create: (room) => new WalkLayer(room),
  Panel,
  panelSlot: 'overlay',
};
export default def;
