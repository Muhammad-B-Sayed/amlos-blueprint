// Blocked view (advisory). A sight line from each camera to the centre of each target it frames in
// this Scene, tested against the room's solids (as boxes from their bounds) and one movable stand-in
// person (an upright cylinder). A blocked line turns red from the blocker to the target, with a marker
// where it is cut, and a plain note in the panel. This is a 3D estimate, not a Check: it never changes
// a Check, the Design or a colour the Checks give. The stand-in person is display state of this layer.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { useSyncExternalStore } from 'react';
import type { Design } from '../../../contract';
import type { PlanPointFt } from '../../../optics';
import type { Layer, LayerCtx, LayerDef, LayerPanelProps, RoomPointer } from '../RoomScene';
import { clearGroup } from '../RoomScene';
import { toThree } from '../coords';
import { overlaysOn } from '../show';
import { showsView } from '../edit';
import { sightLines, type Point3, type SightBlocker, type SightLine } from '../sight';
import type { Solid } from '../types';
import { SNAP_FT, STATUS_COLOR } from '../types';
import './blocked.css';

// ---------- pure logic (tested in node) ----------

export const STAND_IN = { id: 'stand-in', label: 'Stand-in person', radiusFt: 0.75, heightFt: 5.75 } as const;
export const BLOCKED_NOTE = '3D estimate, not a Check';

/** The stand-in person's place on the floor, or null when it is switched off. */
export type StandIn = PlanPointFt | null;

/** Blockers from the room's solids (each as the box of its bounds) plus the stand-in person when it is on. Keep-out areas are not solid. */
export function sightBlockers(solids: Solid[], standIn: StandIn): SightBlocker[] {
  const out: SightBlocker[] = [];
  for (const s of solids) {
    if (s.kind === 'keep-out') continue;
    out.push({ ...s.bounds, id: s.id, label: s.label, targetIds: s.from === 'target' ? [s.id] : undefined, kind: 'box' });
  }
  if (standIn) out.push({ kind: 'person', id: STAND_IN.id, label: STAND_IN.label, xFt: standIn.xFt, yFt: standIn.yFt, zFt: 0, radiusFt: STAND_IN.radiusFt, heightFt: STAND_IN.heightFt });
  return out;
}

/** Every sight line in this Scene, tested against the solids and the stand-in person. */
export function blockedLines(design: Design, sceneId: string, solids: Solid[], standIn: StandIn): SightLine[] {
  return sightLines(design, sceneId, sightBlockers(solids, standIn));
}

const snap = (v: number) => Math.round(v / SNAP_FT) * SNAP_FT;

/** Snaps a floor point to 0.25 ft and keeps the whole stand-in inside the room. */
export function placeStandIn(design: Design, p: PlanPointFt): PlanPointFt {
  const r = STAND_IN.radiusFt;
  const clamp = (v: number, hi: number) => Math.min(hi - r, Math.max(r, v));
  return { xFt: clamp(snap(p.xFt), design.room.widthFt), yFt: clamp(snap(p.yFt), design.room.depthFt) };
}

/**
 * Where the stand-in first appears: beside the main target (the first one the given camera frames,
 * else the first framed at all), on a free patch of floor that blocks no line, so the picture starts
 * clear and the person can then drag it into the way.
 */
export function standInStart(design: Design, sceneId: string, solids: Solid[], cameraId: string | null): PlanPointFt {
  const lines = blockedLines(design, sceneId, solids, null);
  const main = lines.find((l) => l.cameraId === cameraId) ?? lines[0];
  const room = design.room;
  if (!main) return placeStandIn(design, { xFt: room.widthFt / 2, yFt: room.depthFt / 2 });
  const dx = main.to.xFt - main.from.xFt;
  const dy = main.to.yFt - main.from.yFt;
  const len = Math.hypot(dx, dy) || 1;
  const side = { x: -dy / len, y: dx / len }; // across the line, in plan
  const back = { x: dx / len, y: dy / len }; // past the target, away from the camera
  const clearance = STAND_IN.radiusFt + 0.25;
  const free = (p: PlanPointFt) =>
    solids.every((s) => s.kind === 'keep-out' || s.kind === 'board' || p.xFt < s.bounds.xFt - clearance || p.xFt > s.bounds.xFt + s.bounds.widthFt + clearance || p.yFt < s.bounds.yFt - clearance || p.yFt > s.bounds.yFt + s.bounds.depthFt + clearance) &&
    blockedLines(design, sceneId, solids, p).every((l, i) => l.status === lines[i].status);
  for (const d of [2.5, 3.5, 4.5, 6]) {
    for (const dir of [side, { x: -side.x, y: -side.y }, back]) {
      const p = placeStandIn(design, { xFt: main.to.xFt + dir.x * d, yFt: main.to.yFt + dir.y * d });
      if (free(p)) return p;
    }
  }
  return placeStandIn(design, { xFt: main.to.xFt + side.x * 2.5, yFt: main.to.yFt + side.y * 2.5 });
}

