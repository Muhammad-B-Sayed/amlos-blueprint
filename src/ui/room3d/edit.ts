// Edits the 3D room makes to a Design. Pure: each returns a new Design and leaves the old one alone.
// Positions snap to 0.25 ft and stay inside the room. Callers send the result through the store's
// changeDesign path (one version step per drop), or use it as a preview while a drag is running.
import type { Design, Target } from '../../contract';
import { clampZoom, type CameraBasis, type PlanPointFt, type PointFt } from '../../optics';
import { nearestWall, targetSolid } from './model';
import { showsCamera, toggleCamera, type ShowState } from './show';
import { SNAP_FT } from './types';

export const snap = (v: number, step = SNAP_FT) => Math.round(v / step) * step;
const clamp = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

export type MoveTo = { xFt: number; yFt: number; zFt?: number };

/**
 * Moves a camera. x and y snap and clamp to the floor plan (a camera may sit on a wall); z, when
 * given, snaps and stays between half a foot and the ceiling. Unknown id: the Design comes back as is.
 */
export function moveCamera(design: Design, cameraId: string, to: MoveTo): Design {
  const cam = design.cameras.find((c) => c.id === cameraId);
  if (!cam) return design;
  const { widthFt: W, depthFt: D, ceilingFt: C } = design.room;
  const xFt = clamp(snap(to.xFt), 0, W);
  const yFt = clamp(snap(to.yFt), 0, D);
  const zFt = to.zFt === undefined ? cam.zFt : clamp(snap(to.zFt), 0.5, C);
  if (near(xFt, cam.xFt) && near(yFt, cam.yFt) && near(zFt, cam.zFt)) return design;
  return { ...design, cameras: design.cameras.map((c) => (c.id === cameraId ? { ...c, xFt, yFt, zFt } : c)) };
}

/** Half the plan size of a target's solid around its centre point, so a moved target stays inside the room. */
function halfExtent(t: Target, design: Design) {
  const s = targetSolid(t, design.room);
  if (!s) return { hx: 0, hy: 0 };
  const b = s.bounds;
  return {
    hx: Math.max(t.xFt - b.xFt, b.xFt + b.widthFt - t.xFt),
    hy: Math.max(t.yFt - b.yFt, b.yFt + b.depthFt - t.yFt),
  };
}

/** Targets that ride along when a table-like target moves: whatever sits on its top (a probe hand on a bed). */
function riders(design: Design, base: Target): Target[] {
  const s = targetSolid(base, design.room);
  if (!s || (s.kind !== 'table' && s.kind !== 'cart')) return [];
  const b = s.bounds;
  return design.room.targets.filter(
    (t) =>
      t.id !== base.id &&
      t.kind !== 'board' &&
      t.kind !== 'room' &&
      t.kind !== 'person' &&
      t.xFt >= b.xFt &&
      t.xFt <= b.xFt + b.widthFt &&
      t.yFt >= b.yFt &&
      t.yFt <= b.yFt + b.depthFt &&
      t.zFt >= base.zFt - 0.05,
  );
}

/**
 * Moves a target across the floor (its height stays). It snaps to 0.25 ft and its shape stays
 * inside the room. A board or a Room View slides along its wall. Things resting on a table move with it.
 */
export function moveTarget(design: Design, targetId: string, to: MoveTo): Design {
  const t = design.room.targets.find((x) => x.id === targetId);
  if (!t) return design;
  const { widthFt: W, depthFt: D } = design.room;
  let xFt: number;
  let yFt: number;
  if (t.kind === 'board' || t.kind === 'room') {
    const wall = nearestWall(t, design.room);
    const half = t.widthIn / 24;
    if (wall === 'front' || wall === 'rear') {
      xFt = clamp(snap(to.xFt), half, W - half);
      yFt = t.yFt;
    } else {
      xFt = t.xFt;
      yFt = clamp(snap(to.yFt), half, D - half);
    }
  } else {
    const { hx, hy } = halfExtent(t, design);
    xFt = clamp(snap(to.xFt), hx, W - hx);
    yFt = clamp(snap(to.yFt), hy, D - hy);
  }
  const dx = xFt - t.xFt;
  const dy = yFt - t.yFt;
  if (near(dx, 0) && near(dy, 0)) return design;
  const moving = new Set([t.id, ...riders(design, t).map((r) => r.id)]);
  const r6 = (v: number) => Math.round(v * 1e6) / 1e6;
  return {
    ...design,
    room: {
      ...design.room,
      targets: design.room.targets.map((x) => (moving.has(x.id) ? { ...x, xFt: x.id === t.id ? xFt : r6(x.xFt + dx), yFt: x.id === t.id ? yFt : r6(x.yFt + dy) } : x)),
    },
  };
}

