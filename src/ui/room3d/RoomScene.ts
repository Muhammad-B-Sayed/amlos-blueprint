// The 3D room's engine: one renderer, one scene, one camera with camera-controls, a render loop
// that only draws when something changed, a layer registry and one pointer router.
// Layers draw everything; this file draws nothing itself. Room3D.tsx discovers and mounts the layers.
import * as THREE from 'three';
import CameraControls from 'camera-controls';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import type { ComponentType } from 'react';
import type { CheckResult, Design } from '../../contract';
import type { PointFt, Vec3 } from '../../optics';
import { dirFromThree, fromThree, toThree } from './coords';
import type { RoomModel } from './types';
import type { Venue } from './venue';
import type { ShowState } from './show';
import type { LineUp as ScanLineUp } from './capture/lineup';

CameraControls.install({ THREE });

// ---------- state shared with layers ----------

export type ViewMode = 'overview' | 'walk' | 'camera';
export type LookMode = 'model' | 'scan';

/** What is being dragged and the Design it would make. Set while a drag runs; the Checks rerun on it. */
export type DragPreview = { kind: 'camera' | 'target' | 'zoom'; id: string };

export type UiState = {
  view: ViewMode;
  look: LookMode;
  selectedId: string | null; // a camera id or a target id
  hoverId: string | null;
  cameraId: string | null; // the camera the Camera view looks through
  spotId: string | null; // the Walk spot (WalkSpot.id)
  eyeFt: number; // Walk eye height in feet
  drag: DragPreview | null;
  resetTick: number; // goes up when the person presses Reset view
  show: ShowState; // which overlays are drawn (show.ts): use showsCamera(ui, id) and overlaysOn(ui)
  /** Full screen: the 3D view fills the window and the Checks panel is hidden. Display state only. */
  full?: boolean;
  /** The scan the Scan look shows, set by the scan layer once one starts loading. Display state only. */
  scan?: { source: 'ready' | 'imported'; name: string } | null;
};

/** A ready-made scan for Room3D's `scan` prop (room.html's sample), with its saved line-up. */
export type ReadyScan = {
  id: string;
  url: string;
  fileName: string;
  /** Raw scan coordinates to the room, as in capture/lineup.ts. */
  lineUp: ScanLineUp;
  /** Shown whenever the scan is on screen, such as "Sample scan: ... CC BY 4.0". */
  credit: string | null;
};

/** One 360 photo of the real room, taken at a known spot. */
export type PanoSpot = {
  id: string;
  label: string;
  /** An equirectangular picture (twice as wide as it is tall). */
  url: string;
  /** Where the photo was taken, in Design feet. */
  eye: { xFt: number; yFt: number; zFt: number };
  /** Plan angle, in degrees from +x toward +y, that the middle column of the picture looks along. */
  headingDeg: number;
};

/**
 * 360 photos of the real room. With them the Scan look shows the photo around the eye at each spot
 * and jumps between spots, the way a street view does. The Design must be sized to that room.
 */
export type ReadyPanos = {
  /** Illustrations are for looking around only. Never project a camera or a Check onto them. */
  generated?: boolean;
  id: string;
  spots: PanoSpot[];
  /** Shown whenever a photo is on screen, such as "360 photos: ... CC BY-SA 4.0". */
  credit: string | null;
};

export type RoomActions = {
  /** Change UI state. Only the fields given change. */
  setUi(patch: Partial<UiState>): void;
  /** Show a Design without committing it (a drag in progress). The Checks rerun on it at most once a frame. null ends the preview. */
  preview(next: Design | null, drag?: DragPreview): void;
  /** Commit a Design: one onChange to the host and one Undo step. Ends any preview. */
  commit(next: Design): void;
};

export type LayerCtx = {
  model: RoomModel; // built from `design` and `checks`
  design: Design; // what is on screen: the preview while dragging, else the committed Design
  baseDesign: Design; // the committed Design; build edits from this, never from a preview
  checks: CheckResult[]; // runChecks(design)
  sceneId: string;
  ui: UiState;
  act: RoomActions;
  room: RoomScene;
  /** Room3D's ready-made scan, if any. */
  scan?: ReadyScan | null;
  /** A real building drawn in place of the plain box in the Model look. Display only. */
  venue?: Venue | null;
  /** Room3D's ready-made 360 photos, if any. */
  panos?: ReadyPanos | null;
};

