// The scan layer's engine: loads a Gaussian splat with Spark (imported lazily, so its code loads
// only when a scan is shown), places it with the line-up, cuts it to the room, reads its points for
// the coverage check, and draws the coverage cells and the line-up outline. The scan lives in this
// object only: never in the Design, never sent anywhere, gone on reload.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import type { Layer, LayerCtx, PointerReply, ReadyScan, RoomPointer, UiState, ViewPose } from '../RoomScene';
import { clearGroup, disposeTree } from '../RoomScene';
import { fromThree, toThree } from '../coords';
import { overlaysOn } from '../show';
import { cellCorners, coverage, type CoverageResult } from '../coverage';
import { fitScan, type FitRoom, type ScanFit } from '../fit';
import type { PointFt } from '../../../optics';
import { lineUpFromFit, lineUpMatrix, shift, toDesign, toUpright, turn, type LineUp, type Upright } from './lineup';
import { guessUpright } from './upright';
import { scanFloorFt } from './floor';
import { findingKey, showMePose, summarize } from './findings';
import { extensionOf, fileProblem, HUGE_BYTES, SPARK_FILE_TYPE, type ScanExtension } from './files';

type Spark = typeof import('@sparkjsdev/spark');
type SplatMesh = import('@sparkjsdev/spark').SplatMesh;
type SparkRenderer = import('@sparkjsdev/spark').SparkRenderer;
type SplatEditSdf = import('@sparkjsdev/spark').SplatEditSdf;
type SplatEdit = import('@sparkjsdev/spark').SplatEdit;

/** Most points read from the splat for the fit and the coverage check. */
export const MAX_POINTS = 200_000;
const MIN_OPACITY = 0.1;
/** Findings kept for the panel; the panel lists walls and floor first, ceiling advice last. */
const COVERAGE_FINDINGS = 16;

export type ScanSourceInfo = { kind: 'ready' | 'imported'; id: string; name: string; bytes: number | null; credit: string | null };

export type ScanState = {
  status: 'none' | 'loading' | 'reading' | 'ready' | 'error';
  /** 0..1 while the file loads, null when the size is unknown. */
  progress: number | null;
  error: string | null;
  source: ScanSourceInfo | null;
  splats: number;
  pointsRead: number;
  lineUp: LineUp | null;
  /** A ready scan's saved line-up. */
  saved: LineUp | null;
  /** The automatic fit on this scan, once it has run. */
  fit: { lineUp: LineUp; fit: ScanFit } | null;
  /** The line-up view is open. */
  lining: boolean;
  /** The person pressed "Looks right" (or a ready scan's saved line-up is in use). */
  accepted: boolean;
  coverage: CoverageResult | null;
  dismissed: string[];
  focusKey: string | null;
  /** Draw every thin or empty cell. Off by default: only the part chosen with "Show me" is drawn. */
  cellsOn: boolean;
  /** A file over HUGE_BYTES waiting for "Load anyway". */
  pendingHuge: { name: string; bytes: number } | null;
  /** The room the line-up aims at, from the Design. */
  room: FitRoom | null;
  /** Where the scan's floor sits under the line-up, in feet (0 is the room's floor). Null when unclear. */
  floorFt: number | null;
};

const EMPTY: ScanState = {
  status: 'none',
  progress: null,
  error: null,
  source: null,
  splats: 0,
  pointsRead: 0,
  lineUp: null,
  saved: null,
  fit: null,
  lining: false,
  accepted: false,
  coverage: null,
  dismissed: [],
  focusKey: null,
  cellsOn: false,
  pendingHuge: null,
  room: null,
  floorFt: null,
};

const COLOR = { thin: 0xf2b01e, empty: 0xff5a4f, focus: 0xffffff, outline: 0x5fd0ff, front: 0xffd34d };
/** How far the near walls and the ceiling are cut back in Overview, in feet. */
const CUT_FT = 0.9;
/** Height above which the scan is hidden in the line-up view, in feet. */
const LINEUP_CUT_FT = 5;

let sparkPromise: Promise<Spark> | null = null;
function loadSpark(): Promise<Spark> {
  if (!sparkPromise) sparkPromise = import('@sparkjsdev/spark').catch((e) => {
    sparkPromise = null;
    throw e;
  });
  return sparkPromise;
}

