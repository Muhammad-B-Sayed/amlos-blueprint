// The room plan as plain data: shapes, view cones and label boxes placed so they do not overlap.
// RoomPlan.tsx draws this model. Plan units are tenths of a foot; x across, y from the front wall.
import { checkKey, type CheckResult, type Design, type Target } from '../../contract';
import { mountOf, runChecks } from '../../checks';
import { aimPoint, clampZoom, distanceFt, frameHeightFt, frameWidthFt, hfovAtZoom, vfovAtZoom, viewCone } from '../../optics';

export const S = 10; // plan units per foot

export type Status = 'pass' | 'warn' | 'fail';
export type Box = { x: number; y: number; w: number; h: number };
export type Pt = { x: number; y: number };

/** A cone in plan feet: bearing and half angle in degrees, length along the centre line. */
export type ConeGeom = { bearingDeg: number; halfAngleDeg: number; lengthFt: number };

export type PlanLabel = {
  id: string;
  kind: 'camera' | 'target' | 'keepout' | 'callout' | 'dim' | 'legend';
  lines: string[];
  box: Box;
  fontSize: number;
  bold: boolean;
  status?: Status;
  rotate?: boolean; // drawn turned 90 degrees, centred in its box
  leaderFrom?: Pt; // callouts: a line from the target to the label
  leaderTo?: Pt; // where that line meets the label box
  lineSizes?: number[]; // font size per line when the lines differ
};

/**
 * A camera on the plan. A ceiling camera that looks (nearly) straight down has no cone on a
 * top-down plan; it gets a footprint instead, the patch of floor its framing covers.
 */
export type PlanCamera = {
  id: string;
  label: string;
  at: Pt;
  status: Status | 'idle';
  cone: ConeGeom | null;
  signature: string;
  overhead: boolean; // hangs from the ceiling
  footprint: Box | null; // what an overhead camera frames, in plan units
};

export type PlanShape =
  | { type: 'bar'; box: Box }
  | { type: 'rect'; box: Box }
  | { type: 'hand'; at: Pt }
  | { type: 'person'; at: Pt };

export type PlanTarget = { id: string; label: string; shape: PlanShape };
export type PlanKeepOut = { id: string; label: string; box: Box };
export type LegendItem = { id: string; swatch: 'pass' | 'fail' | 'warn' | 'keepout'; text: string; swatchBox: Box };

export type PlanModel = {
  viewBox: Box;
  room: { w: number; h: number; widthFt: number; depthFt: number };
  cameras: PlanCamera[];
  targets: PlanTarget[];
  keepOut: PlanKeepOut[];
  labels: PlanLabel[];
  legend: LegendItem[];
  halo: number; // width of the light outline behind the letters, in plan units
};

/** Label sizes in screen pixels. planModel turns them into plan units for the size the plan is drawn at. */
const FS_PX = { label: 12.5, camera: 13.5, calloutTitle: 13.5, calloutDetail: 12.5, dim: 12, legend: 12 };
type Sizes = typeof FS_PX;
const LINE_GAP = 1.15;

/** Width of a line of text in the plan's font, in the same units as fontSize. */
export type Measure = (text: string, fontSize: number, bold: boolean) => number;

/** Options for planModel: the size the plan is drawn at, and a way to measure text. */
export type PlanOpts = { fit?: { width: number; height: number }; measure?: Measure };

/** Plan units per screen pixel when the drawn size is unknown, as on a 1280 by 720 builder. */
const DEFAULT_PX_PER_UNIT = 2.2;

let canvasCtx: CanvasRenderingContext2D | null | undefined;
/** Measures Lato with a canvas when there is one, or estimates it otherwise. Errs a little wide so boxes cover the ink. */
export function textWidth(text: string, fontSize: number, bold = false): number {
  if (canvasCtx === undefined) {
    try {
      canvasCtx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
    } catch {
      canvasCtx = null;
    }
  }
  if (canvasCtx) {
    // Measure at 100px and scale, so tiny plan-unit sizes do not round badly.
    canvasCtx.font = `${bold ? 700 : 400} 100px Lato, system-ui, sans-serif`;
    return (canvasCtx.measureText(text).width * fontSize) / 100 + fontSize * 0.25;
  }
  return text.length * fontSize * (bold ? 0.56 : 0.52) + fontSize * 0.25;
}

export function overlaps(a: Box, b: Box, pad = 0): boolean {
  return a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;
}

const inside = (b: Box, outer: Box) => b.x >= outer.x && b.y >= outer.y && b.x + b.w <= outer.x + outer.w && b.y + b.h <= outer.y + outer.h;
const overlapArea = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** The point on a box nearest to p, where a callout's leader line ends. */
export function nearestOnBox(p: Pt, b: Box): Pt {
  return { x: Math.min(Math.max(p.x, b.x), b.x + b.w), y: Math.min(Math.max(p.y, b.y), b.y + b.h) };
}

