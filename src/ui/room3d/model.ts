// The 3D room as plain data, in feet: room shell, solids, camera poses, frustums, crop windows,
// labels and walk spots. Pure: same Design, Scene and Checks in, same model out. No three.js.
// Camera maths comes from src/optics only; crop windows are the Checks' own rectangles.
import { checkKey, type CheckResult, type Design, type KeepOutArea, type Room, type Target } from '../../contract';
import { cropViews, framingAim, mountOf, runChecks, sceneName } from '../../checks';
import { framingsFor, lowerFirst } from '../../checks/views';
import {
  boxTouchesRect,
  cameraBasis,
  clampRectToFrame,
  hfovAtZoom,
  rectInsideFrame,
  unprojectPx,
  vfovAtZoom,
  type BoxFt,
  type PixelRect,
  type PointFt,
} from '../../optics';
import { checksForScene } from '../plan/layout';
import type { CameraPose, CropWindow, Part, Quad, RoomLabel, RoomModel, RoomShell, Solid, Status, Wall, WalkSpot } from './types';
import { EYE_FT } from './types';

const RAD = Math.PI / 180;
const IN = 1 / 12;
const RANK: Record<Status, number> = { pass: 0, warn: 1, fail: 2 };
const worst = (list: Status[]): Status => list.reduce<Status>((a, b) => (RANK[b] > RANK[a] ? b : a), 'pass');
const pt = (xFt: number, yFt: number, zFt: number): PointFt => ({ xFt, yFt, zFt });

// ---------- shell ----------

export function roomShell(room: Room): RoomShell {
  const { widthFt: W, depthFt: D, ceilingFt: C } = room;
  return {
    widthFt: W,
    depthFt: D,
    ceilingFt: C,
    center: pt(W / 2, D / 2, C / 2),
    walls: [
      { id: 'front', label: 'Front wall', a: { xFt: 0, yFt: 0 }, b: { xFt: W, yFt: 0 }, normal: [0, 1, 0] },
      { id: 'rear', label: 'Rear wall', a: { xFt: W, yFt: D }, b: { xFt: 0, yFt: D }, normal: [0, -1, 0] },
      { id: 'left', label: 'Left wall', a: { xFt: 0, yFt: D }, b: { xFt: 0, yFt: 0 }, normal: [1, 0, 0] },
      { id: 'right', label: 'Right wall', a: { xFt: W, yFt: 0 }, b: { xFt: W, yFt: D }, normal: [-1, 0, 0] },
    ],
  };
}

/** The wall a plan point sits on or nearest to. Ties go to front, rear, left, right in that order. */
export function nearestWall(p: { xFt: number; yFt: number }, room: Pick<Room, 'widthFt' | 'depthFt'>): Wall {
  const d: Record<Wall, number> = { front: p.yFt, rear: room.depthFt - p.yFt, left: p.xFt, right: room.widthFt - p.xFt };
  return (Object.keys(d) as Wall[]).reduce((a, b) => (d[b] < d[a] ? b : a));
}

// ---------- solids ----------

const TABLE_WORDS = /\b(bed|beds|table|tables|bench|benches|desk|desks|counter|workbench|couch|trolley)\b/i;
const CART_WORDS = /\b(console|cart|monitor|screen|display|tv|machine|scanner)\b/i;

export type ObjectShape = 'table' | 'cart' | 'box';

/** How an object target is drawn, from its label and size. A bed-like item whose heightIn is its plan depth is a table. */
export function objectShape(t: Target): ObjectShape {
  if (TABLE_WORDS.test(t.label)) return 'table';
  // Horizontal floor furniture: the contract's heightIn is its plan depth (as the camera view treats it).
  if (t.zFt > 0 && t.zFt - t.heightIn / 24 < 0) return 'table';
  if (CART_WORDS.test(t.label)) return 'cart';
  return 'box';
}

function boundsOf(parts: Part[]): BoxFt & { zFt: number } {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  const grow = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number) => {
    x0 = Math.min(x0, cx - hx); x1 = Math.max(x1, cx + hx);
    y0 = Math.min(y0, cy - hy); y1 = Math.max(y1, cy + hy);
    z0 = Math.min(z0, cz - hz); z1 = Math.max(z1, cz + hz);
  };
  for (const p of parts) {
    const c = p.center;
    if (p.shape === 'box') grow(c.xFt, c.yFt, c.zFt, p.size.xFt / 2, p.size.yFt / 2, p.size.zFt / 2);
    else if (p.shape === 'cylinder') grow(c.xFt, c.yFt, c.zFt, p.radiusFt, p.radiusFt, p.heightFt / 2);
    else grow(c.xFt, c.yFt, c.zFt, p.radiusFt, p.radiusFt, p.radiusFt);
  }
  return { xFt: x0, yFt: y0, zFt: z0, widthFt: x1 - x0, depthFt: y1 - y0, heightFt: z1 - z0 };
}

