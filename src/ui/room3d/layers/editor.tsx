// Editor layer: takes over the built-in 'drag'. In Overview, drag a camera or a target across the
// floor (snap 0.25 ft, clamp to the room, Esc cancels, live Checks on a preview, one commit on
// release), nudge the selected one with the arrow keys, and set a camera's height in the side panel.
// A hover outline and a grab cursor show what can be moved; the selected camera's floor footprint is
// drawn while its view is shown. The toolbar gets the camera view switches (All / Selected / None and
// Clean view), the side column a camera list with one eye button per camera. Display switches never
// change the Design; hidden views still count in the Checks.
import * as THREE from 'three';
import { useEffect, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { Design } from '../../../contract';
import type { PointFt } from '../../../optics';
import type { DragPreview, Layer, LayerCtx, LayerDef, LayerPanelProps, RoomPointer, RoomScene } from '../RoomScene';
import { clearGroup } from '../RoomScene';
import { dirFromThree, toThree } from '../coords';
import { eyePress, floorFootprint, moveCamera, moveTarget, nudge, nudgeStep, setCameraHeight, showsView } from '../edit';
import { overlaysOn, type ShowState } from '../show';
import { SNAP_FT, STATUS_COLOR, type Status } from '../types';
import './editor.css';

type Grab = { kind: 'camera' | 'target'; id: string; planeZ: number; dx: number; dy: number; base: Design; last: Design };

const HOVER_COLOR = 0x9cc3ff;
const SELECT_COLOR = 0x4d90fe;
const v3 = (p: PointFt) => new THREE.Vector3(...toThree(p));

/** A wire box around a Design-axes box (lowest corner plus size), a little larger so it clears the shape. */
function outlineBox(min: PointFt, size: { x: number; y: number; z: number }, color: number, opacity: number): THREE.LineSegments {
  const pad = 0.12;
  const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(size.x + pad * 2, size.z + pad * 2, size.y + pad * 2));
  const mat = new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity, depthTest: false });
  const l = new THREE.LineSegments(geo, mat);
  l.renderOrder = 12;
  l.position.copy(v3({ xFt: min.xFt + size.x / 2, yFt: min.yFt + size.y / 2, zFt: min.zFt + size.z / 2 }));
  return l;
}

/** The selected camera's floor footprint: a faint fill with a dashed edge (lines only in the Scan look). */
function footprintObject(pts: { xFt: number; yFt: number }[], color: number, scan: boolean): THREE.Group {
  const g = new THREE.Group();
  g.name = 'footprint';
  const z = 0.03;
  const ring = pts.map((p) => v3({ xFt: p.xFt, yFt: p.yFt, zFt: z }));
  const edge = new THREE.BufferGeometry().setFromPoints([...ring, ring[0]]);
  const dashed = new THREE.LineDashedMaterial({ color, dashSize: 0.45, gapSize: 0.25, transparent: !scan, opacity: scan ? 1 : 0.75, depthWrite: false });
  const line = new THREE.Line(edge, dashed);
  line.computeLineDistances();
  line.renderOrder = 6;
  g.add(line);
  if (!scan) {
    // A fan from the centre; the footprint is a section of the view cone, so it is close to convex.
    const c = pts.reduce((a, p) => ({ xFt: a.xFt + p.xFt / pts.length, yFt: a.yFt + p.yFt / pts.length }), { xFt: 0, yFt: 0 });
    const verts = [v3({ ...c, zFt: z }), ...ring];
    const idx: number[] = [];
    for (let i = 1; i <= ring.length; i++) idx.push(0, i, (i % ring.length) + 1);
    const geo = new THREE.BufferGeometry().setFromPoints(verts);
    geo.setIndex(idx);
    const fill = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    fill.renderOrder = 5;
    g.add(fill);
  }
  return g;
}

/** Plan directions of the current view, for the arrow keys: where it looks, and the screen's right. */
function viewPlan(room: RoomScene): { forward: [number, number]; right: [number, number] } {
  const q = room.camera.quaternion;
  const look = dirFromThree(room.camera.getWorldDirection(new THREE.Vector3()));
  let forward: [number, number] = [look[0], look[1]];
  if (Math.hypot(...forward) < 0.2) {
    // Looking almost straight down: the top of the screen is "away".
    const up = dirFromThree(new THREE.Vector3(0, 1, 0).applyQuaternion(q));
    forward = [up[0], up[1]];
  }
  const r = dirFromThree(new THREE.Vector3(1, 0, 0).applyQuaternion(q));
  return { forward, right: [r[0], r[1]] };
}

function typingIn(el: EventTarget | null): boolean {
  const t = el as HTMLElement | null;
  if (!t || !t.tagName) return false;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) return true;
  return !!t.closest?.('[role="tablist"], [role="slider"], [role="radiogroup"], [role="listbox"], [role="menu"]');
}