/** The blocked lines as plain notes, one per blocked View. */
export function blockedNotes(lines: SightLine[]): string[] {
  return lines.filter((l) => l.status === 'blocked' && l.note).map((l) => l.note!);
}

// ---------- drawing ----------

const v3 = (p: Point3) => new THREE.Vector3(...toThree(p));
const QUIET = 0xc9ccd2;
const RED = STATUS_COLOR.fail;
const MANNEQUIN = 0xb9bcc2;

function segment(a: Point3, b: Point3, color: number, opts: { opacity?: number; order: number }): THREE.Line {
  const geo = new THREE.BufferGeometry().setFromPoints([v3(a), v3(b)]);
  const see = opts.opacity !== undefined && opts.opacity < 1;
  const mat = new THREE.LineBasicMaterial({ color, transparent: see, opacity: opts.opacity ?? 1, depthTest: false, depthWrite: false });
  const l = new THREE.Line(geo, mat);
  l.renderOrder = opts.order;
  return l;
}

/** A thin solid tube, so the red part reads at any size. Opaque, so it is safe in the Scan look. */
function tube(a: Point3, b: Point3, color: number, radiusFt: number, order: number): THREE.Mesh {
  const pa = v3(a);
  const pb = v3(b);
  const len = pa.distanceTo(pb);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radiusFt, radiusFt, Math.max(len, 1e-3), 8, 1, true), new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false }));
  m.position.copy(pa).add(pb).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pb.clone().sub(pa).normalize());
  m.renderOrder = order;
  return m;
}

/** A red dot in a white halo. `scale` shrinks it in Camera view, where the eye is close to the hit. */
function marker(at: Point3, order: number, scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.position.copy(v3(at));
  g.scale.setScalar(scale);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), new THREE.MeshBasicMaterial({ color: RED, depthTest: false, depthWrite: false }));
  dot.renderOrder = order + 1;
  const halo = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false }));
  halo.renderOrder = order;
  g.add(halo, dot);
  return g;
}

/** A grey mannequin about 5.75 ft tall. Every mesh is tagged so the stand-in can be picked. */
function mannequin(at: PlanPointFt): THREE.Group {
  const g = new THREE.Group();
  g.name = 'stand-in';
  g.position.set(at.xFt, 0, at.yFt);
  const H = STAND_IN.heightFt;
  const R = STAND_IN.radiusFt;
  // Ellipsoids share one mesh. Y coordinates are fractions of standing height,
  // horizontal measurements are fractions of the tested footprint radius.
  const parts: THREE.Matrix4[] = [];
  const ellipsoid = (x: number, y: number, z: number, rx: number, ry: number, rz: number, tilt = 0) => {
    const matrix = new THREE.Matrix4().makeRotationZ(tilt);
    matrix.scale(new THREE.Vector3(rx * R, ry * H, rz * R));
    parts.push(matrix.setPosition(x * R, y * H, z * R));
  };
  const skin = new THREE.MeshStandardMaterial({ color: MANNEQUIN, roughness: 0.82, emissive: 0x65666a });
  // Turn the jaw and the torso from measured cross sections, as on the room mannequins.
  const form = (sections: number[][], depth: number) => {
    const profile = sections.map(([height, width]) => new THREE.Vector2(width * R, height * H));
    const body = new THREE.Mesh(new THREE.LatheGeometry(profile, 24), skin);
    body.scale.z = depth;
    body.userData.pick = { kind: 'stand-in', id: STAND_IN.id };
    g.add(body);
  };
  form([[0.86, 0], [0.867, 0.17], [0.89, 0.30], [0.925, 0.37], [0.96, 0.39],
    [0.984, 0.31], [0.997, 0.13], [1, 0]], 1.12);
  form([[0.457, 0], [0.47, 0.39], [0.51, 0.61], [0.55, 0.60], [0.60, 0.50],
    [0.64, 0.53], [0.72, 0.71], [0.77, 0.75], [0.80, 0.70], [0.83, 0.44], [0.844, 0.16], [0.845, 0]], 0.68);
  ellipsoid(0, 0.851, 0, 0.20, 0.043, 0.22);
  for (const side of [-1, 1]) {
    ellipsoid(side * 0.32, 0.374, 0, 0.29, 0.143, 0.33);
    ellipsoid(side * 0.32, 0.239, 0.04, 0.205, 0.032, 0.23);
    ellipsoid(side * 0.32, 0.14, -0.03, 0.214, 0.11, 0.24);
    ellipsoid(side * 0.32, 0.031, 0.16, 0.20, 0.031, 0.40);
    ellipsoid(side * 0.73, 0.788, 0, 0.217, 0.049, 0.245);
    ellipsoid(side * 0.80, 0.712, 0, 0.177, 0.092, 0.195, side * 0.08);
    ellipsoid(side * 0.85, 0.62, 0, 0.145, 0.023, 0.164);
    ellipsoid(side * 0.846, 0.55, 0.055, 0.15, 0.077, 0.16);
    ellipsoid(side * 0.844, 0.445, 0.1, 0.139, 0.048, 0.178);
  }
  const figure = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 12), skin, parts.length);
  figure.geometry.addEventListener('dispose', () => figure.dispose());
  parts.forEach((matrix, i) => figure.setMatrixAt(i, matrix));
  figure.userData.pick = { kind: 'stand-in', id: STAND_IN.id };
  g.add(figure);
  // The shape the sight test uses, as an invisible pick target so the whole column is easy to grab.
  const column = new THREE.Mesh(new THREE.CylinderGeometry(STAND_IN.radiusFt, STAND_IN.radiusFt, H, 16), new THREE.MeshBasicMaterial({ visible: false }));
  column.position.y = H / 2;
  column.userData.pick = { kind: 'stand-in', id: STAND_IN.id };
  g.add(column);
  return g;
}

