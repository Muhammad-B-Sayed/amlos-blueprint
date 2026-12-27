// Pure projection and label layout for one camera's 3840 × 2160 frame.
// CameraView.tsx draws this model in SVG. All 3D projection comes from src/optics.
import { CROP_MARGIN, type CheckResult, type Design, type Source, type Target } from '../../contract';
import { cropViews, framingAim, LEGIBLE, mountOf, sceneName, shownSourceIds } from '../../checks';
import {
  boxCorners,
  boxHullPx,
  boxInFrame,
  clampRectToFrame,
  CR_N300,
  distanceFt,
  FULL_FRAME,
  hfovAtZoom,
  letterPixels,
  projectPolygonPx,
  projectSegmentPx,
  reach,
  rectInsideFrame,
  targetPixels,
  targetRectPx,
  type BoxFt,
  type PixelPoint,
  type PixelRect,
  type PointFt,
} from '../../optics';

export type Status = 'pass' | 'warn' | 'fail';
export type Rect = { x: number; y: number; w: number; h: number };

export type WireSegment = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  kind: 'floor' | 'wall' | 'ceiling' | 'grid';
};

export type ProjectedTarget = {
  id: string;
  label: string;
  kind: Target['kind'];
  distanceFt: number;
  fedBySource: boolean;
  rect?: Rect;
  polygon?: PixelPoint[];
  topPolygon?: PixelPoint[];
  edges?: [PixelPoint, PixelPoint][];
  dropLine?: [PixelPoint, PixelPoint];
  bounds: Rect;
  /** Where the label should sit: the top surface for floor furniture, else bounds. */
  labelBounds?: Rect;
};

export type ProjectedKeepOut = {
  id: string;
  label: string;
  polygon: PixelPoint[];
  edges: [PixelPoint, PixelPoint][];
  bounds: Rect;
};

export type ProjectedCrop = {
  sourceId: string;
  label: string;
  targetId: string;
  kind: Source['kind'];
  rect: Rect;
  rawRect: PixelRect;
  widthPx: number;
  status: Status;
  clipped: boolean;
  detail?: string;
};

export type FrameLabel = {
  id: string;
  kind: 'crop' | 'keepout' | 'target';
  text: string;
  box: Rect;
  fontSize: number;
  bold: boolean;
  status?: Status;
  leaderTo?: PixelPoint;
};

export type CameraViewHeader = {
  cameraId: string;
  cameraLabel: string;
  modeLabel: string;
  zoom: number;
  panDeg: number;
  tiltDeg: number;
  reachOk: boolean;
  /** True at 6x zoom and above, where the frame holds only a small part of the room. */
  closeUp: boolean;
  text: string;
};

export type CameraViewModel = {
  width: number;
  height: number;
  cameraId: string;
  cameraLabel: string;
  modeLabel: string;
  hasFraming: boolean;
  idleHint: string | null;
  header: CameraViewHeader | null;
  aimPointPx: PixelPoint | null;
  floorPolygon: PixelPoint[];
  wireframe: WireSegment[];
  targets: ProjectedTarget[];
  keepOut: ProjectedKeepOut[];
  crops: ProjectedCrop[];
  labels: FrameLabel[];
};

export type CameraViewOpts = {
  fit?: { width: number; height: number };
};

const W = CR_N300.widthPx;
const H = CR_N300.heightPx;
const FRAME_PAD = 28;
const CLOSE_UP_ZOOM = 6;
/** Minimum space between two labels, in frame pixels (about 3 screen pixels at 1280 by 720). */
const LABEL_GAP = 14;
const STATUS_RANK: Record<Status, number> = { pass: 0, warn: 1, fail: 2 };
const worse = (a: Status, b: Status): Status => (STATUS_RANK[b] > STATUS_RANK[a] ? b : a);

const toRect = (r: PixelRect): Rect => ({ x: r.left, y: r.top, w: r.right - r.left, h: r.bottom - r.top });

export function overlaps(a: Rect, b: Rect, pad = 0): boolean {
  return a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;
}

function inside(b: Rect, outer: Rect): boolean {
  return b.x >= outer.x && b.y >= outer.y && b.x + b.w <= outer.x + outer.w && b.y + b.h <= outer.y + outer.h;
}

function overlapArea(a: Rect, b: Rect): number {
  return Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
}

function rectTouchesFrame(r: PixelRect): boolean {
  return r.right > FULL_FRAME.left && r.left < FULL_FRAME.right && r.bottom > FULL_FRAME.top && r.top < FULL_FRAME.bottom;
}