/** The point on box `from` nearest to box `to`: where a leader leaves a board or a piece of furniture. */
export function nearestBetween(from: Box, to: Box): Pt {
  const axis = (a0: number, a1: number, b0: number, b1: number) => (a1 < b0 ? a1 : a0 > b1 ? a0 : (Math.max(a0, b0) + Math.min(a1, b1)) / 2);
  return { x: axis(from.x, from.x + from.w, to.x, to.x + to.w), y: axis(from.y, from.y + from.h, to.y, to.y + to.h) };
}

/** A callout's leader line for a label box: from the nearest point of what it names to the nearest point of the box. */
export function leaderFor(from: Box, box: Box): [Pt, Pt] {
  const a = nearestBetween(from, box);
  return [a, nearestOnBox(a, box)];
}

/** True if the segment a-b passes through the box grown by pad. */
export function segmentHitsBox(a: Pt, b: Pt, box: Box, pad = 0): boolean {
  const x0 = box.x - pad;
  const x1 = box.x + box.w + pad;
  const y0 = box.y - pad;
  const y1 = box.y + box.h + pad;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const p = [-dx, dx, -dy, dy];
  const q = [a.x - x0, x1 - a.x, a.y - y0, y1 - a.y];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return false;
      continue;
    }
    const t = q[i] / p[i];
    if (p[i] < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return false;
  }
  return true;
}

/** True if two segments cross (touching at an end counts). */
export function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o = (p: Pt, q: Pt, r: Pt) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
}

/** How much a label minds covering something: another label never, a drawn shape a little, a dashed cone line hardly. */
type Weight = 'label' | 'shape' | 'soft';
const WEIGHT: Record<Weight, number> = { label: 1e6, shape: 2, soft: 0.4 };
const DIST_COST = 0.15; // per plan unit between a label and what it names
const LEADER_PAD = 2; // a leader line keeps this far from any label

/**
 * Label placement: each label takes the cheapest spot, weighing what it covers against how far it sits from its anchor.
 * Callout leader lines count too: no label sits on a leader, and no leader runs through a label or another leader.
 */
class Placer {
  private taken: { box: Box; owner: string; weight: Weight }[] = [];
  private leaders: { a: Pt; b: Pt; owner: string }[] = [];
  /** What every placed label has cost so far, to compare whole layouts. */
  total = 0;
  constructor(private bounds: Box, private room: Box) {}

  mark() {
    return { taken: this.taken.length, leaders: this.leaders.length, total: this.total };
  }

  rollback(m: ReturnType<Placer['mark']>) {
    this.taken.length = m.taken;
    this.leaders.length = m.leaders;
    this.total = m.total;
  }

  private anchorInRoom(anchor: Pt | undefined, keepInRoom: boolean): boolean {
    return keepInRoom || (!!anchor && anchor.x > 2 && anchor.y > 2 && anchor.x < this.room.x + this.room.w - 2 && anchor.y < this.room.y + this.room.h - 2);
  }

  /** The k cheapest candidates that fit the sheet, cheapest first, without taking any. */
  ranked(candidates: Box[], owner: string, anchor: Pt | undefined, keepInRoom: boolean, leader: Box | undefined, k: number): Box[] {
    const air = this.anchorInRoom(anchor, keepInRoom);
    return candidates
      .filter((c) => inside(c, this.bounds))
      .map((c, i) => ({ c, cost: this.cost(c, owner, anchor, air, leader) + i * 0.01 }))
      .sort((a, b) => a.cost - b.cost)
      .slice(0, k)
      .map((x) => x.c);
  }

  /** Takes a box chosen elsewhere, counting its cost. */
  placeAt(box: Box, owner: string, anchor: Pt | undefined, keepInRoom: boolean, leader: Box | undefined): Box {
    this.total += this.cost(box, owner, anchor, this.anchorInRoom(anchor, keepInRoom), leader);
    this.commit(box, owner, leader);
    return box;
  }

  private commit(box: Box, owner: string, leader: Box | undefined) {
    this.take(box, owner);
    if (leader) {
      const [a, b] = leaderFor(leader, box);
      this.leaders.push({ a, b, owner });
    }
  }

  block(box: Box, owner: string, weight: Weight = 'shape') {
    this.taken.push({ box, owner, weight });
  }

  take(box: Box, owner: string) {
    this.taken.push({ box, owner, weight: 'label' });
  }