/** The floor ring of the tested footprint, drawn only when overlays are on. */
function footprint(at: PlanPointFt, blocking: boolean): THREE.Line {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    pts.push(new THREE.Vector3(at.xFt + Math.cos(a) * STAND_IN.radiusFt, 0.03, at.yFt + Math.sin(a) * STAND_IN.radiusFt));
  }
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: blocking ? RED : QUIET }));
  l.renderOrder = 8;
  return l;
}

function tag(text: string, at: Point3): CSS2DObject {
  const el = document.createElement('div');
  el.className = 'r3-blocked-tag';
  el.textContent = text;
  const o = new CSS2DObject(el);
  o.position.copy(v3(at));
  o.center.set(0.5, -0.6); // just below the marker, clear of the crop label above the target
  return o;
}

// ---------- the layer ----------

export type BlockedState = { standIn: StandIn; lines: SightLine[]; drawn: number };

type Grab = { start: PlanPointFt; dx: number; dy: number };

export class BlockedLayer implements Layer {
  readonly id = 'blocked';
  readonly group = new THREE.Group();
  private ctx: LayerCtx | null = null;
  private standIn: StandIn = null;
  private grab: Grab | null = null;
  private key = '';
  private state: BlockedState = { standIn: null, lines: [], drawn: 0 };
  private listeners = new Set<() => void>();

  constructor() {
    this.group.name = 'blocked';
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  snapshot = () => this.state;

  /** Switches the stand-in person on (beside the main target) or off. */
  setStandIn(on: boolean): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.standIn = on ? standInStart(ctx.design, ctx.sceneId, ctx.model.solids, ctx.ui.cameraId) : null;
    this.rebuild(true);
  }

  /** Moves the stand-in person (scripts and tests). Snaps and clamps like a drag. */
  moveStandIn(p: PlanPointFt): void {
    if (!this.ctx) return;
    this.standIn = placeStandIn(this.ctx.design, p);
    this.rebuild(true);
  }

  update(ctx: LayerCtx): void {
    this.ctx = ctx;
    this.rebuild(false);
  }