const box = (role: string, cx: number, cy: number, cz: number, sx: number, sy: number, sz: number): Part => ({
  shape: 'box',
  role,
  center: pt(cx, cy, cz),
  size: { xFt: sx, yFt: sy, zFt: sz },
});
/** A box from z0 up to z1. */
const boxUp = (role: string, cx: number, cy: number, sx: number, sy: number, z0: number, z1: number) => box(role, cx, cy, (z0 + z1) / 2, sx, sy, z1 - z0);
const cyl = (role: string, cx: number, cy: number, z0: number, z1: number, r: number): Part => ({
  shape: 'cylinder',
  role,
  center: pt(cx, cy, (z0 + z1) / 2),
  radiusFt: r,
  heightFt: z1 - z0,
});

/** The plan footprint of a table-like object: widthIn across, heightIn deep. */
function tableFootprint(t: Target) {
  return { w: t.widthIn * IN, d: t.heightIn * IN };
}

/** True when another object's footprint holds this point, so a small object sits on or in it. */
function restsOnAnother(t: Target, all: Target[]): boolean {
  const pad = 0.5;
  return all.some((o) => {
    if (o.id === t.id || o.kind !== 'object' || o.widthIn <= t.widthIn) return false;
    const shape = objectShape(o);
    const w = o.widthIn * IN;
    const d = shape === 'table' ? o.heightIn * IN : Math.min(w, o.heightIn * IN);
    return Math.abs(t.xFt - o.xFt) <= w / 2 + pad && Math.abs(t.yFt - o.yFt) <= d / 2 + pad;
  });
}

function boardParts(t: Target, wall: Wall, room: Room): Part[] {
  const w = t.widthIn * IN;
  const h = t.heightIn * IN;
  const th = IN; // one inch thick
  switch (wall) {
    case 'front':
      return [box('slab', t.xFt, th / 2, t.zFt, w, th, h)];
    case 'rear':
      return [box('slab', t.xFt, room.depthFt - th / 2, t.zFt, w, th, h)];
    case 'left':
      return [box('slab', th / 2, t.yFt, t.zFt, th, w, h)];
    case 'right':
      return [box('slab', room.widthFt - th / 2, t.yFt, t.zFt, th, w, h)];
  }
}

function tableParts(t: Target): Part[] {
  const { w, d } = tableFootprint(t);
  const top = t.zFt;
  const isBed = /\bbeds?\b/i.test(t.label);
  const slab = isBed ? 0.5 : 0.12;
  const parts: Part[] = [boxUp(isBed ? 'mattress' : 'top', t.xFt, t.yFt, w, d, top - slab, top)];
  const legTop = top - slab;
  if (legTop > 0.05) {
    const ix = Math.max(0.05, w / 2 - 0.2);
    const iy = Math.max(0.05, d / 2 - 0.2);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) parts.push(cyl('leg', t.xFt + sx * ix, t.yFt + sy * iy, 0, legTop, 0.07));
  }
  return parts;
}

function cartParts(t: Target): Part[] {
  const w = t.widthIn * IN;
  const h = t.heightIn * IN;
  const bottom = t.zFt - h / 2;
  const parts: Part[] = [box('screen', t.xFt, t.yFt, t.zFt, w, 3 * IN, h)];
  if (bottom > 0.3) {
    parts.push(boxUp('cart', t.xFt, t.yFt, w * 0.85, 1.5, 0, Math.min(bottom - 0.1, 3)));
    if (bottom - 0.1 > 3) parts.push(cyl('post', t.xFt, t.yFt, 3, bottom, 0.08));
  }
  return parts;
}

function boxParts(t: Target, all: Target[]): Part[] {
  const w = t.widthIn * IN;
  const h = t.heightIn * IN;
  const d = Math.min(w, h);
  const bottom = Math.max(0, t.zFt - h / 2);
  const parts: Part[] = [boxUp('body', t.xFt, t.yFt, w, d, bottom, bottom + h)];
  if (bottom > 0.4 && !restsOnAnother(t, all)) parts.push(boxUp('stand', t.xFt, t.yFt, w + 0.3, d + 0.3, 0, bottom));
  return parts;
}