class EditorLayer implements Layer {
  readonly id = 'editor';
  readonly group = new THREE.Group();
  private grab: Grab | null = null;
  private key = '';
  private readonly onKeyDown: (e: KeyboardEvent) => void;

  constructor(private readonly room: RoomScene) {
    this.group.name = 'editor';
    this.onKeyDown = (e) => this.arrowKey(e);
    window.addEventListener('keydown', this.onKeyDown);
  }

  update(ctx: LayerCtx): void {
    const { ui, model } = ctx;
    const overview = ui.view === 'overview';
    const on = overlaysOn(ui);
    const hovered = overview && ui.hoverId && ui.hoverId !== ui.selectedId ? ui.hoverId : null;
    const selected = overview && on ? ui.selectedId : null;
    const cam = selected ? model.cameras.find((c) => c.id === selected) : undefined;
    const reach = cam && showsView(ui, model.cameras, cam.id) ? floorFootprint(cam, model.shell) : [];
    const key = JSON.stringify([hovered, selected, ui.look, reach, cam?.status, this.boxOf(ctx, hovered), this.boxOf(ctx, selected)]);
    if (key === this.key) return;
    this.key = key;
    clearGroup(this.group);
    if (reach.length > 2 && cam) this.group.add(footprintObject(reach, STATUS_COLOR[cam.status], ui.look === 'scan'));
    const sel = this.boxOf(ctx, selected);
    if (sel) this.group.add(outlineBox(sel.min, sel.size, SELECT_COLOR, 1));
    const hov = this.boxOf(ctx, hovered);
    if (hov) this.group.add(outlineBox(hov.min, hov.size, HOVER_COLOR, 0.95));
  }

  /** The box around a camera body or a target's solid, in Design feet. */
  private boxOf(ctx: LayerCtx, id: string | null): { min: PointFt; size: { x: number; y: number; z: number } } | null {
    if (!id) return null;
    const cam = ctx.model.cameras.find((c) => c.id === id);
    if (cam) {
      const s = 0.7;
      return { min: { xFt: cam.position.xFt - s / 2, yFt: cam.position.yFt - s / 2, zFt: cam.position.zFt - s / 2 }, size: { x: s, y: s, z: s } };
    }
    const solid = ctx.model.solids.find((s) => s.from === 'target' && s.id === id);
    if (solid) {
      const b = solid.bounds;
      return { min: { xFt: b.xFt, yFt: b.yFt, zFt: b.zFt }, size: { x: b.widthFt, y: b.depthFt, z: b.heightFt } };
    }
    const t = ctx.design.room.targets.find((x) => x.id === id);
    if (t) return { min: { xFt: t.xFt - 0.3, yFt: t.yFt - 0.3, zFt: t.zFt - 0.3 }, size: { x: 0.6, y: 0.6, z: 0.6 } };
    return null;
  }

  pointer(e: RoomPointer, ctx: LayerCtx) {
    if (ctx.ui.view !== 'overview') {
      if (e.type === 'hover' && ctx.ui.hoverId) ctx.act.setUi({ hoverId: null });
      return;
    }
    switch (e.type) {
      case 'hover': {
        const hit = e.pick();
        const id = hit && (hit.kind === 'camera' || hit.kind === 'target') ? hit.id : null;
        if (id !== ctx.ui.hoverId) ctx.act.setUi({ hoverId: id });
        ctx.room.setCursor(id ? 'grab' : null);
        return;
      }
      case 'down': {
        if (e.button !== 0) return;
        const hit = e.pick();
        if (!hit || (hit.kind !== 'camera' && hit.kind !== 'target')) return;
        const kind: 'camera' | 'target' = hit.kind === 'camera' ? 'camera' : 'target';
        const base = ctx.baseDesign;
        const at: PointFt | undefined = kind === 'camera' ? base.cameras.find((c) => c.id === hit.id) : base.room.targets.find((t) => t.id === hit.id);
        if (!at) return;
        this.grab = { kind, id: hit.id, planeZ: hit.point.zFt, dx: at.xFt - hit.point.xFt, dy: at.yFt - hit.point.yFt, base, last: base };
        const drag: DragPreview = { kind, id: hit.id };
        // Picking a camera also makes it the current camera, so the Camera view and "Selected" follow it.
        ctx.act.setUi(kind === 'camera' ? { selectedId: hit.id, cameraId: hit.id, drag } : { selectedId: hit.id, drag });
        ctx.room.setCursor('grabbing');
        return 'claim' as const;
      }
      case 'move': {
        const g = this.grab;
        if (!g) return;
        const p = e.hitPlane(g.planeZ);
        if (!p) return;
        const to = { xFt: p.xFt + g.dx, yFt: p.yFt + g.dy };
        const next = g.kind === 'camera' ? moveCamera(g.base, g.id, to) : moveTarget(g.base, g.id, to);
        if (next === g.last) return;
        g.last = next;
        ctx.act.preview(next === g.base ? null : next, { kind: g.kind, id: g.id });
        return;
      }
      case 'up': {
        const g = this.grab;
        this.grab = null;
        ctx.room.setCursor(ctx.ui.hoverId ? 'grab' : null);
        if (!g) return;
        if (g.last !== g.base) ctx.act.commit(g.last);
        else ctx.act.preview(null);
        ctx.act.setUi({ drag: null });
        return;
      }
      case 'cancel': {
        this.grab = null;
        ctx.room.setCursor(null);
        ctx.act.preview(null);
        ctx.act.setUi({ drag: null });
        return;
      }
      case 'click': {
        const hit = e.pick();
        if (!hit || (hit.kind !== 'camera' && hit.kind !== 'target')) ctx.act.setUi({ selectedId: null });
        return;
      }
    }
  }