type Load = { url: string; fileType: string; revoke: boolean; source: ScanSourceInfo; lineUp: LineUp | null; dismissed?: string[] };

/**
 * The last scan file the person imported, kept in memory for this page visit only. The builder unmounts
 * the 3D room when another tab opens; without this the scan and its confirmed line-up would be lost on
 * the way back. Never stored, never sent anywhere; a reload forgets it.
 */
let kept: { file: File; room: FitRoom; lineUp: LineUp | null; accepted: boolean; dismissed: string[] } | null = null;

export class ScanLayer implements Layer {
  readonly id = 'scan';
  readonly group = new THREE.Group();
  private readonly room: import('../RoomScene').RoomScene;
  private state: ScanState = EMPTY;
  private listeners = new Set<() => void>();
  private spark: Spark | null = null;
  private renderer: SparkRenderer | null = null;
  private splat: SplatMesh | null = null;
  private edit: SplatEdit | null = null;
  private box: SplatEditSdf | null = null;
  private raw: Float32Array | null = null;
  private design: Float32Array | null = null;
  private loadSeq = 0;
  private disposed = false;
  private ctx: LayerCtx | null = null;
  private readyId: string | null = null;
  private overlay = new THREE.Group();
  private outline = new THREE.Group();
  private overlayKey = '';
  private outlineKey = '';
  private clipKey = '';
  private flyPending: ViewPose | null = null;
  private hot = 0;
  private lastEye = new THREE.Vector3(Infinity, 0, 0);
  private coverageTimer = 0;
  private hugeFile: File | null = null;
  /** The overlay switches before the line-up view turned on clean view. */
  private showBefore: UiState['show'] | null = null;
  private drag: { start: PointFt; base: LineUp; turning: boolean } | null = null;

  constructor(room: import('../RoomScene').RoomScene) {
    this.room = room;
    this.group.name = 'scan';
    this.overlay.name = 'scan-coverage';
    this.outline.name = 'scan-lineup';
    this.group.add(this.overlay, this.outline);
  }

  // ---------- store for the panel ----------

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  getSnapshot = () => this.state;

  private set(patch: Partial<ScanState>): void {
    this.state = { ...this.state, ...patch };
    this.remember();
    for (const fn of this.listeners) fn();
    if (this.ctx) this.update(this.ctx);
    this.room.invalidate();
  }

  // ---------- loading ----------

  /** Reads a file the person picked or dropped. Big files wait for confirmHuge(). */
  importFile(file: File, force = false): void {
    const problem = fileProblem(file.name, file.size);
    if (problem) {
      this.set({ error: problem, status: this.splat ? this.state.status : 'error', pendingHuge: null });
      return;
    }
    if (file.size > HUGE_BYTES && !force) {
      this.hugeFile = file;
      this.set({ pendingHuge: { name: file.name, bytes: file.size } });
      return;
    }
    this.hugeFile = null;
    this.imported = file;
    kept = null;
    this.loadFile(file, null, []);
  }

  private loadFile(file: File, lineUp: LineUp | null, dismissed: string[]): void {
    const ext = extensionOf(file.name) as ScanExtension;
    void this.load({
      url: URL.createObjectURL(file),
      fileType: SPARK_FILE_TYPE[ext],
      revoke: true,
      source: { kind: 'imported', id: `file:${file.name}:${file.size}:${file.lastModified}`, name: file.name, bytes: file.size, credit: null },
      lineUp,
      dismissed,
    });
  }
  /** The imported file on screen, so its line-up can be remembered across a remount. */
  private imported: File | null = null;
  private restoreTried = false;

  /** Keeps the module's memory of the imported scan in step with what is on screen. */
  private remember(): void {
    const s = this.state;
    if (!this.imported || s.source?.kind !== 'imported' || s.status !== 'ready' || !s.room) return;
    kept = { file: this.imported, room: s.room, lineUp: s.lineUp, accepted: s.accepted, dismissed: s.dismissed };
  }

  confirmHuge(load: boolean): void {
    const f = this.hugeFile;
    this.hugeFile = null;
    this.set({ pendingHuge: null });
    if (load && f) this.importFile(f, true);
  }