/** A grey mannequin whose head top is half a foot above the target's centre (the target is head and shoulders). */
function personParts(t: Target): Part[] {
  const H = Math.max(3, t.zFt + 0.5);
  const x = t.xFt;
  const y = t.yFt;
  const headR = 0.065 * H;
  return [
    cyl('leg', x - 0.06 * H, y, 0, 0.48 * H, 0.035 * H),
    cyl('leg', x + 0.06 * H, y, 0, 0.48 * H, 0.035 * H),
    cyl('body', x, y, 0.47 * H, 0.82 * H, 0.1 * H),
    cyl('arm', x - 0.13 * H, y, 0.5 * H, 0.8 * H, 0.028 * H),
    cyl('arm', x + 0.13 * H, y, 0.5 * H, 0.8 * H, 0.028 * H),
    { shape: 'sphere', role: 'head', center: pt(x, y, H - headR), radiusFt: headR },
  ];
}

function handParts(t: Target): Part[] {
  const w = t.widthIn * IN;
  const d = t.heightIn * IN;
  const th = 2 * IN;
  return [boxUp('hand', t.xFt, t.yFt, w * 0.6, d * 0.6, t.zFt, t.zFt + th), cyl('probe', t.xFt + w * 0.2, t.yFt, t.zFt, t.zFt + 0.35, 0.05)];
}

/** The solid for a target, or null for a 'room' target (a View of the whole room has no body). */
export function targetSolid(t: Target, room: Room, all: Target[] = room.targets): Solid | null {
  let parts: Part[];
  let kind: Solid['kind'];
  let wall: Wall | undefined;
  switch (t.kind) {
    case 'room':
      return null;
    case 'board':
      wall = nearestWall(t, room);
      parts = boardParts(t, wall, room);
      kind = 'board';
      break;
    case 'person':
      parts = personParts(t);
      kind = 'person';
      break;
    case 'hand':
      parts = handParts(t);
      kind = 'hand';
      break;
    case 'object': {
      const shape = objectShape(t);
      parts = shape === 'table' ? tableParts(t) : shape === 'cart' ? cartParts(t) : boxParts(t, all);
      kind = shape;
      break;
    }
  }
  return { id: t.id, label: t.label, kind, from: 'target', parts, bounds: boundsOf(parts), ...(wall ? { wall } : {}) };
}

export function keepOutSolid(k: KeepOutArea, status: Status): Solid {
  const parts = [boxUp('area', k.xFt + k.widthFt / 2, k.yFt + k.depthFt / 2, k.widthFt, k.depthFt, 0, k.heightFt)];
  return { id: k.id, label: k.label, kind: 'keep-out', from: 'keep-out', parts, bounds: boundsOf(parts), status };
}

// ---------- the Checks for one Scene ----------

function sceneOnly(design: Design, sceneId: string): Design {
  return {
    ...design,
    scenes: design.scenes.filter((s) => s.id === sceneId),
    modes: design.modes.filter((m) => m.sceneId === sceneId),
    cameras: design.cameras.map((c) => ({ ...c, framings: c.framings.filter((f) => f.sceneId === sceneId) })),
  };
}

/**
 * The Check results for one Scene, with that Scene's numbers. Statuses match the Room plan
 * (checksForScene); passing results come from the same Checks run on this Scene alone.
 */
export function sceneChecks(design: Design, sceneId: string, checks: CheckResult[]): CheckResult[] {
  if (!design.scenes.some((s) => s.id === sceneId)) return checks;
  let own: CheckResult[];
  try {
    own = runChecks(sceneOnly(design, sceneId));
  } catch {
    return checks;
  }
  const flagged = new Map(checksForScene(design, sceneId, checks).map((r) => [checkKey(r), r]));
  const out = own.map((r) => flagged.get(checkKey(r)) ?? r);
  for (const [key, r] of flagged) if (!out.some((o) => checkKey(o) === key)) out.push(r);
  return out;
}

// ---------- cameras, frustums, crop windows ----------

const dot3 = (a: PointFt, b: PointFt, f: [number, number, number]) => (b.xFt - a.xFt) * f[0] + (b.yFt - a.yFt) * f[1] + (b.zFt - a.zFt) * f[2];