  private rebuild(force: boolean): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const { design, sceneId, model, ui } = ctx;
    const key = JSON.stringify([design.cameras, design.room, sceneId, ui.look, ui.view, ui.show, ui.selectedId, ui.cameraId, this.standIn]);
    if (!force && key === this.key) return;
    this.key = key;
    const lines = blockedLines(design, sceneId, model.solids, this.standIn);
    clearGroup(this.group);
    const on = overlaysOn(ui);
    const scan = ui.look === 'scan';
    let drawn = 0;
    if (on) {
      for (const l of lines) {
        if (!showsView(ui, model.cameras, l.cameraId)) continue;
        drawn++;
        if (l.status === 'clear' || !l.hit) {
          // Quiet and thin. In the Scan look, an opaque grey line instead of a see-through one.
          this.group.add(segment(l.from, l.to, QUIET, { opacity: scan ? 1 : 0.55, order: 11 }));
          continue;
        }
        this.group.add(segment(l.from, l.hit, QUIET, { opacity: scan ? 1 : 0.55, order: 11 }));
        this.group.add(tube(l.hit, l.to, RED, 0.035, 12));
        // In Camera view the hit is a few feet from the eye: keep the marker about the same size on screen.
        const near = ui.view === 'camera' && ui.cameraId === l.cameraId;
        this.group.add(marker(l.hit, 13, near ? Math.min(1, (l.hitDistanceFt ?? 0) / 20) : 1));
        if (ui.view === 'camera') this.group.add(tag(`Blocked by ${l.blocker?.label ?? 'something'}`, l.hit));
      }
    }
    if (this.standIn) {
      this.group.add(mannequin(this.standIn));
      if (on) this.group.add(footprint(this.standIn, lines.some((l) => l.blocker?.id === STAND_IN.id)));
    }
    this.state = { standIn: this.standIn, lines, drawn };
    for (const fn of this.listeners) fn();
    ctx.room.invalidate();
  }

  pointer(e: RoomPointer, ctx: LayerCtx) {
    if (!this.standIn) return;
    if (this.grab) {
      if (e.type === 'move') {
        const p = e.hitPlane(0);
        if (!p) return;
        const next = placeStandIn(ctx.design, { xFt: p.xFt + this.grab.dx, yFt: p.yFt + this.grab.dy });
        if (next.xFt !== this.standIn.xFt || next.yFt !== this.standIn.yFt) {
          this.standIn = next;
          this.rebuild(true);
        }
        return;
      }
      if (e.type === 'up' || e.type === 'cancel') {
        if (e.type === 'cancel') this.standIn = this.grab.start;
        this.grab = null;
        ctx.room.setCursor(null);
        this.rebuild(true);
        return;
      }
    }
    if (ctx.ui.view !== 'overview') return;
    const onIt = () => e.pick()?.kind === 'stand-in';
    switch (e.type) {
      case 'hover':
        if (!onIt()) return;
        if (ctx.ui.hoverId) ctx.act.setUi({ hoverId: null });
        ctx.room.setCursor('grab');
        return 'handled' as const;
      case 'down': {
        if (e.button !== 0 || !onIt()) return;
        const p = e.hitPlane(0);
        if (!p) return;
        this.grab = { start: this.standIn, dx: this.standIn.xFt - p.xFt, dy: this.standIn.yFt - p.yFt };
        // RoomScene ignores Esc while an input has focus, and a claimed press keeps focus where it was.
        // Let go of this panel's switch, so Esc can cancel the drag right after switching the stand-in on.
        const focused = document.activeElement as HTMLElement | null;
        if (focused?.closest('.r3-blocked')) focused.blur();
        ctx.room.setCursor('grabbing');
        return 'claim' as const;
      }
      case 'click':
        return onIt() ? ('handled' as const) : undefined;
    }
  }

  dispose(): void {
    this.grab = null;
    this.listeners.clear();
    clearGroup(this.group);
  }
}

// ---------- the panel ----------

const EMPTY: BlockedState = { standIn: null, lines: [], drawn: 0 };
const noop = () => () => {};

function BlockedPanel({ room }: LayerPanelProps) {
  const layer = room?.getLayer<BlockedLayer>('blocked');
  const state = useSyncExternalStore(layer?.subscribe ?? noop, layer?.snapshot ?? (() => EMPTY));
  const notes = blockedNotes(state.lines);
  return (
    <section className="r3-blocked" aria-label="Blocked view">
      <h2>
        Blocked view
        <small>{BLOCKED_NOTE}</small>
      </h2>
      <label className="r3-blocked-switch">
        <input type="checkbox" checked={state.standIn !== null} disabled={!layer} onChange={(e) => layer?.setStandIn(e.target.checked)} />
        <span>Stand-in person</span>
      </label>
      {state.standIn && <p className="r3-blocked-hint">Drag the grey figure across the floor in Overview.</p>}
      {state.lines.length === 0 ? (
        <p className="r3-blocked-none">No camera frames a target in this Mode.</p>
      ) : notes.length === 0 ? (
        <p className="r3-blocked-none">No view is blocked.</p>
      ) : (
        <ul className="r3-blocked-list">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      <p className="r3-blocked-limits">Tests a straight line to the centre of each target only. Furniture counts as plain boxes.</p>
    </section>
  );
}

const def: LayerDef = {
  id: 'blocked',
  order: 50,
  create: () => new BlockedLayer(),
  Panel: BlockedPanel,
  panelSlot: 'side',
  notes(ctx) {
    if (!overlaysOn(ctx.ui)) return [];
    const drawsAny = sightLines(ctx.design, ctx.sceneId, []).some((l) => showsView(ctx.ui, ctx.model.cameras, l.cameraId));
    return drawsAny ? [BLOCKED_NOTE] : [];
  },
};
export default def;