/** Liang-Barsky 2D segment clip against the 3840 × 2160 frame. */
export function clipSegmentToFrame(a: PixelPoint, b: PixelPoint, r: PixelRect = FULL_FRAME): [PixelPoint, PixelPoint] | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const edges: [number, number][] = [
    [-dx, a.x - r.left],
    [dx, r.right - a.x],
    [-dy, a.y - r.top],
    [dy, r.bottom - a.y],
  ];
  for (const [p, q] of edges) {
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return null;
    } else {
      const t = q / p;
      if (p < 0) {
        if (t > t1) return null;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return null;
        if (t < t1) t1 = t;
      }
    }
  }
  const p0 = { x: a.x + t0 * dx, y: a.y + t0 * dy };
  const p1 = { x: a.x + t1 * dx, y: a.y + t1 * dy };
  if (Math.hypot(p1.x - p0.x, p1.y - p0.y) < 1) return null;
  return [p0, p1];
}

/** Sutherland-Hodgman 2D polygon clip against the 3840 × 2160 frame. */
export function clipPolygonToFrame(poly: PixelPoint[], r: PixelRect = FULL_FRAME): PixelPoint[] {
  if (poly.length < 3) return [];
  type Edge = { inside: (p: PixelPoint) => boolean; intersect: (a: PixelPoint, b: PixelPoint) => PixelPoint };
  const clipEdges: Edge[] = [
    {
      inside: (p) => p.x >= r.left,
      intersect: (a, b) => {
        const t = (r.left - a.x) / (b.x - a.x);
        return { x: r.left, y: a.y + t * (b.y - a.y) };
      },
    },
    {
      inside: (p) => p.x <= r.right,
      intersect: (a, b) => {
        const t = (r.right - a.x) / (b.x - a.x);
        return { x: r.right, y: a.y + t * (b.y - a.y) };
      },
    },
    {
      inside: (p) => p.y >= r.top,
      intersect: (a, b) => {
        const t = (r.top - a.y) / (b.y - a.y);
        return { x: a.x + t * (b.x - a.x), y: r.top };
      },
    },
    {
      inside: (p) => p.y <= r.bottom,
      intersect: (a, b) => {
        const t = (r.bottom - a.y) / (b.y - a.y);
        return { x: a.x + t * (b.x - a.x), y: r.bottom };
      },
    },
  ];
  let out = poly;
  for (const edge of clipEdges) {
    if (out.length === 0) return [];
    const next: PixelPoint[] = [];
    for (let i = 0; i < out.length; i++) {
      const curr = out[i];
      const prev = out[(i + out.length - 1) % out.length];
      const currIn = edge.inside(curr);
      const prevIn = edge.inside(prev);
      if (currIn) {
        if (!prevIn) next.push(edge.intersect(prev, curr));
        next.push(curr);
      } else if (prevIn) {
        next.push(edge.intersect(prev, curr));
      }
    }
    out = next;
  }
  return out.length >= 3 ? out : [];
}