/** The four corners of a pixel rectangle, unprojected at an axial depth, in frame order (TL, TR, BR, BL). */
export function rectAtDepth(camera: PointFt, aim: PointFt, zoom: number, r: PixelRect, depthFt: number): Quad {
  const at = (x: number, y: number) => unprojectPx(camera, aim, zoom, { x, y }, depthFt);
  return [at(r.left, r.top), at(r.right, r.top), at(r.right, r.bottom), at(r.left, r.bottom)];
}

const FRAME: PixelRect = { left: 0, top: 0, right: 3840, bottom: 2160 };

/** The view volume between two axial depths. */
export function frustumAt(camera: PointFt, aim: PointFt, zoom: number, nearFt: number, farFt: number) {
  return { nearFt, farFt, near: rectAtDepth(camera, aim, zoom, FRAME, nearFt), far: rectAtDepth(camera, aim, zoom, FRAME, farFt) };
}

/** Where a camera with no aim rests: level, toward the room centre. */
function restingLookAt(c: PointFt, room: Room): PointFt {
  const dx = room.widthFt / 2 - c.xFt;
  const dy = room.depthFt / 2 - c.yFt;
  const l = Math.hypot(dx, dy) || 1;
  return pt(c.xFt + (dx / l) * 5, c.yFt + (dy / l) * 5, c.zFt);
}

function cropText(label: string, results: CheckResult[], shows: string[], design: Design): string[] {
  const sharp = results.find((r) => r.checkId === 'crop-sharpness');
  const legible = results.find((r) => r.checkId === 'legibility');
  const lines: string[] = [];
  if (sharp && typeof sharp.numbers.pixels === 'number') lines.push(`${label}, ${Math.round(sharp.numbers.pixels)} px, needs ${sharp.numbers.needed}`);
  else lines.push(label);
  if (legible && typeof legible.numbers.pixels === 'number')
    lines.push(`Letters ${Math.round(legible.numbers.pixels)} px, needs ${legible.numbers.needed}`);
  if (shows.length) {
    const names = shows.map((id) => design.room.keepOut.find((k) => k.id === id)?.label ?? id).map(lowerFirst);
    lines.push(`Shows the ${names.join(' and ')}`);
  }
  return lines;
}

function cameraPoses(design: Design, sceneId: string, checks: CheckResult[]): CameraPose[] {
  const views = cropViews(design).filter((v) => v.sceneId === sceneId);
  const bySubject = new Map<string, CheckResult[]>();
  for (const r of checks) bySubject.set(r.subjectId, [...(bySubject.get(r.subjectId) ?? []), r]);

  return design.cameras.map((cam) => {
    const fs = framingsFor(cam, sceneId);
    const framing = fs.length === 1 ? fs[0] : null;
    const aim = framing ? framingAim(design, framing) : null;
    const zoom = framing && framing.zoom > 0 ? framing.zoom : 1;
    const lookAt = aim && Math.hypot(aim.xFt - cam.xFt, aim.yFt - cam.yFt, aim.zFt - cam.zFt) > 1e-6 ? aim : restingLookAt(cam, design.room);
    const basis = cameraBasis(cam, lookAt);
    const hfovDeg = hfovAtZoom(zoom);
    const vfovDeg = vfovAtZoom(zoom);
    const aspect = Math.tan((hfovDeg / 2) * RAD) / Math.tan((vfovDeg / 2) * RAD);

    const crops: CropWindow[] = [];
    for (const v of views) {
      if (v.camera.id !== cam.id || !v.rect || !v.aim || !v.framing || v === undefined) continue;
      const depthFt = dot3(cam, v.target, cameraBasis(cam, v.aim).forward);
      if (!(depthFt > 0)) continue;
      const visiblePx = clampRectToFrame(v.rect);
      const results = (bySubject.get(v.source.id) ?? []).filter((r) => r.checkId === 'crop-sharpness' || r.checkId === 'legibility' || r.checkId === 'keep-out');
      const showsKeepOut = design.room.keepOut.filter((k) => boxTouchesRect(cam, v.aim!, v.framing!.zoom, k, visiblePx)).map((k) => k.id);
      const sharp = results.find((r) => r.checkId === 'crop-sharpness');
      const lines = cropText(v.source.label, results, showsKeepOut, design);
      crops.push({
        id: `${cam.id}:${v.source.id}`,
        sourceId: v.source.id,
        cameraId: cam.id,
        targetId: v.target.id,
        label: v.source.label,
        rectPx: v.rect,
        visiblePx,
        clipped: !rectInsideFrame(v.rect),
        depthFt,
        corners: rectAtDepth(cam, v.aim, v.framing.zoom, visiblePx, depthFt),
        status: worst(results.map((r) => r.status)),
        checks: results,
        pixels: typeof sharp?.numbers.pixels === 'number' ? sharp.numbers.pixels : null,
        needed: typeof sharp?.numbers.needed === 'number' ? sharp.numbers.needed : null,
        showsKeepOut,
        text: lines.join('. '),
      });
    }

    let frustum = null;
    if (aim && lookAt === aim && framing) {
      const framed = framing.targetIds.map((id) => design.room.targets.find((t) => t.id === id)).filter((t): t is Target => !!t);
      const depths = [...framed.map((t) => dot3(cam, t, basis.forward)), ...crops.map((c) => c.depthFt)].filter((d) => d > 0);
      const farFt = Math.max(2, ...depths) + 1;
      frustum = frustumAt(cam, aim, zoom, 0.3, farFt);
    }
    const own = bySubject.get(cam.id) ?? [];
    const status: Status | 'idle' = aim || crops.length ? worst([...own.map((r) => r.status), ...crops.map((c) => c.status)]) : 'idle';
    return {
      id: cam.id,
      label: cam.label,
      position: pt(cam.xFt, cam.yFt, cam.zFt),
      framing,
      aim,
      lookAt,
      zoom,
      mount: mountOf(cam, design),
      basis,
      hfovDeg,
      vfovDeg,
      aspect,
      status,
      frustum,
      crops,
      checks: own,
    };
  });
}