  private loadReady(scan: ReadyScan): void {
    const ext = extensionOf(scan.fileName) as ScanExtension;
    void this.load({
      url: scan.url,
      fileType: SPARK_FILE_TYPE[ext] ?? 'pcsogszip',
      revoke: false,
      source: { kind: 'ready', id: scan.id, name: scan.fileName, bytes: null, credit: scan.credit },
      lineUp: scan.lineUp,
    });
  }

  private async load(job: Load): Promise<void> {
    const seq = ++this.loadSeq;
    this.freeSplat();
    const room = this.ctx ? roomOf(this.ctx) : null;
    this.set({
      ...EMPTY,
      status: 'loading',
      progress: 0,
      source: job.source,
      saved: job.lineUp,
      lineUp: job.lineUp,
      accepted: !!job.lineUp,
      room,
    });
    this.ctx?.act.setUi({ scan: { source: job.source.kind, name: job.source.name } });
    const stale = () => this.disposed || seq !== this.loadSeq;
    try {
      const gl2 = this.room.renderer.capabilities.isWebGL2;
      if (!gl2) throw new Error('webgl2');
      const spark = (this.spark = await loadSpark());
      if (stale()) return;
      if (!this.renderer) {
        this.renderer = new spark.SparkRenderer({ renderer: this.room.renderer, onDirty: () => this.room.invalidate() });
        this.renderer.name = 'spark';
        this.group.add(this.renderer);
        this.makeClip(spark);
      }
      const mesh = new spark.SplatMesh({
        url: job.url,
        fileType: job.fileType as never,
        raycastable: false,
        onProgress: (e: ProgressEvent) => {
          if (stale()) return;
          const p = e.lengthComputable && e.total > 0 ? Math.min(1, e.loaded / e.total) : null;
          if (p === null || Math.abs((this.state.progress ?? 0) - p) > 0.02) this.set({ progress: p });
        },
      });
      mesh.name = 'scan-splat';
      mesh.matrixAutoUpdate = false;
      mesh.visible = false;
      this.splat = mesh;
      this.group.add(mesh);
      await mesh.initialized;
      if (job.revoke) URL.revokeObjectURL(job.url);
      if (stale()) {
        if (this.splat !== mesh) {
          this.group.remove(mesh);
          mesh.dispose();
        }
        return;
      }
      this.set({ status: 'reading', progress: 1 });
      // Let the "Reading the scan" line paint before the loop below.
      await new Promise((r) => setTimeout(r, 30));
      if (stale()) return;
      const { raw, splats } = readPoints(mesh);
      this.raw = raw;
      this.design = new Float32Array(raw.length);
      const r = this.state.room ?? (this.ctx ? roomOf(this.ctx) : null);
      let fit: ScanState['fit'] = null;
      let lineUp = this.state.lineUp;
      if (r) {
        fit = autoFit(raw, r, job.lineUp?.upright ?? guessUpright(raw));
        if (!lineUp) lineUp = fit.lineUp;
      }
      const startLining = !job.lineUp;
      this.set({ status: 'ready', splats, pointsRead: raw.length / 3, fit, lineUp, room: r, dismissed: job.dismissed ?? [] });
      this.applyLineUp();
      if (startLining) this.openLineUp(true);
      this.runCoverage();
    } catch (err) {
      if (job.revoke) URL.revokeObjectURL(job.url);
      if (stale()) return;
      if (job.source.kind === 'imported') {
        this.imported = null;
        kept = null;
      }
      this.freeSplat();
      const msg = String((err as Error)?.message ?? err);
      const text =
        msg === 'webgl2'
          ? 'This browser cannot show scans (it has no WebGL 2). The Model look still works.'
          : this.spark === null
            ? 'The scan viewer could not start in this browser. The Model look still works.'
            : `This scan file could not be read. It may be damaged or in a format the viewer does not know. The Model look still works.`;
      const ready = this.ctx?.scan ?? null;
      if (job.source.kind === 'imported' && ready) {
        // A failed import on a page with a ready-made scan brings that scan back, with the error shown.
        this.readyId = ready.id;
        this.loadReady(ready);
        this.set({ error: text });
        return;
      }
      this.set({ status: 'error', error: text, progress: null, lining: false });
      // Nothing to show: the Scan switch turns off again.
      this.ctx?.act.setUi({ scan: null, ...(this.ctx.ui.look === 'scan' ? { look: 'model' as const } : {}) });
      console.warn('[scan] load failed:', err);
    }
  }