function polygonBounds(pts: PixelPoint[]): Rect {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

function nearestWall(t: { xFt: number; yFt: number }, wFt: number, dFt: number): 'front' | 'rear' | 'left' | 'right' {
  const d = { front: t.yFt, rear: dFt - t.yFt, left: t.xFt, right: wFt - t.xFt };
  return (Object.keys(d) as (keyof typeof d)[]).reduce((a, b) => (d[b] < d[a] ? b : a));
}

/** True for horizontal floor furniture whose contract heightIn is its plan depth (e.g. a bed). */
function isFloorBoxObject(t: Target): boolean {
  return t.kind === 'object' && t.zFt > 0 && t.zFt - t.heightIn / 24 < 0;
}

/** All 12 edges of a 3D box projected and clipped to the frame. */
function projectBoxEdges(camera: PointFt, aim: PointFt, zoom: number, box: BoxFt): [PixelPoint, PixelPoint][] {
  const corners = boxCorners(box);
  const edges: [PixelPoint, PixelPoint][] = [];
  for (let i = 0; i < 8; i++) {
    for (let j = i + 1; j < 8; j++) {
      if (((i ^ j) & ((i ^ j) - 1)) !== 0) continue;
      const seg = projectSegmentPx(camera, aim, zoom, corners[i], corners[j]);
      if (!seg) continue;
      const clipped = clipSegmentToFrame(seg[0], seg[1]);
      if (clipped) edges.push(clipped);
    }
  }
  return edges;
}

/** Default camera for the preview: the camera feeding a failed Check (preferring this Scene), else the first camera. */
export function defaultCameraId(design: Design, checks: CheckResult[], sceneId: string): string {
  const camIds = new Set(design.cameras.map((c) => c.id));
  const inScene = new Set(shownSourceIds(design, sceneId));
  const fails = checks.filter((c) => c.status === 'fail');

  for (const c of fails) {
    const src = design.sources.find((s) => s.id === c.subjectId);
    if (src?.cameraId && camIds.has(src.cameraId) && inScene.has(src.id)) return src.cameraId;
  }
  for (const c of fails) {
    if (camIds.has(c.subjectId)) return c.subjectId;
  }
  for (const c of fails) {
    const src = design.sources.find((s) => s.id === c.subjectId);
    if (src?.cameraId && camIds.has(src.cameraId)) return src.cameraId;
  }
  return design.cameras[0]?.id ?? '';
}

/** Worst status for a Source from the builder's Check results. */
function sourceStatus(sourceId: string, checks: CheckResult[]): { status: Status; legibilityCheck?: CheckResult } {
  const relevant = checks.filter(
    (c) => c.subjectId === sourceId && (c.checkId === 'crop-sharpness' || c.checkId === 'legibility' || c.checkId === 'keep-out'),
  );
  const status = relevant.reduce<Status>((acc, c) => worse(acc, c.status), 'pass');
  const legibilityCheck = relevant.find((c) => c.checkId === 'legibility');
  return { status, legibilityCheck };
}

function estimateTextWidth(text: string, fontSize: number, bold: boolean): number {
  return text.length * fontSize * (bold ? 0.57 : 0.53) + fontSize * 0.9;
}

class LabelPlacer {
  private placed: Rect[] = [];
  private soft: { rect: Rect; weight: number }[] = [];
  private bounds: Rect = { x: FRAME_PAD, y: FRAME_PAD, w: W - FRAME_PAD * 2, h: H - FRAME_PAD * 2 };

  blockSoft(rect: Rect, weight = 0.002) {
    this.soft.push({ rect, weight });
  }

  private cost(cand: Rect, anchor: PixelPoint, extra: { rect: Rect; weight: number }[] = []): number {
    let cost = 0;
    for (const p of this.placed) {
      if (overlaps(cand, p, LABEL_GAP)) cost += 1e6 + overlapArea(cand, p);
    }
    for (const s of [...this.soft, ...extra]) {
      if (overlaps(cand, s.rect, 4)) cost += overlapArea(cand, s.rect) * s.weight;
    }
    const dx = Math.max(cand.x - anchor.x, 0, anchor.x - (cand.x + cand.w));
    const dy = Math.max(cand.y - anchor.y, 0, anchor.y - (cand.y + cand.h));
    cost += Math.hypot(dx, dy) * 0.12;
    return cost;
  }

  /**
   * Picks the cheapest candidate spot. A required label that collides everywhere falls back to a
   * grid search of the frame; an optional one is dropped (null) and keeps only its outline.
   */
  place(candidates: Rect[], anchor: PixelPoint, opts: { extra?: { rect: Rect; weight: number }[]; optional?: boolean } = {}): Rect | null {
    const extra = opts.extra ?? [];
    const clamped = candidates.map((c) => ({
      x: Math.min(Math.max(c.x, this.bounds.x), this.bounds.x + this.bounds.w - c.w),
      y: Math.min(Math.max(c.y, this.bounds.y), this.bounds.y + this.bounds.h - c.h),
      w: c.w,
      h: c.h,
    }));
    let best = clamped[0];
    let bestCost = Infinity;
    clamped.forEach((c, i) => {
      if (!inside(c, this.bounds)) return;
      const cost = this.cost(c, anchor, extra) + i * 2;
      if (cost < bestCost) {
        bestCost = cost;
        best = c;
      }
    });
    if (bestCost >= 1e5 && opts.optional) return null;
    if (bestCost >= 1e5) {
      const { w, h } = best;
      for (let y = this.bounds.y; y + h <= this.bounds.y + this.bounds.h; y += 72) {
        for (let x = this.bounds.x; x + w <= this.bounds.x + this.bounds.w; x += 120) {
          const c = { x, y, w, h };
          const cost = this.cost(c, anchor, extra) + 120;
          if (cost < bestCost) {
            bestCost = cost;
            best = c;
          }
        }
      }
    }
    this.placed.push(best);
    return best;
  }
}

function candidatesForCrop(b: Rect, lw: number, lh: number, big: boolean): Rect[] {
  const gap = 18;
  const inset = 18;
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const aboveLeft = { x: b.x, y: b.y - lh - gap, w: lw, h: lh };
  const aboveCenter = { x: cx - lw / 2, y: b.y - lh - gap, w: lw, h: lh };
  const insideTL = { x: b.x + inset, y: b.y + inset, w: lw, h: lh };
  const insideTR = { x: b.x + b.w - lw - inset, y: b.y + inset, w: lw, h: lh };
  const insideBL = { x: b.x + inset, y: b.y + b.h - lh - inset, w: lw, h: lh };
  const insideBR = { x: b.x + b.w - lw - inset, y: b.y + b.h - lh - inset, w: lw, h: lh };
  const belowLeft = { x: b.x, y: b.y + b.h + gap, w: lw, h: lh };
  const belowCenter = { x: cx - lw / 2, y: b.y + b.h + gap, w: lw, h: lh };
  const rightMid = { x: b.x + b.w + gap, y: cy - lh / 2, w: lw, h: lh };
  const leftMid = { x: b.x - lw - gap, y: cy - lh / 2, w: lw, h: lh };
  if (big) {
    const fitsAbove = b.y - lh - gap >= FRAME_PAD;
    return fitsAbove
      ? [aboveLeft, aboveCenter, insideTL, insideTR, insideBL, insideBR, belowLeft]
      : [insideTL, insideTR, insideBL, insideBR, aboveLeft, belowLeft];
  }
  return [aboveLeft, aboveCenter, belowLeft, belowCenter, rightMid, leftMid, insideTL, insideBL];
}

function candidatesForBox(b: Rect, lw: number, lh: number, preferInside: boolean): Rect[] {
  const gap = 18;
  const inset = 16;
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const insideSpots: Rect[] = [
    { x: b.x + inset, y: b.y + inset, w: lw, h: lh },
    { x: b.x + b.w - lw - inset, y: b.y + inset, w: lw, h: lh },
    { x: b.x + inset, y: b.y + b.h - lh - inset, w: lw, h: lh },
    { x: b.x + b.w - lw - inset, y: b.y + b.h - lh - inset, w: lw, h: lh },
    { x: cx - lw / 2, y: cy - lh / 2, w: lw, h: lh },
  ];
  const outsideSpots: Rect[] = [
    { x: b.x, y: b.y - lh - gap, w: lw, h: lh },
    { x: cx - lw / 2, y: b.y - lh - gap, w: lw, h: lh },
    { x: b.x, y: b.y + b.h + gap, w: lw, h: lh },
    { x: cx - lw / 2, y: b.y + b.h + gap, w: lw, h: lh },
    { x: b.x + b.w + gap, y: cy - lh / 2, w: lw, h: lh },
    { x: b.x - lw - gap, y: cy - lh / 2, w: lw, h: lh },
    { x: b.x + b.w + gap, y: b.y, w: lw, h: lh },
    { x: b.x - lw - gap, y: b.y, w: lw, h: lh },
  ];
  return preferInside ? [...insideSpots, ...outsideSpots] : [...outsideSpots, ...insideSpots];
}

function fmtZoom(z: number): string {
  return `${Number(z.toFixed(2))}x`;
}

function nearestOnRect(p: PixelPoint, b: Rect): PixelPoint {
  return { x: Math.min(Math.max(p.x, b.x), b.x + b.w), y: Math.min(Math.max(p.y, b.y), b.y + b.h) };
}

/**
 * Computes the 3840 × 2160 camera frame projection for one camera in one Scene.
 * Pure data, no DOM required.
 */
export function cameraViewModel(
  design: Design,
  sceneId: string,
  cameraId: string,
  checks: CheckResult[],
  opts: CameraViewOpts = {},
): CameraViewModel {
  const camera = design.cameras.find((c) => c.id === cameraId) ?? design.cameras[0];
  const modeLabel = sceneName(design, sceneId);
  if (!camera) {
    return {
      width: W,
      height: H,
      cameraId,
      cameraLabel: 'No camera',
      modeLabel,
      hasFraming: false,
      idleHint: null,
      header: null,
      aimPointPx: null,
      floorPolygon: [],
      wireframe: [],
      targets: [],
      keepOut: [],
      crops: [],
      labels: [],
    };
  }

  const framing = camera.framings.find((f) => f.sceneId === sceneId);
  const aim = framing && framing.zoom > 0 ? framingAim(design, framing) : null;

  if (!framing || !aim) {
    // Check if the camera is used in another Mode so we can give a helpful hint.
    const other = camera.framings.find((f) => f.sceneId !== sceneId && f.targetIds.length > 0);
    let idleHint: string | null = null;
    if (other) {
      const names = other.targetIds
        .map((id) => design.room.targets.find((t) => t.id === id)?.label)
        .filter((s): s is string => !!s);
      if (names.length) idleHint = `It frames ${names.join(', ')} in ${sceneName(design, other.sceneId)}.`;
    }
    return {
      width: W,
      height: H,
      cameraId: camera.id,
      cameraLabel: camera.label,
      modeLabel,
      hasFraming: false,
      idleHint,
      header: null,
      aimPointPx: null,
      floorPolygon: [],
      wireframe: [],
      targets: [],
      keepOut: [],
      crops: [],
      labels: [],
    };
  }

  const zoom = framing.zoom;
  const r = reach(camera, aim, zoom, design.room, mountOf(camera, design));
  const panDeg = Math.round(r.pan) || 0;
  const tiltDeg = Math.round(r.tilt) || 0;
  // No frame width here: the Checks quote widths at each target's own distance, and one number
  // for the whole frame would read as a second answer to the same question.
  const closeUp = zoom >= CLOSE_UP_ZOOM;
  const header: CameraViewHeader = {
    cameraId: camera.id,
    cameraLabel: camera.label,
    modeLabel,
    zoom,
    panDeg,
    tiltDeg,
    reachOk: r.ok,
    closeUp,
    text: `${camera.label} · ${fmtZoom(zoom)} zoom${closeUp ? ', close-up' : ''} · pan ${panDeg}°, tilt ${tiltDeg}°`,
  };

  // Scale label sizes to match ~12px screen text at the current drawn width (default 730px for 1280×720 builder).
  const drawnW = opts.fit ? Math.min(opts.fit.width, (opts.fit.height * W) / H) : 0;
  const fitW = drawnW > 120 ? Math.min(1350, Math.max(520, drawnW)) : 730;
  const pxScale = W / fitW;
  const fsCrop = Math.round(12 * pxScale);
  const fsKeepOut = Math.round(11.5 * pxScale);
  const fsTarget = Math.round(10.5 * pxScale);

  // 1. Room floor polygon, subtle floor grid, and 12 wireframe edges.
  const { widthFt: rw, depthFt: rd, ceilingFt: rh } = design.room;
  const floorPolygon = clipPolygonToFrame(
    projectPolygonPx(camera, aim, zoom, [
      { xFt: 0, yFt: 0, zFt: 0 },
      { xFt: rw, yFt: 0, zFt: 0 },
      { xFt: rw, yFt: rd, zFt: 0 },
      { xFt: 0, yFt: rd, zFt: 0 },
    ]),
  );

  const wireframe: WireSegment[] = [];
  const gridStep = zoom >= 4 ? 2 : 4;
  for (let x = gridStep; x < rw; x += gridStep) {
    const seg = projectSegmentPx(camera, aim, zoom, { xFt: x, yFt: 0, zFt: 0 }, { xFt: x, yFt: rd, zFt: 0 });
    const c = seg ? clipSegmentToFrame(seg[0], seg[1]) : null;
    if (c) wireframe.push({ x1: c[0].x, y1: c[0].y, x2: c[1].x, y2: c[1].y, kind: 'grid' });
  }
  for (let y = gridStep; y < rd; y += gridStep) {
    const seg = projectSegmentPx(camera, aim, zoom, { xFt: 0, yFt: y, zFt: 0 }, { xFt: rw, yFt: y, zFt: 0 });
    const c = seg ? clipSegmentToFrame(seg[0], seg[1]) : null;
    if (c) wireframe.push({ x1: c[0].x, y1: c[0].y, x2: c[1].x, y2: c[1].y, kind: 'grid' });
  }

  const roomCorners = boxCorners({ xFt: 0, yFt: 0, zFt: 0, widthFt: rw, depthFt: rd, heightFt: rh });
  for (let i = 0; i < 8; i++) {
    for (let j = i + 1; j < 8; j++) {
      const diff = i ^ j;
      if ((diff & (diff - 1)) !== 0) continue;
      const seg = projectSegmentPx(camera, aim, zoom, roomCorners[i], roomCorners[j]);
      const c = seg ? clipSegmentToFrame(seg[0], seg[1]) : null;
      if (!c) continue;
      const kind: WireSegment['kind'] = diff === 1 ? 'wall' : (i & 1) === 0 ? 'floor' : 'ceiling';
      wireframe.push({ x1: c[0].x, y1: c[0].y, x2: c[1].x, y2: c[1].y, kind });
    }
  }

  // 2. Source crops & board Sources fed by this camera in this Scene.
  const views = cropViews(design).filter(
    (v) => v.sceneId === sceneId && v.camera.id === camera.id && (v.source.kind === 'crop' || v.source.kind === 'board'),
  );
  const fedTargetIds = new Set(views.map((v) => v.target.id));

  const crops: ProjectedCrop[] = [];
  for (const v of views) {
    const rawRect = targetRectPx(camera, aim, zoom, v.target, CROP_MARGIN);
    if (!rawRect || !rectTouchesFrame(rawRect)) continue;
    const clippedRect = clampRectToFrame(rawRect);
    const rect = toRect(clippedRect);
    if (rect.w < 2 || rect.h < 2) continue;
    const widthPx = Math.round(targetPixels(camera, zoom, v.target));
    const { status, legibilityCheck } = sourceStatus(v.source.id, checks);
    let detail: string | undefined;
    if ((v.source.kind === 'board' || v.target.kind === 'board') && legibilityCheck && legibilityCheck.status !== 'pass') {
      const thisSceneLetters = Math.round(letterPixels(camera, zoom, v.target, v.target.textHeightIn));
      if (thisSceneLetters < LEGIBLE.pass) detail = `${thisSceneLetters} px text`;
    }
    crops.push({
      sourceId: v.source.id,
      label: v.source.label,
      targetId: v.target.id,
      kind: v.source.kind,
      rect,
      rawRect,
      widthPx,
      status,
      clipped: !rectInsideFrame(rawRect),
      detail,
    });
  }
  // Draw largest crops first so smaller nested crops sit cleanly on top.
  crops.sort((a, b) => b.rect.w * b.rect.h - a.rect.w * a.rect.h);

  // 3. Room targets and furniture (skipping virtual 'room' crop targets, which appear in crops).
  const targets: ProjectedTarget[] = [];
  for (const t of design.room.targets) {
    if (t.kind === 'room') continue;
    const dist = distanceFt(camera, t);
    const fedBySource = fedTargetIds.has(t.id);

    if (t.kind === 'board') {
      const bw = t.widthIn / 12;
      const bh = t.heightIn / 12;
      const wall = nearestWall(t, rw, rd);
      const pts: PointFt[] =
        wall === 'front' || wall === 'rear'
          ? [
              { xFt: t.xFt - bw / 2, yFt: t.yFt, zFt: t.zFt - bh / 2 },
              { xFt: t.xFt + bw / 2, yFt: t.yFt, zFt: t.zFt - bh / 2 },
              { xFt: t.xFt + bw / 2, yFt: t.yFt, zFt: t.zFt + bh / 2 },
              { xFt: t.xFt - bw / 2, yFt: t.yFt, zFt: t.zFt + bh / 2 },
            ]
          : [
              { xFt: t.xFt, yFt: t.yFt - bw / 2, zFt: t.zFt - bh / 2 },
              { xFt: t.xFt, yFt: t.yFt + bw / 2, zFt: t.zFt - bh / 2 },
              { xFt: t.xFt, yFt: t.yFt + bw / 2, zFt: t.zFt + bh / 2 },
              { xFt: t.xFt, yFt: t.yFt - bw / 2, zFt: t.zFt + bh / 2 },
            ];
      const poly = clipPolygonToFrame(projectPolygonPx(camera, aim, zoom, pts));
      if (poly.length < 3) continue;
      const bounds = polygonBounds(poly);
      if (bounds.w < 3 || bounds.h < 3) continue;
      targets.push({ id: t.id, label: t.label, kind: t.kind, distanceFt: dist, fedBySource, polygon: poly, bounds });
      continue;
    }

    if (isFloorBoxObject(t)) {
      const bw = t.widthIn / 12;
      const bd = t.heightIn / 12;
      const box: BoxFt = { xFt: t.xFt - bw / 2, yFt: t.yFt - bd / 2, zFt: 0, widthFt: bw, depthFt: bd, heightFt: t.zFt };
      if (boxInFrame(camera, aim, zoom, box) === 'none') continue;
      const polygon = clipPolygonToFrame(boxHullPx(camera, aim, zoom, box));
      if (polygon.length < 3) continue;
      const topPolygon = clipPolygonToFrame(
        projectPolygonPx(camera, aim, zoom, [
          { xFt: box.xFt, yFt: box.yFt, zFt: t.zFt },
          { xFt: box.xFt + bw, yFt: box.yFt, zFt: t.zFt },
          { xFt: box.xFt + bw, yFt: box.yFt + bd, zFt: t.zFt },
          { xFt: box.xFt, yFt: box.yFt + bd, zFt: t.zFt },
        ]),
      );
      const edges = projectBoxEdges(camera, aim, zoom, box);
      const bounds = polygonBounds(polygon);
      if (bounds.w < 3 || bounds.h < 3) continue;
      const labelBounds = topPolygon.length >= 3 ? polygonBounds(topPolygon) : bounds;
      targets.push({ id: t.id, label: t.label, kind: t.kind, distanceFt: dist, fedBySource, polygon, topPolygon, edges, bounds, labelBounds });
      continue;
    }

    const raw = targetRectPx(camera, aim, zoom, t, 0);
    if (!raw || !rectTouchesFrame(raw)) continue;
    const rect = toRect(clampRectToFrame(raw));
    // Skip tiny edge-grazing slivers of off-frame targets that are not fed as a Source crop.
    const minSize = fedBySource ? 2 : 48;
    if (rect.w < minSize || rect.h < minSize) continue;

    let dropLine: [PixelPoint, PixelPoint] | undefined;
    const bottomZ = t.zFt - t.heightIn / 24;
    if ((t.kind === 'person' || (t.kind === 'object' && t.widthIn >= 20 && !fedBySource)) && bottomZ > 0.3 && zoom < 5) {
      const seg = projectSegmentPx(camera, aim, zoom, { xFt: t.xFt, yFt: t.yFt, zFt: bottomZ }, { xFt: t.xFt, yFt: t.yFt, zFt: 0 });
      const clipped = seg ? clipSegmentToFrame(seg[0], seg[1]) : null;
      if (clipped) dropLine = clipped;
    }
    targets.push({ id: t.id, label: t.label, kind: t.kind, distanceFt: dist, fedBySource, rect, dropLine, bounds: rect });
  }
  // Draw farthest targets first so nearer furniture sits in front.
  targets.sort((a, b) => b.distanceFt - a.distanceFt);

  // 4. Keep-out areas projected as exact hulls matching src/checks keep-out math.
  const keepOut: ProjectedKeepOut[] = [];
  for (const k of design.room.keepOut) {
    if (boxInFrame(camera, aim, zoom, k) === 'none') continue;
    const polygon = clipPolygonToFrame(boxHullPx(camera, aim, zoom, k));
    if (polygon.length < 3) continue;
    const bounds = polygonBounds(polygon);
    if (bounds.w < 3 || bounds.h < 3) continue;
    const edges = projectBoxEdges(camera, aim, zoom, k);
    keepOut.push({ id: k.id, label: k.label, polygon, edges, bounds });
  }

  // 5. Place labels cleanly without overlap, staying inside the frame.
  const placer = new LabelPlacer();
  const labels: FrameLabel[] = [];
  for (const c of crops) if (c.rect.w < W * 0.45 && c.rect.h < H * 0.45) placer.blockSoft(c.rect, 0.008);

  // Place failing/warning crops first, then Keep-out areas, then passing crops, then un-cropped targets.
  const orderedCrops = [...crops].sort((a, b) => STATUS_RANK[b.status] - STATUS_RANK[a.status] || a.rect.w * a.rect.h - b.rect.w * b.rect.h);
  const placeCropLabel = (c: ProjectedCrop) => {
    const text = c.detail ? `${c.label} · ${c.widthPx} px · ${c.detail}` : `${c.label} · ${c.widthPx} px`;
    const big = c.rect.w > W * 0.42 || c.rect.h > H * 0.42;
    const fs = big && closeUp ? Math.round(fsCrop * 1.3) : fsCrop;
    const lw = estimateTextWidth(text, fs, true);
    const lh = fs * 1.55;
    const anchor = big ? { x: c.rect.x, y: c.rect.y } : { x: c.rect.x + c.rect.w / 2, y: c.rect.y };
    const box = placer.place(candidatesForCrop(c.rect, lw, lh, big), anchor)!;
    const distToCrop = Math.hypot(
      Math.max(c.rect.x - (box.x + box.w), 0, box.x - (c.rect.x + c.rect.w)),
      Math.max(c.rect.y - (box.y + box.h), 0, box.y - (c.rect.y + c.rect.h)),
    );
    const leaderTo = distToCrop > 42 ? nearestOnRect({ x: box.x + box.w / 2, y: box.y + box.h / 2 }, c.rect) : undefined;
    labels.push({ id: `lbl-crop-${c.sourceId}`, kind: 'crop', text, box, fontSize: fs, bold: true, status: c.status, leaderTo });
  };

  for (const c of orderedCrops) if (c.status !== 'pass') placeCropLabel(c);

  for (const k of keepOut) {
    const lw = estimateTextWidth(k.label, fsKeepOut, true);
    const lh = fsKeepOut * 1.55;
    const anchor = { x: k.bounds.x + k.bounds.w / 2, y: k.bounds.y + k.bounds.h / 2 };
    const fitsIn = k.bounds.w >= lw + 20 && k.bounds.h >= lh + 20;
    const box = placer.place(candidatesForBox(k.bounds, lw, lh, fitsIn), anchor)!;
    labels.push({ id: `lbl-ko-${k.id}`, kind: 'keepout', text: k.label, box, fontSize: fsKeepOut, bold: true, status: 'fail' });
  }
  // Discourage subsequent labels from landing on top of hatched Keep-out areas.
  for (const k of keepOut) placer.blockSoft(k.bounds, 0.04);

  for (const c of orderedCrops) if (c.status === 'pass') placeCropLabel(c);

  // Target labels, most important first. Each keeps off other targets' outlines and small crops,
  // so a label sits on its own box. One that cannot find a clear spot is dropped; its outline stays.
  const KIND_RANK: Record<string, number> = { person: 0, hand: 1, board: 2, object: 3 };
  const labelled = targets
    .filter((t) => !t.fedBySource)
    .sort((a, b) => (KIND_RANK[a.kind] ?? 4) - (KIND_RANK[b.kind] ?? 4) || a.distanceFt - b.distanceFt);
  const smallCrops = crops.filter((c) => c.rect.w < W * 0.45 && c.rect.h < H * 0.45);
  for (const t of labelled) {
    const lw = estimateTextWidth(t.label, fsTarget, false);
    const lh = fsTarget * 1.5;
    const lb = t.labelBounds ?? t.bounds;
    const huge = lb.w > W * 0.6 && lb.h > H * 0.6;
    const cands = huge
      ? [
          { x: Math.max(FRAME_PAD + 8, lb.x + 18), y: Math.max(FRAME_PAD + 8, lb.y + 18), w: lw, h: lh },
          { x: Math.max(FRAME_PAD + 8, lb.x + 18), y: Math.min(H - FRAME_PAD - lh - 8, lb.y + lb.h - lh - 18), w: lw, h: lh },
          { x: Math.min(W - FRAME_PAD - lw - 8, lb.x + lb.w - lw - 18), y: Math.max(FRAME_PAD + 8, lb.y + 18), w: lw, h: lh },
          ...candidatesForBox(lb, lw, lh, true),
        ]
      : candidatesForBox(lb, lw, lh, lb.w >= lw + 24 && lb.h >= lh + 24);
    const anchor = huge ? { x: cands[0].x, y: cands[0].y } : { x: lb.x + lb.w / 2, y: lb.y + lb.h / 2 };
    const extra = [
      ...targets.filter((o) => o.id !== t.id).map((o) => ({ rect: o.bounds, weight: 0.03 })),
      ...smallCrops.filter((c) => c.targetId !== t.id).map((c) => ({ rect: c.rect, weight: 0.05 })),
    ];
    const box = placer.place(cands, anchor, { extra, optional: true });
    if (!box) continue;
    labels.push({ id: `lbl-tgt-${t.id}`, kind: 'target', text: t.label, box, fontSize: fsTarget, bold: false });
  }

  return {
    width: W,
    height: H,
    cameraId: camera.id,
    cameraLabel: camera.label,
    modeLabel,
    hasFraming: true,
    idleHint: null,
    header,
    aimPointPx: { x: W / 2, y: H / 2 },
    floorPolygon,
    wireframe,
    targets,
    keepOut,
    crops,
    labels,
  };
}