// ---------- walk spots ----------

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Move a plan point out of any solid's footprint (plus a margin), stepping along a direction. */
function standClear(x: number, y: number, dx: number, dy: number, solids: Solid[], room: Room) {
  const inside = (px: number, py: number) =>
    solids.some((s) => s.kind !== 'board' && px > s.bounds.xFt - 0.6 && px < s.bounds.xFt + s.bounds.widthFt + 0.6 && py > s.bounds.yFt - 0.6 && py < s.bounds.yFt + s.bounds.depthFt + 0.6);
  let px = clamp(x, 1, room.widthFt - 1);
  let py = clamp(y, 1, room.depthFt - 1);
  for (let i = 0; i < 24 && inside(px, py); i++) {
    px = clamp(px + dx * 0.5, 1, room.widthFt - 1);
    py = clamp(py + dy * 0.5, 1, room.depthFt - 1);
  }
  return { x: px, y: py };
}

function walkSpots(design: Design, solids: Solid[], cameras: CameraPose[]): WalkSpot[] {
  const room = design.room;
  const cx = room.widthFt / 2;
  const cy = room.depthFt / 2;
  const eye = EYE_FT.standing;
  const spots: WalkSpot[] = [];

  for (const k of room.keepOut.filter((k) => /\bdoor/i.test(k.label))) {
    const mid = { xFt: k.xFt + k.widthFt / 2, yFt: k.yFt + k.depthFt / 2 };
    const n = roomShell(room).walls.find((w) => w.id === nearestWall(mid, room))!.normal;
    const p = standClear(mid.xFt + n[0] * 2.5, mid.yFt + n[1] * 2.5, n[0], n[1], solids, room);
    spots.push({ id: `door:${k.id}`, label: k.label, kind: 'door', eye: pt(p.x, p.y, eye), lookAt: pt(cx, cy, 4), subjectId: k.id });
  }

  for (const t of room.targets) {
    if (t.kind === 'room' || t.kind === 'board' || t.kind === 'hand') continue;
    const s = solids.find((x) => x.id === t.id);
    if (!s) continue;
    if (t.kind === 'person') {
      const table = solids.find((o) => o.kind === 'table' && Math.hypot(o.bounds.xFt + o.bounds.widthFt / 2 - t.xFt, o.bounds.yFt + o.bounds.depthFt / 2 - t.yFt) < 6);
      const look = table ? pt(table.bounds.xFt + table.bounds.widthFt / 2, table.bounds.yFt + table.bounds.depthFt / 2, table.bounds.zFt + table.bounds.heightFt) : pt(cx, cy, 4);
      spots.push({ id: `target:${t.id}`, label: `${t.label}'s place`, kind: 'target', eye: pt(t.xFt, t.yFt, eye), lookAt: look, subjectId: t.id });
      continue;
    }
    // Small items that sit on something else get no spot of their own; the bigger item has one.
    if (s.kind === 'box' && t.widthIn < 20) continue;
    let dx = cx - t.xFt;
    let dy = cy - t.yFt;
    const l = Math.hypot(dx, dy);
    if (l < 1e-6) [dx, dy] = [0, 1];
    else [dx, dy] = [dx / l, dy / l];
    const reachOut = Math.max(s.bounds.widthFt, s.bounds.depthFt) / 2 + 2;
    const p = standClear(t.xFt + dx * reachOut, t.yFt + dy * reachOut, dx, dy, solids, room);
    spots.push({ id: `target:${t.id}`, label: `Beside the ${lowerFirst(t.label)}`, kind: 'target', eye: pt(p.x, p.y, eye), lookAt: pt(t.xFt, t.yFt, t.zFt), subjectId: t.id });
  }

  const back = standClear(cx, room.depthFt - 1.5, 0, -1, solids, room);
  spots.push({ id: 'room:back', label: 'Back of the room', kind: 'room', eye: pt(back.x, back.y, eye), lookAt: pt(cx, 0, 5) });

  for (const c of cameras) spots.push({ id: `camera:${c.id}`, label: c.label, kind: 'camera', eye: c.position, lookAt: c.lookAt, subjectId: c.id });
  return spots;
}