  private freeSplat(): void {
    if (this.splat) {
      this.group.remove(this.splat);
      this.splat.dispose();
      this.splat = null;
    }
    this.raw = null;
    this.design = null;
    window.clearTimeout(this.coverageTimer);
  }

  // ---------- line-up ----------

  setLineUp(l: LineUp): void {
    this.set({ lineUp: l, accepted: false });
    this.applyLineUp();
    this.scheduleCoverage();
  }

  /** A new upright choice changes the whole fit, so the automatic fit runs again. */
  setUpright(u: Upright): void {
    if (!this.raw || !this.state.room) return;
    const fit = autoFit(this.raw, this.state.room, u);
    this.set({ fit, lineUp: fit.lineUp, accepted: false });
    this.applyLineUp();
    this.scheduleCoverage();
  }

  resetToFit(): void {
    if (!this.raw || !this.state.room) return;
    const fit = this.state.fit ?? autoFit(this.raw, this.state.room, this.state.lineUp?.upright ?? guessUpright(this.raw));
    this.set({ fit, lineUp: fit.lineUp, accepted: false });
    this.applyLineUp();
    this.scheduleCoverage();
  }

  resetToSaved(): void {
    if (!this.state.saved) return;
    this.set({ lineUp: this.state.saved, accepted: true });
    this.applyLineUp();
    this.scheduleCoverage();
  }

  openLineUp(open: boolean): void {
    if (open === this.state.lining) return;
    this.drag = null;
    this.set({ lining: open });
    const ctx = this.ctx;
    if (!ctx) return;
    if (open) {
      // Clean view while lining up: only the scan, the outline and the camera bodies.
      this.showBefore = ctx.ui.show;
      ctx.act.setUi({ look: 'scan', view: 'overview', show: { ...ctx.ui.show, clean: true } });
    } else this.endLineUp(true);
  }

  /** Leaves the line-up view and gives back the overlay switches it took. */
  private endLineUp(resetView: boolean): void {
    const show = this.showBefore;
    this.showBefore = null;
    this.drag = null;
    this.linedSeen = false;
    if (this.state.lining) this.set({ lining: false });
    const ctx = this.ctx;
    if (!ctx) return;
    if (show || resetView) ctx.act.setUi({ ...(show ? { show } : {}), ...(resetView ? { resetTick: ctx.ui.resetTick + 1 } : {}) });
    this.room.setCursor(null);
  }
  /** The line-up view has been on screen (Scan look, Overview) since it opened. */
  private linedSeen = false;

  /** In the line-up view, dragging moves the scan; Shift and drag turns it about the room centre. */
  pointer(e: RoomPointer, ctx: LayerCtx): PointerReply {
    const l = this.state.lineUp;
    const room = this.state.room;
    if (!this.state.lining || ctx.ui.view !== 'overview' || !l || !room) return;
    if (e.type === 'hover') {
      this.room.setCursor(e.shiftKey ? 'alias' : 'move');
      return;
    }
    if (e.type === 'down') {
      if (e.button !== 0) return;
      const p = e.hitPlane(0);
      if (!p) return;
      this.drag = { start: p, base: l, turning: e.shiftKey };
      return 'claim';
    }
    const d = this.drag;
    if (!d) return;
    if (e.type === 'cancel') {
      this.drag = null;
      this.setLineUp(d.base);
      return 'handled';
    }
    const p = e.hitPlane(0);
    if (p && (e.type === 'move' || e.type === 'up')) {
      if (d.turning) {
        const cx = room.widthFt / 2;
        const cy = room.depthFt / 2;
        const a0 = Math.atan2(d.start.yFt - cy, d.start.xFt - cx);
        const a1 = Math.atan2(p.yFt - cy, p.xFt - cx);
        // Snap to tenths of a degree, so the panel's numbers stay readable.
        const deg = Math.round(((a1 - a0) * 1800) / Math.PI) / 10;
        this.setLineUp(turn(d.base, deg, room));
      } else this.setLineUp(shift(d.base, p.xFt - d.start.xFt, p.yFt - d.start.yFt));
    }
    if (e.type === 'up') this.drag = null;
    return 'handled';
  }

  accept(): void {
    this.set({ accepted: true });
    this.openLineUp(false);
  }