  onKey(e: KeyboardEvent, ctx: LayerCtx) {
    if (e.key === 'Escape' && ctx.ui.selectedId) {
      ctx.act.setUi({ selectedId: null });
      return true;
    }
  }

  /** Arrow keys nudge the selected camera or target one snap step (Shift: 1 ft). One commit per press. */
  private arrowKey(e: KeyboardEvent): void {
    if (!e.key.startsWith('Arrow') || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const ctx = this.room.context;
    if (!ctx || ctx.ui.view !== 'overview' || !ctx.ui.selectedId || this.room.dragging || ctx.ui.drag) return;
    if (typingIn(e.target) || !this.room.container.isConnected || this.room.container.offsetParent === null) return;
    const id = ctx.ui.selectedId;
    const base = ctx.baseDesign;
    const kind = base.cameras.some((c) => c.id === id) ? 'camera' : base.room.targets.some((t) => t.id === id) ? 'target' : null;
    if (!kind) return;
    const step = nudgeStep(e.key, viewPlan(this.room), e.shiftKey);
    if (!step) return;
    e.preventDefault();
    const next = nudge(base, kind, id, step);
    if (next !== base) ctx.act.commit(next);
  }

  dispose(): void {
    this.grab = null;
    window.removeEventListener('keydown', this.onKeyDown);
    clearGroup(this.group);
  }
}

// ---------- panels ----------

const STATUS_WORD: Record<Status | 'idle', string> = { pass: 'Checks pass', warn: 'Has a warning', fail: 'A Check fails', idle: 'Frames nothing here' };
const feet = (v: number) => `${Math.round(v * 100) / 100} ft`;

function EyeIcon({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {!on && <path d="M3 3l18 18" />}
    </svg>
  );
}

/** Toolbar: "Camera views: All / Selected / None" and the Clean view switch. */
function ViewsBar({ ui, act }: LayerPanelProps) {
  const set = (show: Partial<ShowState>) => act.setUi({ show: { ...ui.show, ...show } });
  const views: { id: ShowState['views']; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'selected', label: 'Selected' },
    { id: 'none', label: 'None' },
  ];
  return (
    <div className="r3-group r3e-views">
      <span className="r3-cap" id="r3e-views-cap">
        Camera views
      </span>
      <div className="seg" role="group" aria-labelledby="r3e-views-cap">
        {views.map((v) => {
          const on = !ui.show.clean && ui.show.views === v.id;
          return (
            <button key={v.id} type="button" className={on ? 'on' : ''} aria-pressed={on} onClick={() => set({ views: v.id, clean: false })}>
              {v.label}
            </button>
          );
        })}
      </div>
      <button type="button" className={`btn r3e-clean${ui.show.clean ? ' on' : ''}`} aria-pressed={ui.show.clean} onClick={() => set({ clean: !ui.show.clean })}>
        Clean view
      </button>
    </div>
  );
}