// ---------- labels ----------

function labelsFor(design: Design, solids: Solid[], cameras: CameraPose[]): RoomLabel[] {
  const out: RoomLabel[] = [];
  for (const c of cameras) {
    const text = c.framing ? `${c.label}, ${Math.round(c.zoom * 10) / 10}x` : c.label;
    const up = c.mount === 'ceiling' ? -0.9 : 0.9;
    out.push({ id: `camera:${c.id}`, kind: 'camera', subjectId: c.id, anchor: pt(c.position.xFt, c.position.yFt, c.position.zFt + up), text, lines: [text], status: c.status });
    for (const w of c.crops) {
      const [tl, tr] = w.corners;
      const anchor = pt((tl.xFt + tr.xFt) / 2, (tl.yFt + tr.yFt) / 2, (tl.zFt + tr.zFt) / 2);
      const lines = w.text.split('. ');
      out.push({ id: `crop:${w.id}`, kind: 'crop', subjectId: w.sourceId, anchor, text: lines[0], lines, status: w.status });
    }
  }
  // A target with a crop label in this Scene is already named there; one name per thing keeps the room readable.
  const cropped = new Set(cameras.flatMap((c) => c.crops.map((w) => w.targetId)));
  for (const s of solids) {
    if (s.from === 'target' && cropped.has(s.id)) continue;
    const b = s.bounds;
    // A table's name sits at its front end, clear of whatever rests on its middle.
    const yAt = s.kind === 'table' ? b.yFt + Math.min(0.4, b.depthFt / 2) : b.yFt + b.depthFt / 2;
    const anchor = pt(b.xFt + b.widthFt / 2, yAt, b.zFt + b.heightFt + 0.3);
    out.push({ id: `${s.from}:${s.id}`, kind: s.from, subjectId: s.id, anchor, text: s.label, lines: [s.label], status: s.status ?? 'idle' });
  }
  for (const t of design.room.targets.filter((t) => t.kind === 'room' && !cropped.has(t.id)))
    out.push({ id: `target:${t.id}`, kind: 'target', subjectId: t.id, anchor: pt(t.xFt, t.yFt, t.zFt), text: t.label, lines: [t.label], status: 'idle' });
  return out;
}

// ---------- the model ----------

/** Everything a layer needs to draw one Scene of the room, in feet. `checks` are the Design's current results. */
export function roomModel(design: Design, sceneId: string, checks: CheckResult[]): RoomModel {
  const room = design.room;
  const scChecks = sceneChecks(design, sceneId, checks);
  const cameras = cameraPoses(design, sceneId, scChecks);
  const crops = cameras.flatMap((c) => c.crops);
  const shown = new Set(crops.flatMap((c) => c.showsKeepOut));
  const solids: Solid[] = [
    ...room.targets.map((t) => targetSolid(t, room)).filter((s): s is Solid => !!s),
    ...room.keepOut.map((k) => keepOutSolid(k, shown.has(k.id) ? 'fail' : 'pass')),
  ];
  return {
    sceneId,
    sceneLabel: sceneName(design, sceneId),
    shell: roomShell(room),
    solids,
    cameras,
    crops,
    labels: labelsFor(design, solids, cameras),
    spots: walkSpots(design, solids, cameras),
    sceneChecks: scChecks,
  };
}