  private applyLineUp(): void {
    const l = this.state.lineUp;
    if (!this.splat || !l) return;
    this.splat.matrix.fromArray(lineUpMatrix(l));
    this.splat.matrixWorldNeedsUpdate = true;
    this.splat.updateMatrixWorld(true);
    this.room.invalidate();
  }

  // ---------- coverage ----------

  private scheduleCoverage(): void {
    window.clearTimeout(this.coverageTimer);
    this.coverageTimer = window.setTimeout(() => this.runCoverage(), 120);
  }

  private runCoverage(): void {
    const l = this.state.lineUp;
    const room = this.state.room;
    if (!this.raw || !this.design || !l || !room) return;
    toDesign(this.raw, l, this.design);
    this.set({ coverage: coverage(this.design, room, { maxFindings: COVERAGE_FINDINGS }), floorFt: scanFloorFt(this.design, room) });
  }

  /** Escape closes the line-up view, keeping the line-up as it is. */
  onKey(e: KeyboardEvent): boolean {
    if (e.key !== 'Escape' || !this.state.lining) return false;
    this.openLineUp(false);
    return true;
  }

  setCellsOn(on: boolean): void {
    this.set({ cellsOn: on });
  }

  dismiss(key: string, on: boolean): void {
    const d = new Set(this.state.dismissed);
    if (on) d.add(key);
    else d.delete(key);
    this.set({ dismissed: [...d], focusKey: on && this.state.focusKey === key ? null : this.state.focusKey });
  }

  showMe(key: string): void {
    const cov = this.state.coverage;
    const room = this.state.room;
    const f = cov?.findings.find((x) => findingKey(x) === key);
    if (!cov || !room || !f) return;
    const pose = showMePose(f, cov, room);
    this.set({ focusKey: key });
    if (!pose || !this.ctx) return;
    const view: ViewPose = { eye: pose.eye, target: pose.target, fovDeg: 50, letterbox: null, controls: 'orbit' };
    if (this.state.lining) this.endLineUp(false);
    if (this.ctx.ui.look !== 'scan' || this.ctx.ui.view !== 'overview') {
      this.flyPending = view;
      this.ctx.act.setUi({ look: 'scan', view: 'overview' });
    } else void this.room.flyTo(view);
  }

  /** The panel's view of the coverage result. */
  summary() {
    return this.state.coverage ? summarize(this.state.coverage, new Set(this.state.dismissed)) : null;
  }

  // ---------- Layer ----------

  update(ctx: LayerCtx): void {
    this.ctx = ctx;
    // The line-up view lives in the Scan look's Overview. Picking another look or view closes it.
    if (this.state.lining) {
      const here = ctx.ui.look === 'scan' && ctx.ui.view === 'overview';
      if (here) this.linedSeen = true;
      else if (this.linedSeen) this.endLineUp(false);
    }
    const ready = ctx.scan ?? null;
    if (!this.restoreTried) {
      // Back on this page after another builder tab: bring the imported scan and its line-up back.
      this.restoreTried = true;
      const k = kept;
      if (k && !ready && this.state.status === 'none' && sameRoom(k.room, roomOf(ctx))) {
        this.imported = k.file;
        this.loadFile(k.file, k.accepted ? k.lineUp : null, k.dismissed);
        return;
      }
    }
    if (ready && ready.id !== this.readyId && this.state.source?.kind !== 'imported') {
      this.readyId = ready.id;
      this.loadReady(ready);
    }
    const room = roomOf(ctx);
    if (this.state.room && !sameRoom(room, this.state.room)) {
      // The Design's room changed size: the line-up aims at the new box.
      this.state = { ...this.state, room };
      this.scheduleCoverage();
    }
    const scan = ctx.ui.look === 'scan';
    const shown = scan && !!this.splat && (this.state.status === 'ready' || this.state.status === 'reading');
    if (this.splat) this.splat.visible = shown;
    if (this.renderer) this.renderer.visible = shown;
    this.updateClip(ctx);
    this.drawCoverage(ctx);
    this.drawOutline(ctx);
    if (ctx.ui.view === 'overview' && this.flyPending) {
      const pose = this.flyPending;
      this.flyPending = null;
      void this.room.flyTo(pose);
    }
    if (this.state.lining && ctx.ui.view === 'overview' && this.outlineKey.startsWith('lining') && this.linedFlyKey !== this.outlineKey) {
      this.linedFlyKey = this.outlineKey;
      void this.room.flyTo(lineUpPose(ctx));
    }
    if (!this.state.lining) this.linedFlyKey = '';
  }
  private linedFlyKey = '';