/** Side column: one row per camera (select it, see its zoom and Check colour, show or hide its view), then the selection's position and height. */
function CamerasPanel({ ui, act, model, design, baseDesign }: LayerPanelProps) {
  const ids = model.cameras.map((c) => c.id);
  const press = (id: string, visible: boolean) => {
    const r = eyePress(ui.show, ids, id, visible);
    act.setUi(r.select ? { show: r.show, selectedId: r.select, cameraId: r.select } : { show: r.show });
  };
  const selCam = design.cameras.find((c) => c.id === ui.selectedId);
  const selTarget = selCam ? undefined : design.room.targets.find((t) => t.id === ui.selectedId);
  return (
    <section className="r3e-panel" aria-label="Cameras">
      <h2>Cameras</h2>
      <ul className="r3e-list">
        {model.cameras.map((c) => {
          const visible = showsView(ui, model.cameras, c.id);
          const picked = ui.selectedId === c.id;
          return (
            <li key={c.id} className={picked ? 'on' : ''}>
              <button
                type="button"
                className="r3e-row"
                aria-current={picked ? 'true' : undefined}
                onClick={() => act.setUi({ selectedId: c.id, cameraId: c.id })}
                onPointerEnter={() => act.setUi({ hoverId: c.id })}
                onPointerLeave={() => ui.hoverId === c.id && act.setUi({ hoverId: null })}
              >
                <i className="r3e-dot" data-status={c.status} aria-hidden="true" />
                <span className="r3e-name">{c.label}</span>
                <span className="r3e-zoom">{c.framing ? `${Math.round(c.zoom * 10) / 10}x` : 'Idle'}</span>
                <span className="r3e-sr">{`, ${STATUS_WORD[c.status]}`}</span>
              </button>
              <button
                type="button"
                className="r3e-eye"
                aria-pressed={visible}
                aria-label={`Show ${c.label}'s view`}
                title={visible ? `Hide ${c.label}'s view` : `Show ${c.label}'s view`}
                onClick={() => press(c.id, visible)}
              >
                <EyeIcon on={visible} />
              </button>
            </li>
          );
        })}
      </ul>
      {selCam && <CameraFields key={selCam.id} cameraId={selCam.id} design={design} baseDesign={baseDesign} act={act} />}
      {selTarget && (
        <div className="r3e-fields">
          <b>{selTarget.label}</b>
          <span className="r3e-dim">{`Position: x ${feet(selTarget.xFt)}, y ${feet(selTarget.yFt)}`}</span>
          <span className="r3e-dim">Arrow keys move it 0.25 ft, Shift for 1 ft.</span>
        </div>
      )}
      {!selCam && !selTarget && <p className="r3e-dim">Click a camera or a target to move it. Hidden views still count in the Checks.</p>}
    </section>
  );
}

function CameraFields({ cameraId, design, baseDesign, act }: { cameraId: string; design: Design; baseDesign: Design; act: LayerPanelProps['act'] }) {
  const cam = design.cameras.find((c) => c.id === cameraId)!;
  const ceiling = design.room.ceilingFt;
  const [draft, setDraft] = useState(String(cam.zFt));
  useEffect(() => setDraft(String(cam.zFt)), [cam.zFt]);
  const commit = (z: number) => {
    const next = setCameraHeight(baseDesign, cameraId, z);
    if (next !== baseDesign) act.commit(next);
    else setDraft(String(cam.zFt));
  };
  const onKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') commit(Number(draft));
    else if (e.key === 'Escape') setDraft(String(cam.zFt));
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      commit(cam.zFt + (e.key === 'ArrowUp' ? SNAP_FT : -SNAP_FT));
    }
  };
  return (
    <div className="r3e-fields">
      <b>{cam.label}</b>
      <span className="r3e-dim">{`Position: x ${feet(cam.xFt)}, y ${feet(cam.yFt)}`}</span>
      <div className="r3e-height">
        <label htmlFor={`r3e-h-${cameraId}`}>Height</label>
        <button type="button" className="btn" aria-label="Lower 0.25 ft" disabled={cam.zFt <= 0.5} onClick={() => commit(cam.zFt - SNAP_FT)}>
          −
        </button>
        <input
          id={`r3e-h-${cameraId}`}
          type="text"
          inputMode="decimal"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKey}
          onBlur={() => (Number(draft) !== cam.zFt ? commit(Number(draft)) : undefined)}
        />
        <span className="r3e-dim">ft</span>
        <button type="button" className="btn" aria-label="Raise 0.25 ft" disabled={cam.zFt >= ceiling} onClick={() => commit(cam.zFt + SNAP_FT)}>
          +
        </button>
      </div>
      <span className="r3e-dim">{`Ceiling ${feet(ceiling)}. Arrow keys move it 0.25 ft, Shift for 1 ft.`}</span>
    </div>
  );
}

const editor: LayerDef = {
  id: 'editor',
  order: 40,
  replaces: ['drag'],
  create: (room) => new EditorLayer(room),
  Panel: CamerasPanel,
  panelSlot: 'side',
  notes: (ctx) => (ctx.ui.show.clean ? ['Clean view. Checks still run.'] : []),
};

class EmptyLayer implements Layer {
  readonly id = 'editor-views';
  readonly group = new THREE.Group();
  update(): void {}
  dispose(): void {}
}

const switches: LayerDef = { id: 'editor-views', order: 41, create: () => new EmptyLayer(), Panel: ViewsBar, panelSlot: 'toolbar' };

export default [editor, switches];