// ---------- pointer events ----------

/** A pointer event as a ray in feet. Every layer sees the same thing, whatever the view. */
export type RoomPointer = {
  type: 'down' | 'move' | 'up' | 'cancel' | 'hover' | 'click';
  ray: { origin: PointFt; dir: Vec3 }; // Design axes, dir is a unit vector
  three: THREE.Ray; // the same ray in three.js units
  ndc: { x: number; y: number }; // -1..1 inside the drawn viewport
  button: number;
  shiftKey: boolean;
  native: PointerEvent | KeyboardEvent | null;
  /** Where the ray meets the horizontal plane at height zFt (0 is the floor), or null if it never does. */
  hitPlane(zFt?: number): PointFt | null;
  /** The nearest mesh tagged with userData.pick, from any layer. */
  pick(): PickHit | null;
};

/** What a layer tags a mesh with so the router can pick it: `mesh.userData.pick = { kind, id }`. */
export type PickTag = { kind: 'camera' | 'target' | 'keep-out' | 'floor' | 'wall' | (string & {}); id: string };
export type PickHit = PickTag & { point: PointFt; distanceFt: number; object: THREE.Object3D };

/**
 * 'claim': this layer owns the gesture (only on 'down'). Orbit stops until 'up' or 'cancel', and
 * only this layer hears 'move', 'up' and 'cancel'. 'handled': stop offering this event to layers below.
 */
export type PointerReply = 'claim' | 'handled' | void;

// ---------- layers ----------

export interface Layer {
  readonly id: string;
  /** Everything the layer draws. RoomScene adds it to the scene and removes it on dispose. */
  readonly group: THREE.Group;
  /** Called whenever the model, the Design, the Checks or UI state change. Rebuild or restyle here. */
  update(ctx: LayerCtx): void;
  /** Called every animation frame. Return true while it animates, so the next frame is drawn too. */
  frame?(dt: number, ctx: LayerCtx): boolean | void;
  /** Pointer events, offered to layers from the highest order down. */
  pointer?(e: RoomPointer, ctx: LayerCtx): PointerReply;
  /** Escape while nothing is dragged. Return true if handled. */
  onKey?(e: KeyboardEvent, ctx: LayerCtx): boolean | void;
  dispose(): void;
}

/** Props for a layer's optional React panel. */
export type LayerPanelProps = Omit<LayerCtx, 'room'> & { room: RoomScene | null };

/**
 * One layer as a module. Room3D finds every file in src/ui/room3d/layers/ whose default export is a
 * LayerDef (or an array of them) and registers it. A def with the id of an existing layer, or one
 * listed in `replaces`, takes that layer's place.
 */
export type LayerDef = {
  id: string;
  /** Pointer order and draw order hint. Higher hears pointer events first. Built-ins: views -10, shell 0, solids 10, cameras 20, labels 30, drag 40. */
  order?: number;
  replaces?: string[];
  /** 'look:scan' turns on the Scan look switch. 'ui:spots' hides Room3D's built-in Walk spot bar (the layer draws its own). */
  provides?: ('look:scan' | 'ui:spots')[];
  create(room: RoomScene): Layer;
  /** Optional React panel: 'side' sits in the right column, 'toolbar' at the end of the toolbar, 'overlay' over the canvas. */
  Panel?: ComponentType<LayerPanelProps>;
  panelSlot?: 'side' | 'toolbar' | 'overlay';
  /** Plain on-screen notes this layer needs right now, such as "3D estimate, not a Check". */
  notes?(ctx: Omit<LayerCtx, 'room'>): string[];
};

// ---------- camera moves ----------

/** 'orbit': drag turns around the target, wheel zooms, right drag pans. 'look': drag turns the head in place. 'locked': no input. */
export type ControlMode = 'orbit' | 'look' | 'locked';