  frame(_dt: number, ctx: LayerCtx): boolean {
    if (!this.splat || !this.splat.visible) return false;
    // In Overview the near walls and the ceiling follow the eye.
    const eye = this.room.camera.position;
    if (eye.distanceToSquared(this.lastEye) > 1e-6) {
      this.lastEye.copy(eye);
      this.hot = 20;
      this.updateClip(ctx);
    }
    // Keep drawing a little after the eye stops, while Spark finishes sorting.
    if (this.hot > 0) {
      this.hot--;
      return true;
    }
    return this.state.status !== 'ready';
  }

  private makeClip(spark: Spark): void {
    const box = new spark.SplatEditSdf({ type: spark.SplatEditSdfType.BOX, invert: true, opacity: 0 });
    const edit = new spark.SplatEdit({ rgbaBlendMode: spark.SplatEditRgbaBlendMode.MULTIPLY, sdfs: [box] });
    edit.name = 'scan-clip';
    this.box = box;
    this.edit = edit;
    this.group.add(edit);
  }

  /** Keeps the part of the scan inside a box: the room in Overview, with walls nearest the eye cut away. */
  private updateClip(ctx: LayerCtx): void {
    if (!this.box || !this.edit) return;
    const { widthFt: W, depthFt: D, ceilingFt: C } = ctx.model.shell;
    const eye = fromThree(this.room.camera.position);
    let b: [number, number, number, number, number, number]; // x0 x1 y0 y1 z0 z1
    if (this.state.lining) b = [-200, 200, -200, 200, -3, LINEUP_CUT_FT];
    else if (ctx.ui.view === 'overview') {
      const m = 0.5;
      b = [eye.xFt < 0 ? CUT_FT : -m, eye.xFt > W ? W - CUT_FT : W + m, eye.yFt < 0 ? CUT_FT : -m, eye.yFt > D ? D - CUT_FT : D + m, -m, eye.zFt > C ? C - CUT_FT : C + m];
    } else b = [-8, W + 8, -8, D + 8, -1, C + 1];
    const key = b.map((v) => v.toFixed(2)).join(',');
    if (key === this.clipKey) return;
    this.clipKey = key;
    const centre: PointFt = { xFt: (b[0] + b[1]) / 2, yFt: (b[2] + b[3]) / 2, zFt: (b[4] + b[5]) / 2 };
    this.box.position.set(...toThree(centre));
    // A box SDF's scale is its half size, in three.js axes.
    this.box.scale.set((b[1] - b[0]) / 2, (b[5] - b[4]) / 2, (b[3] - b[2]) / 2);
    this.box.updateMatrixWorld();
    this.room.invalidate();
  }