  private cost(b: Box, owner: string, anchor: Pt | undefined, anchorInRoom: boolean, leader: Box | undefined, ignore: string[] = []): number {
    let cost = 0;
    for (const t of this.taken) {
      if (t.weight !== 'label' && (t.owner === owner || ignore.includes(t.owner))) continue;
      const pad = t.weight === 'label' ? 5 : 1;
      if (!overlaps(b, t.box, pad)) continue;
      cost += WEIGHT[t.weight] * Math.max(1, overlapArea(b, t.box));
    }
    for (const l of this.leaders) if (l.owner !== owner && segmentHitsBox(l.a, l.b, b, LEADER_PAD)) cost += WEIGHT.label;
    if (leader) {
      const [from, to] = leaderFor(leader, b);
      for (const t of this.taken) if (t.weight === 'label' && t.owner !== owner && segmentHitsBox(from, to, t.box, LEADER_PAD)) cost += WEIGHT.label;
      for (const l of this.leaders) if (segmentsCross(from, to, l.a, l.b)) cost += WEIGHT.label / 10;
    }
    if (anchor) {
      const near = leader ? nearestBetween(leader, b) : anchor;
      const dx = Math.max(b.x - near.x, 0, near.x - (b.x + b.w));
      const dy = Math.max(b.y - near.y, 0, near.y - (b.y + b.h));
      cost += Math.hypot(dx, dy) * DIST_COST;
      // A label for something inside the room reads best inside the room too.
      if (anchorInRoom && !inside(b, this.room)) cost += leader ? 60 : 12;
    }
    return cost;
  }

  /** Picks the cheapest box. With leader set, a line from that shape to the box is drawn and kept clear too. */
  place(candidates: Box[], owner: string, anchor?: Pt, keepInRoom = false, leader?: Box, ignore?: string[]): Box {
    const anchorInRoom = this.anchorInRoom(anchor, keepInRoom);
    let best = candidates[0];
    let bestCost = Infinity;
    const consider = (c: Box, extra: number) => {
      if (!inside(c, this.bounds)) return;
      const cost = this.cost(c, owner, anchor, anchorInRoom, leader, ignore) + extra;
      if (cost < bestCost) {
        bestCost = cost;
        best = c;
      }
    };
    candidates.forEach((c, i) => consider(c, i * 0.01));
    // Nothing good among the preferred spots: try the sheet near the anchor, then anywhere on it.
    if (anchor && bestCost > 8) {
      const like = candidates[0];
      for (const reach of [140, Infinity]) {
        for (let y = this.bounds.y; y + like.h <= this.bounds.y + this.bounds.h; y += 4)
          for (let x = this.bounds.x; x + like.w <= this.bounds.x + this.bounds.w; x += 4) {
            if (Math.abs(x + like.w / 2 - anchor.x) > reach || Math.abs(y + like.h / 2 - anchor.y) > reach) continue;
            consider({ x, y, w: like.w, h: like.h }, 1);
          }
        if (bestCost < WEIGHT.label / 20) break;
      }
    }
    this.total += bestCost;
    this.commit(best, owner, leader);
    return best;
  }
}

function around(a: Pt, w: number, h: number, radii: number[]): Box[] {
  const out: Box[] = [];
  for (const r of radii) {
    const d = r * 0.72;
    out.push(
      { x: a.x + r, y: a.y - h / 2, w, h },
      { x: a.x - r - w, y: a.y - h / 2, w, h },
      { x: a.x - w / 2, y: a.y + r, w, h },
      { x: a.x - w / 2, y: a.y - r - h, w, h },
      { x: a.x + d, y: a.y + d, w, h },
      { x: a.x + d, y: a.y - d - h, w, h },
      { x: a.x - d - w, y: a.y + d, w, h },
      { x: a.x - d - w, y: a.y - d - h, w, h },
    );
  }
  return out;
}

function aroundBox(b: Box, w: number, h: number, gap = 4): Box[] {
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const out: Box[] = [];
  for (const g of [gap, gap + 10, gap + 22]) {
    out.push(
      { x: cx - w / 2, y: b.y + b.h + g, w, h },
      { x: cx - w / 2, y: b.y - g - h, w, h },
      { x: b.x + b.w + g, y: cy - h / 2, w, h },
      { x: b.x - g - w, y: cy - h / 2, w, h },
      { x: b.x, y: b.y + b.h + g, w, h },
      { x: b.x + b.w - w, y: b.y + b.h + g, w, h },
    );
  }
  return out;
}

const fmtFt = (n: number) => `${Number(n.toFixed(1))} ft`;
const round = (n: number) => Math.round(n);
const worse = (a: Status, b: Status): Status => (a === 'fail' || b === 'fail' ? 'fail' : a === 'warn' || b === 'warn' ? 'warn' : 'pass');