/** Sets one camera's zoom for one Scene, clamped to 1x to 20x in 0.1x steps. No framing for that Scene: no change. */
export function setZoom(design: Design, cameraId: string, sceneId: string, zoom: number): Design {
  const cam = design.cameras.find((c) => c.id === cameraId);
  if (!cam || !Number.isFinite(zoom)) return design;
  const framings = cam.framings.filter((f) => f.sceneId === sceneId);
  if (framings.length !== 1) return design;
  const z = Math.round(clampZoom(zoom) * 10) / 10;
  if (near(framings[0].zoom, z)) return design;
  return {
    ...design,
    cameras: design.cameras.map((c) =>
      c.id === cameraId ? { ...c, framings: c.framings.map((f) => (f.sceneId === sceneId ? { ...f, zoom: z } : f)) } : c,
    ),
  };
}

// ---------- editor helpers ----------
// Pure helpers for the editor layer (layers/editor.tsx): arrow-key nudges, a camera's footprint on
// the floor, and which camera views are drawn. None of them change the Checks or the fixes.

export type PlanStep = { dx: number; dy: number };
type Plan2 = [number, number];

/** The room axis (+x, -x, +y or -y) nearest to a plan direction, as a unit step. Null for a zero vector. */
export function nearestAxis(v: Plan2): PlanStep | null {
  const [x, y] = v;
  if (Math.hypot(x, y) < 1e-9) return null;
  return Math.abs(x) >= Math.abs(y) ? { dx: Math.sign(x), dy: 0 } : { dx: 0, dy: Math.sign(y) };
}

/**
 * The plan step for an arrow key, so the arrows follow the screen: Up moves away from the viewer
 * along the room axis nearest to where the view looks, Right moves along the axis nearest to the
 * screen's right. `forward` and `right` are the view's directions in Design plan axes [x, y].
 * Each press moves one snap step (0.25 ft), or 1 ft with Shift.
 */
export function nudgeStep(key: string, view: { forward: Plan2; right: Plan2 }, big = false): PlanStep | null {
  const f = nearestAxis(view.forward);
  let r = nearestAxis(view.right);
  if (!f) return null;
  // The two must be different axes; if both snapped to the same one, right is forward turned a quarter.
  if (!r || (r.dx !== 0) === (f.dx !== 0)) r = f.dx !== 0 ? { dx: 0, dy: -f.dx } : { dx: f.dy, dy: 0 };
  const by = big ? 1 : SNAP_FT;
  const s = (p: PlanStep, k: number): PlanStep => ({ dx: p.dx * k * by || 0, dy: p.dy * k * by || 0 });
  switch (key) {
    case 'ArrowUp':
      return s(f, 1);
    case 'ArrowDown':
      return s(f, -1);
    case 'ArrowRight':
      return s(r, 1);
    case 'ArrowLeft':
      return s(r, -1);
    default:
      return null;
  }
}

/** Moves a camera or a target by a plan step from where it is now, with the same snap and clamp as a drag. */
export function nudge(design: Design, kind: 'camera' | 'target', id: string, step: PlanStep): Design {
  const at = kind === 'camera' ? design.cameras.find((c) => c.id === id) : design.room.targets.find((t) => t.id === id);
  if (!at) return design;
  const to = { xFt: at.xFt + step.dx, yFt: at.yFt + step.dy };
  return kind === 'camera' ? moveCamera(design, id, to) : moveTarget(design, id, to);
}

/** Sets a camera's height in feet (snapped to 0.25 ft, between half a foot and the ceiling). */
export function setCameraHeight(design: Design, cameraId: string, zFt: number): Design {
  const cam = design.cameras.find((c) => c.id === cameraId);
  if (!cam || !Number.isFinite(zFt)) return design;
  return moveCamera(design, cameraId, { xFt: cam.xFt, yFt: cam.yFt, zFt });
}

type FootprintPose = { position: PointFt; basis: CameraBasis; hfovDeg: number; vfovDeg: number };

/**
 * What a camera's frame covers on the floor (z = 0), as a plan outline clipped to the room.
 * Rays through the frame's edge that hit the floor land where they hit; rays that run level or
 * upward reach the far side of the room along their bearing. Empty when no ray reaches the floor.
 */