  private drawCoverage(ctx: LayerCtx): void {
    const cov = this.state.coverage;
    const room = this.state.room;
    const show = !!cov && !!room && ctx.ui.look === 'scan' && overlaysOn(ctx.ui) && !this.state.lining && this.state.status === 'ready';
    const key = show ? JSON.stringify([cov!.percent, cov!.pointsUsed, this.state.dismissed, this.state.focusKey, this.state.cellsOn, ctx.ui.view, room]) : '';
    if (key === this.overlayKey) return;
    this.overlayKey = key;
    clearGroup(this.overlay);
    if (!show) return;
    const summary = summarize(cov!, new Set(this.state.dismissed));
    const byColor = new Map<number, number[]>();
    const push = (color: number, pts: number[]) => {
      const a = byColor.get(color) ?? [];
      a.push(...pts);
      byColor.set(color, a);
    };
    const inset = 0.05;
    for (const s of summary.findings) {
      const f = s.finding;
      const focus = s.key === this.state.focusKey;
      // The ceiling would cover the room from above in Overview, so there it draws only when asked for with "Show me".
      if (f.surface === 'ceiling' && ctx.ui.view === 'overview' && !focus) continue;
      const grid = cov!.grids.find((g) => g.surface === f.surface);
      if (!grid) continue;
      // Quiet by default: only the part the person asked to see, unless every cell is switched on.
      if (!focus && !this.state.cellsOn) continue;
      for (const c of f.cells) {
        const st = grid.status[c.row * grid.cols + c.col];
        const q = cellCorners(grid, c.col, c.row, room!).map((p) => nudgeIn(p, f.surface, inset, room!));
        const v = q.map((p) => toThree(p));
        // Shrink each cell a little so neighbours read as separate cells.
        const mid = [0, 1, 2].map((k) => (v[0][k] + v[1][k] + v[2][k] + v[3][k]) / 4);
        const w = v.map((p) => p.map((x, k) => mid[k] + (x - mid[k]) * 0.9));
        const color = focus ? COLOR.focus : st === 'empty' ? COLOR.empty : COLOR.thin;
        const seg = [w[0], w[1], w[1], w[2], w[2], w[3], w[3], w[0]];
        if (focus || st === 'empty') seg.push(w[0], w[2], w[1], w[3]);
        push(color, seg.flat());
      }
    }
    for (const [color, pts] of byColor) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const lines = new THREE.LineSegments(geo, overlayLine(color));
      lines.renderOrder = 12;
      this.overlay.add(lines);
    }
  }

  private drawOutline(ctx: LayerCtx): void {
    const on = this.state.lining && ctx.ui.look === 'scan' && this.state.status === 'ready';
    const { widthFt: W, depthFt: D } = ctx.model.shell;
    const key = on ? `lining|${W}|${D}` : '';
    if (key === this.outlineKey) return;
    this.outlineKey = key;
    clearGroup(this.outline);
    if (!on) return;
    const at = (x: number, y: number, z: number) => toThree({ xFt: x, yFt: y, zFt: z });
    const loop = (z: number) => [at(0, 0, z), at(W, 0, z), at(W, 0, z), at(W, D, z), at(W, D, z), at(0, D, z), at(0, D, z), at(0, 0, z)];
    // Three loops a hair apart read as one bold line on screen.
    const pts: number[][] = [];
    for (const o of [-0.06, 0, 0.06]) {
      pts.push(at(-o, -o, 0.03), at(W + o, -o, 0.03), at(W + o, -o, 0.03), at(W + o, D + o, 0.03), at(W + o, D + o, 0.03), at(-o, D + o, 0.03), at(-o, D + o, 0.03), at(-o, -o, 0.03));
    }
    pts.push(...loop(LINEUP_CUT_FT - 0.05));
    for (const [x, y] of [[0, 0], [W, 0], [W, D], [0, D]]) pts.push(at(x, y, 0.03), at(x, y, LINEUP_CUT_FT - 0.05));
    // One-foot ticks along the walls, every 5 ft longer.
    for (let x = 1; x < W; x++) pts.push(at(x, 0, 0.03), at(x, x % 5 ? 0.35 : 0.8, 0.03), at(x, D, 0.03), at(x, D - (x % 5 ? 0.35 : 0.8), 0.03));
    for (let y = 1; y < D; y++) pts.push(at(0, y, 0.03), at(y % 5 ? 0.35 : 0.8, y, 0.03), at(W, y, 0.03), at(W - (y % 5 ? 0.35 : 0.8), y, 0.03));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
    const lines = new THREE.LineSegments(geo, overlayLine(COLOR.outline));
    lines.renderOrder = 13;
    this.outline.add(lines);
    // The front wall, thicker in colour, so a scan turned 180 degrees is easy to spot.
    const front = new THREE.BufferGeometry();
    front.setAttribute('position', new THREE.Float32BufferAttribute([...at(0, -0.15, 0.05), ...at(W, -0.15, 0.05), ...at(0, -0.3, 0.05), ...at(W, -0.3, 0.05)], 3));
    const fl = new THREE.LineSegments(front, overlayLine(COLOR.front));
    fl.renderOrder = 13;
    this.outline.add(fl);
    const label = (text: string, p: PointFt) => {
      const el = document.createElement('div');
      el.className = 'r3-scan-tag';
      el.textContent = text;
      const o = new CSS2DObject(el);
      o.position.set(...toThree(p));
      this.outline.add(o);
    };
    label('Front wall', { xFt: W / 2, yFt: -1.2, zFt: 0 });
    label('Rear wall', { xFt: W / 2, yFt: D + 1.2, zFt: 0 });
    label('Left wall', { xFt: -1.6, yFt: D / 2, zFt: 0 });
    label('Right wall', { xFt: W + 1.6, yFt: D / 2, zFt: 0 });
  }

  dispose(): void {
    this.disposed = true;
    this.loadSeq++;
    this.freeSplat();
    clearGroup(this.overlay);
    clearGroup(this.outline);
    if (this.edit) this.group.remove(this.edit);
    if (this.renderer) {
      this.group.remove(this.renderer);
      this.renderer.dispose();
      this.renderer = null;
    }
    disposeTree(this.group);
    this.listeners.clear();
  }
}