/** The short number line under a callout, such as "185 px, needs 960". */
export function calloutDetail(c: CheckResult): string {
  const { pixels, needed } = c.numbers;
  if (pixels !== undefined && needed !== undefined) {
    return c.checkId === 'legibility' ? `${round(pixels)} px letters, needs ${round(needed)}` : `${round(pixels)} px, needs ${round(needed)}`;
  }
  if (c.checkId === 'keep-out') return 'shows a Keep-out area';
  const first = c.message.split('. ')[0].replace(/\.$/, '');
  return first.length > 34 ? `${first.slice(0, 33)}…` : first;
}

/** Which wall a point sits on or nearest to. */
function nearestWall(t: { xFt: number; yFt: number }, wFt: number, dFt: number): 'front' | 'rear' | 'left' | 'right' {
  const d = { front: t.yFt, rear: dFt - t.yFt, left: t.xFt, right: wFt - t.xFt };
  return (Object.keys(d) as (keyof typeof d)[]).reduce((a, b) => (d[b] < d[a] ? b : a));
}

/** A ceiling camera looks straight down when its aim is within this many feet across per foot of drop (about 60 degrees down or steeper). */
const STRAIGHT_DOWN = 0.6;

/** The targets a camera frames in a Scene, and the point it aims at. */
function framed(design: Design, cameraId: string, sceneId: string) {
  const cam = design.cameras.find((c) => c.id === cameraId);
  const framing = cam?.framings.find((f) => f.sceneId === sceneId);
  if (!cam || !framing) return null;
  const byId = new Map(design.room.targets.map((t) => [t.id, t]));
  const targets = framing.targetIds.map((id) => byId.get(id)).filter((t): t is Target => !!t);
  if (targets.length === 0) return null;
  return { cam, framing, targets, aim: aimPoint(targets) };
}

/** True when a ceiling camera looks down on what it frames in this Scene, so a plan shows a footprint, not a cone. */
export function looksDown(design: Design, cameraId: string, sceneId: string): boolean {
  const f = framed(design, cameraId, sceneId);
  if (!f || mountOf(f.cam, design) !== 'ceiling') return false;
  const across = Math.hypot(f.aim.xFt - f.cam.xFt, f.aim.yFt - f.cam.yFt);
  const drop = f.cam.zFt - f.aim.zFt;
  return drop > 0 && across <= drop * STRAIGHT_DOWN;
}

/** A camera's cone for a Scene, or null if it frames no targets there or looks straight down on them. */
export function coneFor(design: Design, cameraId: string, sceneId: string): { cone: ConeGeom; signature: string } | null {
  const f = framed(design, cameraId, sceneId);
  if (!f || looksDown(design, cameraId, sceneId)) return null;
  const { cam, framing, targets, aim } = f;
  const vc = viewCone(cam, aim, clampZoom(framing.zoom));
  // Reach the farthest framed target, measured along the centre line, plus a little.
  const ux = Math.cos((vc.bearingDeg * Math.PI) / 180);
  const uy = Math.sin((vc.bearingDeg * Math.PI) / 180);
  const far = Math.max(...targets.map((t) => (t.xFt - cam.xFt) * ux + (t.yFt - cam.yFt) * uy));
  return {
    cone: { bearingDeg: vc.bearingDeg, halfAngleDeg: vc.halfAngleDeg, lengthFt: Math.max(2, far + 0.6) },
    signature: `${framing.zoom}|${framing.targetIds.join(',')}`,
  };
}

/** The floor patch a downward-looking ceiling camera frames in a Scene, in plan units, or null. Frame width across, frame height deep. */
export function footprintFor(design: Design, cameraId: string, sceneId: string): Box | null {
  const f = framed(design, cameraId, sceneId);
  if (!f || !looksDown(design, cameraId, sceneId)) return null;
  const zoom = clampZoom(f.framing.zoom);
  const d = distanceFt(f.cam, f.aim);
  const w = frameWidthFt(d, hfovAtZoom(zoom)) * S;
  const h = frameHeightFt(d, vfovAtZoom(zoom)) * S;
  return { x: f.aim.xFt * S - w / 2, y: f.aim.yFt * S - h / 2, w, h };
}

/** A copy of the Design that holds only one Scene, the Modes that use it and the framings for it. */
function sceneOnly(design: Design, sceneId: string): Design {
  return {
    ...design,
    scenes: design.scenes.filter((s) => s.id === sceneId),
    modes: design.modes.filter((m) => m.sceneId === sceneId),
    cameras: design.cameras.map((c) => ({ ...c, framings: c.framings.filter((f) => f.sceneId === sceneId) })),
  };
}

/**
 * The Check results that belong to one Scene. A result names a Source or camera, not a Scene, and
 * holds the worst across every Scene that shows it, so a warning from Scanning would otherwise colour
 * Briefing too. The Checks run again on this Scene alone: a failing or warning result stays only if it
 * also fails or warns here, with this Scene's numbers. Results about the whole Design pass through.
 */