export function floorFootprint(pose: FootprintPose, room: { widthFt: number; depthFt: number }, perEdge = 8): PlanPointFt[] {
  const { position: p, basis } = pose;
  const tx = Math.tan((pose.hfovDeg * Math.PI) / 360);
  const ty = Math.tan((pose.vfovDeg * Math.PI) / 360);
  const far = 2 * Math.hypot(room.widthFt, room.depthFt);
  const corners: Plan2[] = [
    [-1, 1],
    [1, 1],
    [1, -1],
    [-1, -1],
  ];
  const pts: PlanPointFt[] = [];
  let hits = 0;
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = corners[i];
    const [bx, by] = corners[(i + 1) % 4];
    for (let k = 0; k < perEdge; k++) {
      const t = k / perEdge;
      const sx = ax + (bx - ax) * t;
      const sy = ay + (by - ay) * t;
      const d = [0, 1, 2].map((j) => basis.forward[j] + sx * tx * basis.right[j] + sy * ty * basis.up[j]);
      const len = Math.hypot(d[0], d[1], d[2]);
      const u = d.map((x) => x / len);
      const tFloor = u[2] < -1e-6 ? -p.zFt / u[2] : Infinity;
      if (tFloor <= far) {
        hits++;
        pts.push({ xFt: p.xFt + u[0] * tFloor, yFt: p.yFt + u[1] * tFloor });
      } else {
        const l = Math.hypot(u[0], u[1]) || 1;
        pts.push({ xFt: p.xFt + (u[0] / l) * far, yFt: p.yFt + (u[1] / l) * far });
      }
    }
  }
  if (hits === 0) return [];
  return clipToRect(pts, room.widthFt, room.depthFt).map((q) => ({ xFt: r4(q.xFt), yFt: r4(q.yFt) }));
}

const r4 = (v: number) => Math.round(v * 1e4) / 1e4 || 0;

/** Sutherland-Hodgman: a polygon clipped to the rectangle [0, W] x [0, D]. */
export function clipToRect(poly: PlanPointFt[], W: number, D: number): PlanPointFt[] {
  type Edge = { inside: (q: PlanPointFt) => boolean; cut: (a: PlanPointFt, b: PlanPointFt) => PlanPointFt };
  const atX = (x: number) => (a: PlanPointFt, b: PlanPointFt) => ({ xFt: x, yFt: a.yFt + ((b.yFt - a.yFt) * (x - a.xFt)) / (b.xFt - a.xFt) });
  const atY = (y: number) => (a: PlanPointFt, b: PlanPointFt) => ({ xFt: a.xFt + ((b.xFt - a.xFt) * (y - a.yFt)) / (b.yFt - a.yFt), yFt: y });
  const sides: Edge[] = [
    { inside: (q) => q.xFt >= 0, cut: atX(0) },
    { inside: (q) => q.xFt <= W, cut: atX(W) },
    { inside: (q) => q.yFt >= 0, cut: atY(0) },
    { inside: (q) => q.yFt <= D, cut: atY(D) },
  ];
  let out = poly;
  for (const e of sides) {
    const src = out;
    out = [];
    for (let i = 0; i < src.length; i++) {
      const a = src[i];
      const b = src[(i + 1) % src.length];
      const ina = e.inside(a);
      const inb = e.inside(b);
      if (ina) out.push(a);
      if (ina !== inb) out.push(e.cut(a, b));
    }
    if (out.length === 0) return [];
  }
  return out;
}

type ShowUi = Parameters<typeof showsCamera>[0];
type CameraCrops = { id: string; crops: { targetId: string }[] };

/**
 * showsCamera, plus one case: under "Selected", when the selection is a target (not a camera), the
 * cameras that frame that target show their views, so a target being dragged keeps its live pixel labels.
 */
export function showsView(ui: ShowUi, cameras: CameraCrops[], cameraId: string): boolean {
  if (showsCamera(ui, cameraId)) return true;
  const s = ui.show;
  if (s.clean || s.views !== 'selected' || !ui.selectedId || s.hiddenCameraIds.includes(cameraId)) return false;
  if (cameras.some((c) => c.id === ui.selectedId)) return false;
  return cameras.find((c) => c.id === cameraId)?.crops.some((w) => w.targetId === ui.selectedId) ?? false;
}

/**
 * Pressing one camera's eye button. Turning a view on under "Selected" selects that camera (its view
 * shows, the others hide, as "Selected" means). Under "None" it switches to "All" with only that one
 * on, so one press shows one view. Otherwise it is toggleCamera.
 */
export function eyePress(show: ShowState, cameraIds: string[], cameraId: string, visibleNow: boolean): { show: ShowState; select?: string } {
  if (visibleNow) return { show: toggleCamera(show, cameraId, true) };
  if (show.views === 'none') return { show: { ...show, clean: false, views: 'all', hiddenCameraIds: cameraIds.filter((id) => id !== cameraId) } };
  const next = toggleCamera({ ...show, clean: false }, cameraId, false);
  return show.views === 'selected' ? { show: next, select: cameraId } : { show: next };
}