// ---------- helpers ----------

/**
 * Opaque-looking lines drawn after the splat. Spark draws the splat in the transparent pass, so
 * lines in the opaque pass end up behind its colour; transparent lines with a higher renderOrder
 * draw on top. Opacity stays 1, so they are lines, not see-through surfaces.
 */
function overlayLine(color: number): THREE.LineBasicMaterial {
  return new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1, depthTest: false, depthWrite: false });
}

const roomOf = (ctx: LayerCtx): FitRoom => ({ widthFt: ctx.model.shell.widthFt, depthFt: ctx.model.shell.depthFt, ceilingFt: ctx.model.shell.ceilingFt });
const sameRoom = (a: FitRoom, b: FitRoom) => a.widthFt === b.widthFt && a.depthFt === b.depthFt && a.ceilingFt === b.ceilingFt;

function autoFit(raw: Float32Array, room: FitRoom, upright: Upright): { lineUp: LineUp; fit: ScanFit } {
  const up = toUpright(raw, upright);
  const fit = fitScan(up, 'y', room);
  return { fit, lineUp: lineUpFromFit(fit, upright) };
}

/** An even subsample of splat centres with opacity at least MIN_OPACITY, in raw file coordinates. */
function readPoints(mesh: SplatMesh): { raw: Float32Array; splats: number } {
  // Files often store splats in spatial order, so the subsample must spread over every index:
  // count the solid splats first, then take every k-th of them.
  let solid = 0;
  let total = 0;
  mesh.forEachSplat((_i, _c, _s, _q, opacity) => {
    total++;
    if (opacity >= MIN_OPACITY) solid++;
  });
  const take = Math.min(MAX_POINTS, solid);
  const out = new Float32Array(take * 3);
  let seen = 0;
  let k = 0;
  mesh.forEachSplat((_i, center, _scales, _quat, opacity) => {
    if (opacity < MIN_OPACITY) return;
    // Bresenham-style even spacing: point number `seen` is kept when it crosses the next step.
    if (Math.floor(((seen + 1) * take) / solid) > k && k < take) {
      out[3 * k] = center.x;
      out[3 * k + 1] = center.y;
      out[3 * k + 2] = center.z;
      k++;
    }
    seen++;
  });
  return { raw: out.subarray(0, 3 * k).slice(), splats: total };
}

/** Moves a point on a surface a little into the room, so lines on it are not hidden in it. */
function nudgeIn(p: PointFt, surface: string, d: number, room: FitRoom): PointFt {
  switch (surface) {
    case 'floor':
      return { ...p, zFt: d };
    case 'ceiling':
      return { ...p, zFt: room.ceilingFt - d };
    case 'front':
      return { ...p, yFt: d };
    case 'rear':
      return { ...p, yFt: room.depthFt - d };
    case 'left':
      return { ...p, xFt: d };
    default:
      return { ...p, xFt: room.widthFt - d };
  }
}

/** Straight down on the room, the whole outline in view. */
function lineUpPose(ctx: LayerCtx): ViewPose {
  const { widthFt: W, depthFt: D } = ctx.model.shell;
  const vp = ctx.room.viewport();
  const aspect = vp.w / Math.max(1, vp.h);
  const fov = 40;
  const t = Math.tan(((fov / 2) * Math.PI) / 180);
  const fitH = ((D + 6) / 2) / t;
  const fitW = ((W + 6) / 2) / (t * aspect);
  const h = Math.max(fitH, fitW) + LINEUP_CUT_FT;
  // Seen from the rear side, as the Overview opens: the left wall on the left, the front wall at the top.
  return { eye: { xFt: W / 2, yFt: D / 2 + h * 0.06, zFt: h }, target: { xFt: W / 2, yFt: D / 2, zFt: 0 }, fovDeg: fov, letterbox: null, controls: 'orbit' };
}