export function checksForScene(design: Design, sceneId: string, checks: CheckResult[]): CheckResult[] {
  if (!design.scenes.some((s) => s.id === sceneId)) return checks;
  let own: Map<string, CheckResult>;
  try {
    own = new Map(runChecks(sceneOnly(design, sceneId)).map((r) => [checkKey(r), r]));
  } catch {
    return checks;
  }
  const out: CheckResult[] = [];
  for (const c of checks) {
    if (c.status === 'pass') continue;
    const here = own.get(checkKey(c));
    if (!here) {
      if (c.subjectId === design.id) out.push(c);
      continue;
    }
    if (here.status !== 'pass') out.push(here);
  }
  return out;
}

/** Plan points of a cone: apex, then the two far corners. */
export function conePoints(apex: Pt, g: ConeGeom): [Pt, Pt, Pt] {
  const rad = Math.PI / 180;
  const l = (g.lengthFt * S) / Math.cos(g.halfAngleDeg * rad);
  const edge = (deg: number) => ({ x: apex.x + l * Math.cos(deg * rad), y: apex.y + l * Math.sin(deg * rad) });
  return [apex, edge(g.bearingDeg - g.halfAngleDeg), edge(g.bearingDeg + g.halfAngleDeg)];
}

export function planModel(design: Design, sceneId: string, checks: CheckResult[], opts: PlanOpts = {}): PlanModel {
  const { widthFt, depthFt } = design.room;
  const W = widthFt * S;
  const H = depthFt * S;
  // Screen pixels per plan unit, from the size the plan is drawn at, so letters come out the same size on any room.
  const fit = opts.fit && opts.fit.width > 50 && opts.fit.height > 50 ? opts.fit : null;
  const pxPerUnit = fit ? Math.min(fit.width / (W + 64), fit.height / (H + 76)) : DEFAULT_PX_PER_UNIT;
  const FS = Object.fromEntries(Object.entries(FS_PX).map(([k, v]) => [k, Math.min(16, Math.max(3, v / pxPerUnit))])) as Sizes;
  const halo = 3.2 / pxPerUnit;
  const measure: Measure = opts.measure ?? textWidth;
  const labelBox = (lines: string[], sizes: number[], bold: boolean[]) => ({
    w: Math.max(...lines.map((l, i) => measure(l, sizes[i], bold[i]))),
    h: sizes.reduce((sum, f) => sum + f * LINE_GAP, 0),
  });
  const sourcesById = new Map(design.sources.map((s) => [s.id, s]));
  const targetsById = new Map(design.room.targets.map((t) => [t.id, t]));
  const camsById = new Map(design.cameras.map((c) => [c.id, c]));

  // Sources this Scene can show: its tiles plus the Views offered in Modes that use it.
  const scene = design.scenes.find((s) => s.id === sceneId);
  const inScene = new Set<string>(scene?.tiles.map((t) => t.sourceId) ?? []);
  for (const m of design.modes) if (m.sceneId === sceneId) m.offeredSourceIds.forEach((id) => inScene.add(id));

  // Failing and warning Checks, tied to a camera and a place on the plan.
  type Flag = { key: string; check: CheckResult; cameraId?: string; title: string; anchor: Pt; targetId?: string };
  const flags: Flag[] = [];
  // Only results for this Scene: see checksForScene.
  for (const c of checksForScene(design, sceneId, checks)) {
    if (c.status === 'pass') continue;
    const src = sourcesById.get(c.subjectId);
    if (src) {
      if (scene && !inScene.has(src.id)) continue;
      const cam = src.cameraId ? camsById.get(src.cameraId) : undefined;
      const tgt = src.targetId ? targetsById.get(src.targetId) : undefined;
      const at = tgt ?? cam;
      if (!at) continue;
      flags.push({
        key: `${c.checkId}:${c.subjectId}`,
        check: c,
        cameraId: cam?.id,
        title: cam ? `${src.label} from ${cam.label}` : src.label,
        anchor: { x: at.xFt * S, y: at.yFt * S },
        targetId: tgt?.id,
      });
      continue;
    }
    const cam = camsById.get(c.subjectId);
    if (cam) {
      flags.push({ key: `${c.checkId}:${c.subjectId}`, check: c, cameraId: cam.id, title: cam.label, anchor: { x: cam.xFt * S, y: cam.yFt * S } });
      continue;
    }
    const tgt = targetsById.get(c.subjectId);
    if (tgt) flags.push({ key: `${c.checkId}:${c.subjectId}`, check: c, title: tgt.label, anchor: { x: tgt.xFt * S, y: tgt.yFt * S }, targetId: tgt.id });
  }

  const cameras: PlanCamera[] = design.cameras.map((cam) => {
    const c = coneFor(design, cam.id, sceneId);
    const own = flags.filter((f) => f.cameraId === cam.id).map((f) => f.check.status as Status);
    const status = own.reduce<Status>(worse, 'pass');
    const footprint = footprintFor(design, cam.id, sceneId);
    return {
      id: cam.id,
      label: cam.label,
      at: { x: cam.xFt * S, y: cam.yFt * S },
      cone: c?.cone ?? null,
      signature: c?.signature ?? '',
      status: c || footprint || own.length ? status : 'idle',
      overhead: mountOf(cam, design) === 'ceiling',
      footprint,
    };
  });

  const targets: PlanTarget[] = [];
  for (const t of design.room.targets) {
    const at = { x: t.xFt * S, y: t.yFt * S };
    if (t.kind === 'board') {
      const len = (t.widthIn / 12) * S;
      const wall = nearestWall(t, widthFt, depthFt);
      const thick = 6;
      const box =
        wall === 'front' || wall === 'rear'
          ? { x: at.x - len / 2, y: (wall === 'front' ? 0 : H) - thick / 2, w: len, h: thick }
          : { x: (wall === 'left' ? 0 : W) - thick / 2, y: at.y - len / 2, w: thick, h: len };
      targets.push({ id: t.id, label: t.label, shape: { type: 'bar', box } });
    } else if (t.kind === 'object') {
      const w = Math.max((t.widthIn / 12) * S, 6);
      const h = Math.max((t.heightIn / 12) * S, 6);
      targets.push({ id: t.id, label: t.label, shape: { type: 'rect', box: { x: at.x - w / 2, y: at.y - h / 2, w, h } } });
    } else if (t.kind === 'hand') {
      targets.push({ id: t.id, label: t.label, shape: { type: 'hand', at } });
    } else if (t.kind === 'person') {
      targets.push({ id: t.id, label: t.label, shape: { type: 'person', at } });
    }
    // 'room' targets are a View of the room, not a thing in it, so the plan draws nothing for them.
  }

  const keepOut: PlanKeepOut[] = design.room.keepOut.map((k) => {
    const w = Math.max(k.widthFt * S, 8);
    const h = Math.max(k.depthFt * S, 8);
    const cx = (k.xFt + k.widthFt / 2) * S;
    const cy = (k.yFt + k.depthFt / 2) * S;
    return { id: k.id, label: k.label, box: { x: cx - w / 2, y: cy - h / 2, w, h } };
  });

  // Sheet: room plus margins for the size labels, outside camera labels and the legend.
  const legendTexts: { id: string; swatch: LegendItem['swatch']; text: string }[] = [
    { id: 'lg-pass', swatch: 'pass', text: 'View cone' },
    { id: 'lg-fail', swatch: 'fail', text: 'Fails a Check' },
    { id: 'lg-warn', swatch: 'warn', text: 'Warning' },
    { id: 'lg-ko', swatch: 'keepout', text: 'Keep-out area' },
  ];
  const left = -30;
  const top = -30;
  const sheetW = W - left + 34;
  // The legend sits on one line at the bottom right, clear of the builder's pop-up panels at the bottom left.
  // If it is too wide it shrinks a little first, and wraps only after that.
  const legendSize = (fs: number) => {
    const sw = { w: fs * 1.2, h: fs * 0.8, gap: fs * 1.6, after: fs * 1.2, row: fs * 1.5 };
    const itemW = legendTexts.map((l) => sw.gap + measure(l.text, fs, false) + sw.after);
    return { fs, sw, itemW, total: itemW.reduce((a, b) => a + b, 0) - sw.after };
  };
  const legendRoom = sheetW - 16;
  let lg = legendSize(FS.legend);
  if (lg.total > legendRoom) lg = legendSize(Math.max(FS.legend * 0.8, (FS.legend * legendRoom) / lg.total));
  const { sw, itemW } = lg;
  const rows: number[][] = [[]];
  let rowW = 0;
  itemW.forEach((w, i) => {
    if (rowW + w - sw.after > legendRoom && rows[rows.length - 1].length) {
      rows.push([]);
      rowW = 0;
    }
    rows[rows.length - 1].push(i);
    rowW += w;
  });
  const legendTop = H + 26;
  const viewBox: Box = { x: left, y: top, w: sheetW, h: legendTop + rows.length * sw.row + 4 - top };
  const placer = new Placer(viewBox, { x: 0, y: 0, w: W, h: H });
  const labels: PlanLabel[] = [];
  const legend: LegendItem[] = [];
  rows.forEach((row, r) => {
    const width = row.reduce((sum, i) => sum + itemW[i], 0) - sw.after;
    let x = left + sheetW - 8 - width;
    const y = legendTop + r * sw.row;
    for (const i of row) {
      const l = legendTexts[i];
      const tw = measure(l.text, lg.fs, false);
      const lh = lg.fs * LINE_GAP;
      const swatchBox = { x, y: y + (lh - sw.h) / 2, w: sw.w, h: sw.h };
      const box = { x: x + sw.gap, y, w: tw, h: lh };
      legend.push({ ...l, swatchBox });
      labels.push({ id: l.id, kind: 'legend', lines: [l.text], box, fontSize: lg.fs, bold: false });
      placer.take({ x, y, w: sw.gap + tw, h: lh }, l.id);
      x += itemW[i];
    }
  });

  // Room size labels.
  const wText = fmtFt(widthFt);
  const wBox = { x: W / 2 - measure(wText, FS.dim, false) / 2, y: -13 - FS.dim * LINE_GAP, w: measure(wText, FS.dim, false), h: FS.dim * LINE_GAP };
  const dText = fmtFt(depthFt);
  const dBox = { x: W + 11, y: H / 2 - measure(dText, FS.dim, false) / 2, w: FS.dim * LINE_GAP, h: measure(dText, FS.dim, false) };
  labels.push({ id: 'dim-w', kind: 'dim', lines: [wText], box: wBox, fontSize: FS.dim, bold: false });
  labels.push({ id: 'dim-d', kind: 'dim', lines: [dText], box: dBox, fontSize: FS.dim, bold: false, rotate: true });
  placer.take(wBox, 'dim-w');
  placer.take(dBox, 'dim-d');

  // Shapes that labels should not cover.
  for (const c of cameras) {
    placer.block({ x: c.at.x - 9, y: c.at.y - 9, w: 18, h: 18 }, c.id);
    if (c.footprint) placer.block(c.footprint, `fp-${c.id}`, 'soft');
  }
  placer.block({ x: 0, y: -12, w: W, h: 4 }, 'dim');
  placer.block({ x: W + 6, y: 0, w: 4, h: H }, 'dim');
  // Walls: a label sitting on a wall line is hard to read.
  placer.block({ x: -3, y: -3, w: W + 6, h: 6 }, 'wall');
  placer.block({ x: -3, y: H - 3, w: W + 6, h: 6 }, 'wall');
  placer.block({ x: -3, y: -3, w: 6, h: H + 6 }, 'wall');
  placer.block({ x: W - 3, y: -3, w: 6, h: H + 6 }, 'wall');
  // Furniture is blocked too, so other labels go beside it. Its own label may still sit inside it.
  for (const t of targets) {
    const s = t.shape;
    if (s.type === 'bar' || s.type === 'rect') placer.block(s.box, t.id);
    else {
      const r = s.type === 'hand' ? 4.5 : 7;
      placer.block({ x: s.at.x - r, y: s.at.y - r, w: 2 * r, h: 2 * r }, t.id);
    }
  }
  for (const k of keepOut) placer.block(k.box, k.id);
  // Cone edges, as a row of small boxes, so labels prefer open floor to sitting on a dashed line.
  for (const c of cameras) {
    if (!c.cone) continue;
    const [apex, e1, e2] = conePoints(c.at, c.cone);
    for (const e of [e1, e2]) {
      const len = Math.hypot(e.x - apex.x, e.y - apex.y);
      for (let d = 10; d < len; d += 4) {
        const p = { x: apex.x + ((e.x - apex.x) * d) / len, y: apex.y + ((e.y - apex.y) * d) / len };
        if (p.x < 0 || p.y < 0 || p.x > W || p.y > H) continue;
        placer.block({ x: p.x - 1, y: p.y - 1, w: 2, h: 2 }, `cone-${c.id}`, 'soft');
      }
    }
  }

  // Camera labels first: short and close to their dot. A ceiling camera says so on a second line.
  for (const c of cameras) {
    const lines = c.overhead ? [c.label, 'on the ceiling'] : [c.label];
    const sizes = c.overhead ? [FS.camera, FS.calloutDetail] : [FS.camera];
    const { w, h } = labelBox(lines, sizes, [true, false]);
    const box = placer.place(around(c.at, w, h, [10, 16, 26, 40]), c.id, c.at);
    labels.push({
      id: `lbl-${c.id}`,
      kind: 'camera',
      lines,
      lineSizes: c.overhead ? sizes : undefined,
      box,
      fontSize: FS.camera,
      bold: true,
      status: c.status === 'idle' ? undefined : c.status,
    });
  }

  // Callouts for failing and warning Checks. Each leader line is kept clear of every label.
  const callout = (f: Flag) => {
    const lines = [f.title, calloutDetail(f.check)];
    const { w, h } = labelBox(lines, [FS.calloutTitle, FS.calloutDetail], [true, false]);
    // A board or a piece of furniture sends its leader from its nearest edge; anything else from its centre.
    const shape = targets.find((t) => t.id === f.targetId)?.shape;
    const from = shape && (shape.type === 'bar' || shape.type === 'rect') ? shape.box : { x: f.anchor.x, y: f.anchor.y, w: 0, h: 0 };
    return { f, lines, from, owner: `co-${f.key}`, cands: around(f.anchor, w, h, [18, 28, 40, 54, 70, 90]) };
  };
  const pushCallout = (c: ReturnType<typeof callout>, box: Box) => {
    const [leaderFrom, leaderTo] = leaderFor(c.from, box);
    labels.push({
      id: c.owner,
      kind: 'callout',
      lines: c.lines,
      lineSizes: [FS.calloutTitle, FS.calloutDetail],
      box,
      fontSize: FS.calloutTitle,
      bold: true,
      status: c.f.check.status as Status,
      leaderFrom,
      leaderTo,
    });
  };
  const placeCallout = (f: Flag) => {
    const c = callout(f);
    pushCallout(c, placer.place(c.cands, c.owner, f.anchor, true, c.from));
  };
  const fails = flags.filter((f) => f.check.status === 'fail');
  const warns = flags.filter((f) => f.check.status === 'warn');

  /** Every label after the first failing callout: other failing callouts, Keep-out and target labels, then warnings. */
  const placeRest = () => {
    fails.slice(1).forEach(placeCallout);

    for (const k of keepOut) {
      const { w, h } = labelBox([k.label], [FS.label], [false]);
      const box = placer.place([...aroundBox(k.box, w, h), ...around({ x: k.box.x + k.box.w / 2, y: k.box.y + k.box.h / 2 }, w, h, [30, 44, 60])], k.id, { x: k.box.x + k.box.w / 2, y: k.box.y + k.box.h / 2 });
      labels.push({ id: `lbl-${k.id}`, kind: 'keepout', lines: [k.label], box, fontSize: FS.label, bold: false });
    }

    for (const t of targets) {
      const { w, h } = labelBox([t.label], [FS.label], [false]);
      const s = t.shape;
      let cands: Box[];
      if (s.type === 'rect') {
        const c = { x: s.box.x + s.box.w / 2, y: s.box.y + s.box.h / 2 };
        const fitsInside = w + 4 <= s.box.w && h + 4 <= s.box.h;
        const insideCands = fitsInside
          ? [
              { x: c.x - w / 2, y: c.y - h / 2, w, h },
              { x: c.x - w / 2, y: s.box.y + s.box.h - h - 3, w, h },
              { x: c.x - w / 2, y: s.box.y + 3, w, h },
            ]
          : [];
        cands = [...insideCands, ...aroundBox(s.box, w, h), ...around(c, w, h, [30, 44, 60])];
      } else if (s.type === 'bar') {
        cands = [...aroundBox(s.box, w, h, 3), ...around({ x: s.box.x + s.box.w / 2, y: s.box.y + s.box.h / 2 }, w, h, [24, 36, 50])];
      } else {
        cands = around(s.at, w, h, [8, 13, 20, 30, 42]);
      }
      // A hand or a person may be labelled on the furniture it is on, such as a probe hand on the bed.
      const holders =
        s.type === 'hand' || s.type === 'person'
          ? targets.filter((o) => o.shape.type === 'rect' && o.shape.box.x <= s.at.x && s.at.x <= o.shape.box.x + o.shape.box.w && o.shape.box.y <= s.at.y && s.at.y <= o.shape.box.y + o.shape.box.h).map((o) => o.id)
          : [];
      const box = placer.place(cands, t.id, s.type === 'bar' || s.type === 'rect' ? { x: s.box.x + s.box.w / 2, y: s.box.y + s.box.h / 2 } : s.at, false, undefined, holders);
      labels.push({ id: `lbl-${t.id}`, kind: 'target', lines: [t.label], box, fontSize: FS.label, bold: false });
    }

    warns.forEach(placeCallout);
  };

  // The first failing callout goes right after the camera labels, so it wins any conflict. It tries its
  // few best spots and keeps the one that leaves the best layout for every other label.
  if (fails.length) {
    const first = callout(fails[0]);
    const args = [first.owner, first.f.anchor, true, first.from] as const;
    const options = placer.ranked(first.cands, ...args, 6);
    const start = placer.mark();
    const n = labels.length;
    options.push(placer.place(first.cands, ...args));
    placer.rollback(start);
    let best = options[0];
    let bestTotal = Infinity;
    for (const box of options) {
      placer.placeAt(box, ...args);
      placeRest();
      if (placer.total < bestTotal) {
        bestTotal = placer.total;
        best = box;
      }
      placer.rollback(start);
      labels.length = n;
    }
    pushCallout(first, placer.placeAt(best, ...args));
  }
  placeRest();

  return { viewBox, room: { w: W, h: H, widthFt, depthFt }, cameras, targets, keepOut, labels, legend, halo };
}