export type ViewPose = {
  eye: PointFt;
  target: PointFt;
  fovDeg: number;
  /** Width over height of the drawn picture. A number letterboxes the canvas to it (Camera view); null fills the canvas. */
  letterbox: number | null;
  controls: ControlMode;
  near?: number;
};

type Rect = { x: number; y: number; w: number; h: number };

const MAX_SCAN_PIXEL_RATIO = 1.5;
const MODEL_PIXEL_BUDGET = 4_000_000;
const CLICK_SLOP_PX = 5;

export class RoomScene {
  readonly container: HTMLElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 1, 0.1, 500);
  readonly controls: CameraControls;
  readonly labels: CSS2DRenderer;

  private layers: { layer: Layer; order: number }[] = [];
  private ctx: LayerCtx | null = null;
  private dirty = true;
  private raf = 0;
  private last = 0;
  private size = { w: 1, h: 1 };
  private fov = { from: 40, to: 40, t: 1 };
  private box = { from: null as number | null, to: null as number | null, t: 1 };
  private controlMode: ControlMode = 'orbit';
  private owner: Layer | null = null;
  private down: { x: number; y: number; id: number } | null = null;
  private raycaster = new THREE.Raycaster();
  private observer: ResizeObserver;
  private disposed = false;
  private onDomDown: (e: PointerEvent) => void;
  private onDomMove: (e: PointerEvent) => void;
  private onDomUp: (e: PointerEvent) => void;
  private onDomLeave: () => void;
  private onKey: (e: KeyboardEvent) => void;

  constructor(container: HTMLElement) {
    this.container = container;
    // antialias off and no alpha: what the Gaussian splat renderer (Spark) expects.
    this.renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x121418, 1);
    this.renderer.autoClear = false;
    this.renderer.domElement.className = 'r3-canvas';
    container.appendChild(this.renderer.domElement);

    this.labels = new CSS2DRenderer();
    this.labels.domElement.className = 'r3-labels';
    container.appendChild(this.labels.domElement);

    this.scene.background = new THREE.Color(0x121418);
    this.controls = new CameraControls(this.camera, this.renderer.domElement);
    this.controls.smoothTime = 0.35;
    this.controls.draggingSmoothTime = 0.08;
    this.controls.addEventListener('update', () => this.invalidate());
    this.setControls('orbit');

    // Capture-phase listeners on the container run before camera-controls (on the canvas), so a layer can claim a drag first.
    this.onDomDown = (e) => this.handleDown(e);
    this.onDomMove = (e) => this.handleMove(e);
    this.onDomUp = (e) => this.handleUp(e);
    this.onDomLeave = () => this.ctx && this.offer('hoverleave');
    this.onKey = (e) => this.handleKey(e);
    container.addEventListener('pointerdown', this.onDomDown, true);
    container.addEventListener('pointermove', this.onDomMove, true);
    container.addEventListener('pointerup', this.onDomUp, true);
    container.addEventListener('pointercancel', this.onDomUp, true);
    container.addEventListener('pointerleave', this.onDomLeave);
    window.addEventListener('keydown', this.onKey);

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.resize();
    this.raf = requestAnimationFrame((t) => this.tick(t));
  }

  // ---------- layers ----------

  /** Adds a layer. A layer with the same id is disposed and replaced. */
  addLayer(layer: Layer, order = 0): void {
    this.removeLayer(layer.id);
    this.layers.push({ layer, order });
    this.layers.sort((a, b) => a.order - b.order);
    this.scene.add(layer.group);
    if (this.ctx) layer.update(this.ctx);
    this.invalidate();
  }

  removeLayer(id: string): void {
    const at = this.layers.findIndex((l) => l.layer.id === id);
    if (at < 0) return;
    const [{ layer }] = this.layers.splice(at, 1);
    if (this.owner === layer) this.release();
    this.scene.remove(layer.group);
    layer.dispose();
    this.invalidate();
  }

  getLayer<T extends Layer = Layer>(id: string): T | undefined {
    return this.layers.find((l) => l.layer.id === id)?.layer as T | undefined;
  }

  layerIds(): string[] {
    return this.layers.map((l) => l.layer.id);
  }

  /** New model, Design, Checks or UI state: every layer updates, then one frame is drawn. */
  setContext(ctx: Omit<LayerCtx, 'room'>): void {
    const lookChanged = this.ctx?.ui.look !== ctx.ui.look;
    this.ctx = { ...ctx, room: this };
    if (lookChanged) this.resize();
    for (const { layer } of this.layers) layer.update(this.ctx);
    this.invalidate();
  }

  get context(): LayerCtx | null {
    return this.ctx;
  }

  // ---------- drawing ----------

  /** Ask for one more frame. Cheap; call it after changing anything in a layer's group. */
  invalidate(): void {
    this.dirty = true;
  }

  /** The drawn picture inside the canvas, in CSS pixels. Smaller than the canvas when letterboxed. */
  viewport(): Rect {
    const { w, h } = this.size;
    const aspect = this.currentLetterbox();
    if (aspect === null) return { x: 0, y: 0, w, h };
    const vw = Math.min(w, h * aspect);
    const vh = vw / aspect;
    return { x: (w - vw) / 2, y: (h - vh) / 2, w: vw, h: vh };
  }

  private currentLetterbox(): number | null {
    const { w, h } = this.size;
    const { from, to, t } = this.box;
    if (from === null && to === null) return null;
    const a = from ?? w / h;
    const b = to ?? w / h;
    return a + (b - a) * ease(t);
  }

  private resize(): void {
    const r = this.container.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width));
    const h = Math.max(1, Math.round(r.height));
    this.size = { w, h };
    // Supersample the model, including the nested camera inset. All viewports stay in CSS pixels.
    const ratio = this.ctx?.ui.look === 'model'
      ? Math.min(2, Math.max(1, Math.sqrt(MODEL_PIXEL_BUDGET / (w * h))))
      : Math.min(window.devicePixelRatio || 1, MAX_SCAN_PIXEL_RATIO);
    this.renderer.setDrawingBufferSize(w, h, ratio);
    this.renderer.domElement.style.width = `${w}px`;
    this.renderer.domElement.style.height = `${h}px`;
    this.invalidate();
  }

  private render(): void {
    const { w, h } = this.size;
    const vp = this.viewport();
    this.camera.aspect = vp.w / vp.h;
    this.camera.updateProjectionMatrix();
    const r = this.renderer;
    r.setScissorTest(false);
    r.setViewport(0, 0, w, h);
    r.setClearColor(0x0b0c0e, 1);
    r.clear();
    r.setScissorTest(true);
    r.setViewport(vp.x, h - vp.y - vp.h, vp.w, vp.h);
    r.setScissor(vp.x, h - vp.y - vp.h, vp.w, vp.h);
    r.setClearColor(0x121418, 1);
    r.clear();
    r.render(this.scene, this.camera);
    r.setScissorTest(false);
    const el = this.labels.domElement;
    el.style.left = `${vp.x}px`;
    el.style.top = `${vp.y}px`;
    this.labels.setSize(vp.w, vp.h);
    this.labels.render(this.scene, this.camera);
  }

  private tick(now: number): void {
    if (this.disposed) return;
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    let moving = this.controls.update(dt);
    moving = this.stepTweens(dt) || moving;
    if (this.ctx) for (const { layer } of this.layers) if (layer.frame?.(dt, this.ctx)) moving = true;
    if (this.dirty || moving) {
      this.dirty = false;
      this.render();
    }
    this.raf = requestAnimationFrame((t) => this.tick(t));
  }

  private stepTweens(dt: number): boolean {
    let busy = false;
    const step = (dt / Math.max(0.05, this.controls.smoothTime * 2.2)) || 0;
    if (this.fov.t < 1) {
      this.fov.t = Math.min(1, this.fov.t + step);
      this.camera.fov = this.fov.from + (this.fov.to - this.fov.from) * ease(this.fov.t);
      busy = true;
    }
    if (this.box.t < 1) {
      this.box.t = Math.min(1, this.box.t + step);
      if (this.box.t >= 1 && this.box.to === null) this.box.from = null;
      busy = true;
    }
    return busy;
  }

  // ---------- camera moves ----------

  /** Flies to a pose: eye, target, field of view and letterbox move together. animate false jumps. */
  flyTo(pose: ViewPose, animate = true): Promise<void> {
    this.setControls(pose.controls);
    this.camera.near = pose.near ?? (pose.controls === 'orbit' ? 0.1 : 0.05);
    const instant = !animate;
    this.fov = { from: this.camera.fov, to: pose.fovDeg, t: instant ? 1 : 0 };
    if (instant) this.camera.fov = pose.fovDeg;
    const fromBox = this.currentLetterbox();
    this.box = { from: fromBox, to: pose.letterbox, t: instant ? 1 : 0 };
    if (instant && pose.letterbox === null) this.box.from = null;
    let eye = pose.eye;
    let target = pose.target;
    if (pose.controls === 'look') {
      // First person: the target sits a hair in front of the eye, so turning pivots the head in place.
      const d = norm([target.xFt - eye.xFt, target.yFt - eye.yFt, target.zFt - eye.zFt]);
      target = { xFt: eye.xFt + d[0] * 0.05, yFt: eye.yFt + d[1] * 0.05, zFt: eye.zFt + d[2] * 0.05 };
    }
    if (pose.controls === 'locked') {
      // Keep the exact aim line; camera-controls orbits around the target, so put the target at the aim.
      eye = pose.eye;
    }
    this.invalidate();
    const [ex, ey, ez] = toThree(eye);
    const [tx, ty, tz] = toThree(target);
    return this.controls.setLookAt(ex, ey, ez, tx, ty, tz, animate);
  }

  /** Where the eye and target are now, in feet (end values while a move runs). */
  currentPose(): { eye: PointFt; target: PointFt } {
    const p = this.controls.getPosition(new THREE.Vector3(), true);
    const t = this.controls.getTarget(new THREE.Vector3(), true);
    return { eye: fromThree(p), target: fromThree(t) };
  }

  setControls(mode: ControlMode): void {
    this.controlMode = mode;
    const c = this.controls;
    const A = CameraControls.ACTION;
    c.enabled = mode !== 'locked' && !this.owner;
    if (mode === 'orbit') {
      c.minDistance = 3;
      c.maxDistance = 120;
      c.minPolarAngle = 0.05;
      c.maxPolarAngle = Math.PI / 2 - 0.04;
      c.azimuthRotateSpeed = 1;
      c.polarRotateSpeed = 1;
      c.dollyToCursor = true;
      c.mouseButtons.left = A.ROTATE;
      c.mouseButtons.right = A.TRUCK;
      c.mouseButtons.middle = A.DOLLY;
      c.mouseButtons.wheel = A.DOLLY;
      c.touches.one = A.TOUCH_ROTATE;
      c.touches.two = A.TOUCH_DOLLY_TRUCK;
    } else {
      c.minDistance = 0;
      c.maxDistance = Infinity;
      c.minPolarAngle = 0.35;
      c.maxPolarAngle = Math.PI - 0.35;
      c.azimuthRotateSpeed = -0.35;
      c.polarRotateSpeed = -0.35;
      c.dollyToCursor = false;
      c.mouseButtons.left = A.ROTATE;
      c.mouseButtons.right = A.NONE;
      c.mouseButtons.middle = A.NONE;
      c.mouseButtons.wheel = A.NONE;
      c.touches.one = A.TOUCH_ROTATE;
      c.touches.two = A.NONE;
    }
    this.invalidate();
  }

  get controlsMode(): ControlMode {
    return this.controlMode;
  }

  /** Sets the canvas cursor. Layers call this on hover; null goes back to the default. */
  setCursor(cursor: string | null): void {
    this.container.style.cursor = cursor ?? '';
  }

  // ---------- pointer router ----------

  /** A ray through a point on the page, in feet. Null when the point is outside the drawn viewport. */
  rayAt(clientX: number, clientY: number): { ndc: { x: number; y: number }; ray: THREE.Ray } | null {
    const r = this.container.getBoundingClientRect();
    const vp = this.viewport();
    const x = clientX - r.left - vp.x;
    const y = clientY - r.top - vp.y;
    if (x < 0 || y < 0 || x > vp.w || y > vp.h) return null;
    const ndc = { x: (x / vp.w) * 2 - 1, y: -(y / vp.h) * 2 + 1 };
    this.camera.aspect = vp.w / vp.h;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), this.camera);
    return { ndc, ray: this.raycaster.ray.clone() };
  }

  /** The nearest tagged mesh along a ray. Invisible objects and untagged ones are skipped. */
  pick(ray: THREE.Ray): PickHit | null {
    this.raycaster.ray.copy(ray);
    this.raycaster.near = 0;
    this.raycaster.far = Infinity;
    const hits = this.raycaster.intersectObjects(this.scene.children, true);
    for (const h of hits) {
      if (!(h.object as THREE.Mesh).isMesh) continue;
      let o: THREE.Object3D | null = h.object;
      let visible = true;
      let tag: PickTag | undefined;
      while (o) {
        if (!o.visible) visible = false;
        if (!tag && o.userData?.pick) tag = o.userData.pick as PickTag;
        o = o.parent;
      }
      if (visible && tag) return { ...tag, point: fromThree(h.point), distanceFt: h.distance, object: h.object };
    }
    return null;
  }

  private makeEvent(type: RoomPointer['type'], native: PointerEvent | KeyboardEvent | null, at: { ndc: { x: number; y: number }; ray: THREE.Ray }): RoomPointer {
    const ray = at.ray;
    let picked: PickHit | null | undefined;
    return {
      type,
      ray: { origin: fromThree(ray.origin), dir: dirFromThree(ray.direction) },
      three: ray,
      ndc: at.ndc,
      button: native && 'button' in native ? native.button : 0,
      shiftKey: !!native?.shiftKey,
      native,
      hitPlane: (zFt = 0) => {
        const hit = ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -zFt), new THREE.Vector3());
        return hit ? fromThree(hit) : null;
      },
      pick: () => (picked === undefined ? (picked = this.pick(ray)) : picked),
    };
  }

  private ordered(): Layer[] {
    return [...this.layers].sort((a, b) => b.order - a.order).map((l) => l.layer);
  }

  private offer(type: 'hover' | 'click' | 'hoverleave', native?: PointerEvent): void {
    if (!this.ctx) return;
    if (type === 'hoverleave') {
      // Pointer left the canvas: a hover with no ray hit.
      for (const layer of this.ordered()) layer.pointer?.({ ...this.makeEvent('hover', null, { ndc: { x: 9, y: 9 }, ray: new THREE.Ray(new THREE.Vector3(0, -1e6, 0), new THREE.Vector3(0, -1, 0)) }) }, this.ctx);
      return;
    }
    const at = native ? this.rayAt(native.clientX, native.clientY) : null;
    if (!at) return;
    const e = this.makeEvent(type, native ?? null, at);
    for (const layer of this.ordered()) if (layer.pointer?.(e, this.ctx) === 'handled') break;
  }

  private handleDown(native: PointerEvent): void {
    if (!this.ctx || this.owner) return;
    this.down = { x: native.clientX, y: native.clientY, id: native.pointerId };
    const at = this.rayAt(native.clientX, native.clientY);
    if (!at) return;
    const e = this.makeEvent('down', native, at);
    for (const layer of this.ordered()) {
      const reply = layer.pointer?.(e, this.ctx);
      if (reply === 'claim') {
        this.owner = layer;
        this.controls.enabled = false;
        native.stopPropagation();
        native.preventDefault();
        try {
          this.container.setPointerCapture(native.pointerId);
        } catch {
          /* not every browser allows capture here */
        }
        return;
      }
      if (reply === 'handled') return;
    }
  }

  private handleMove(native: PointerEvent): void {
    if (!this.ctx) return;
    if (this.owner) {
      const at = this.rayAt(native.clientX, native.clientY) ?? this.rayClamped(native);
      native.stopPropagation();
      this.owner.pointer?.(this.makeEvent('move', native, at), this.ctx);
      return;
    }
    if (native.buttons === 0) this.offer('hover', native);
  }

  private handleUp(native: PointerEvent): void {
    if (!this.ctx) return;
    if (this.owner) {
      const owner = this.owner;
      const at = this.rayAt(native.clientX, native.clientY) ?? this.rayClamped(native);
      native.stopPropagation();
      owner.pointer?.(this.makeEvent(native.type === 'pointercancel' ? 'cancel' : 'up', native, at), this.ctx);
      this.release(native.pointerId);
      this.down = null;
      return;
    }
    const d = this.down;
    this.down = null;
    if (d && native.type === 'pointerup' && Math.hypot(native.clientX - d.x, native.clientY - d.y) <= CLICK_SLOP_PX) this.offer('click', native);
  }

  /** Same ray, but with the point pulled back inside the viewport, so a drag past the edge keeps going. */
  private rayClamped(native: PointerEvent) {
    const r = this.container.getBoundingClientRect();
    const vp = this.viewport();
    const x = Math.min(r.left + vp.x + vp.w - 1, Math.max(r.left + vp.x + 1, native.clientX));
    const y = Math.min(r.top + vp.y + vp.h - 1, Math.max(r.top + vp.y + 1, native.clientY));
    return this.rayAt(x, y)!;
  }

  private release(pointerId?: number): void {
    this.owner = null;
    this.controls.enabled = this.controlMode !== 'locked';
    if (pointerId !== undefined)
      try {
        this.container.releasePointerCapture(pointerId);
      } catch {
        /* already released */
      }
  }

  private handleKey(e: KeyboardEvent): void {
    if (!this.ctx || e.key !== 'Escape') return;
    // A drag in progress is cancelled whatever has the keyboard focus (a height field keeps it after a click).
    if (this.owner) {
      const owner = this.owner;
      const c = this.viewport();
      const r = this.container.getBoundingClientRect();
      const at = this.rayAt(r.left + c.x + c.w / 2, r.top + c.y + c.h / 2)!;
      owner.pointer?.(this.makeEvent('cancel', e, at), this.ctx);
      this.release(this.down?.id);
      this.down = null;
      e.preventDefault();
      return;
    }
    const target = e.target as HTMLElement | null;
    if (target && (/^(TEXTAREA|SELECT)$/.test(target.tagName) || (target.tagName === 'INPUT' && !/^(range|checkbox|radio|button)$/.test(target.getAttribute('type') ?? 'text')))) return;
    for (const layer of this.ordered()) if (layer.onKey?.(e, this.ctx)) return;
  }

  /** True while a layer owns a drag. */
  get dragging(): boolean {
    return this.owner !== null;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.observer.disconnect();
    const c = this.container;
    c.removeEventListener('pointerdown', this.onDomDown, true);
    c.removeEventListener('pointermove', this.onDomMove, true);
    c.removeEventListener('pointerup', this.onDomUp, true);
    c.removeEventListener('pointercancel', this.onDomUp, true);
    c.removeEventListener('pointerleave', this.onDomLeave);
    window.removeEventListener('keydown', this.onKey);
    for (const { layer } of [...this.layers]) {
      this.scene.remove(layer.group);
      layer.dispose();
    }
    this.layers = [];
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
    this.labels.domElement.remove();
  }
}

const ease = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(1 - t, 3));

function norm(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

/** Disposes every geometry and material under an object. Layers call it when they rebuild or dispose. */
export function disposeTree(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose?.();
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
    else mat?.dispose?.();
    if ((o as { isCSS2DObject?: boolean }).isCSS2DObject) (o as unknown as { element: HTMLElement }).element.remove();
  });
}

/** Removes and disposes every child of a group. */
export function clearGroup(group: THREE.Group): void {
  for (const child of [...group.children]) {
    group.remove(child);
    disposeTree(child);
  }
}
