// What the Model look draws, decided from the model alone: kinds, labels and sizes, never a fixture id.
// Pure: plain numbers in feet, Design axes. No three.js, so vitest checks it in node.
import type { KeepOutArea, Room } from '../../../contract';
import type { CameraPose, RoomShell, Solid, Wall } from '../types';

// ---------- walls ----------

/** How far along a wall a point is, measured from the wall's start corner (x for front and rear, y for left and right). */
export function alongWall(wall: Wall, p: { xFt: number; yFt: number }): number {
  return wall === 'front' || wall === 'rear' ? p.xFt : p.yFt;
}

/** Length of a wall in feet. */
export function wallLength(wall: Wall, shell: Pick<RoomShell, 'widthFt' | 'depthFt'>): number {
  return wall === 'front' || wall === 'rear' ? shell.widthFt : shell.depthFt;
}

/** A point on a wall's inner face, `offFt` into the room. */
export function wallPoint(wall: Wall, along: number, zFt: number, offFt: number, shell: Pick<RoomShell, 'widthFt' | 'depthFt'>) {
  switch (wall) {
    case 'front':
      return { xFt: along, yFt: offFt, zFt };
    case 'rear':
      return { xFt: along, yFt: shell.depthFt - offFt, zFt };
    case 'left':
      return { xFt: offFt, yFt: along, zFt };
    case 'right':
      return { xFt: shell.widthFt - offFt, yFt: along, zFt };
  }
}

/** The wall nearest a plan point, and how far it is. */
export function nearestWallOf(p: { xFt: number; yFt: number }, shell: Pick<RoomShell, 'widthFt' | 'depthFt'>): { wall: Wall; distFt: number } {
  const d: [Wall, number][] = [
    ['front', p.yFt],
    ['rear', shell.depthFt - p.yFt],
    ['left', p.xFt],
    ['right', shell.widthFt - p.xFt],
  ];
  const [wall, distFt] = d.reduce((a, b) => (b[1] < a[1] ? b : a));
  return { wall, distFt };
}

/** The parts of [0, length] not covered by any gap, each gap padded. Used to break a baseboard around doors. */
export function segmentsAround(length: number, gaps: [number, number][], padFt = 0): [number, number][] {
  const cuts = gaps
    .map(([a, b]) => [Math.max(0, Math.min(a, b) - padFt), Math.min(length, Math.max(a, b) + padFt)] as [number, number])
    .filter(([a, b]) => b > a)
    .sort((p, q) => p[0] - q[0]);
  const out: [number, number][] = [];
  let at = 0;
  for (const [a, b] of cuts) {
    if (a > at + 1e-6) out.push([at, a]);
    at = Math.max(at, b);
  }
  if (length > at + 1e-6) out.push([at, length]);
  return out;
}

// ---------- doors, openings and furniture from Keep-out areas ----------

export type OpeningKind = 'door' | 'opening';
export type Opening = {
  id: string;
  kind: OpeningKind;
  wall: Wall;
  from: number; // along the wall, feet
  to: number;
  heightFt: number;
  /** Which end the hinge is at: the one nearer a room corner. The handle is at the other end. */
  hinge: 'from' | 'to';
};

const DOOR_WORDS = /\bdoors?\b/i;
const OPENING_WORDS = /\b(arch|archway|doorway|opening|hall|hallway|passage|entrance|entry)\b/i;
const SHELF_WORDS = /\b(shelf|shelves|shelving|cabinet|cabinets|storage|rack|racks|cupboard|cupboards|bookcase|locker|lockers)\b/i;
const SEAT_WORDS = /\b(seat|seats|seating|chairs?|audience|students|desks)\b/i;

/** A door or an opening for a Keep-out area that touches a wall and is named like one. Null otherwise. */
export function openingFor(k: KeepOutArea, room: Pick<Room, 'widthFt' | 'depthFt' | 'ceilingFt'>): Opening | null {
  const isDoor = DOOR_WORDS.test(k.label);
  if (!isDoor && !OPENING_WORDS.test(k.label)) return null;
  const mid = { xFt: k.xFt + k.widthFt / 2, yFt: k.yFt + k.depthFt / 2 };
  const { wall } = nearestWallOf(mid, room);
  // It has to touch its wall: a Keep-out area in the middle of the room is not a doorway.
  const gap = { front: k.yFt, rear: room.depthFt - (k.yFt + k.depthFt), left: k.xFt, right: room.widthFt - (k.xFt + k.widthFt) }[wall];
  if (gap > 1) return null;
  const len = wallLength(wall, room);
  const a = wall === 'front' || wall === 'rear' ? k.xFt : k.yFt;
  const b = a + (wall === 'front' || wall === 'rear' ? k.widthFt : k.depthFt);
  const from = Math.max(0, Math.min(a, len));
  const to = Math.max(0, Math.min(b, len));
  if (to - from < 1.5) return null;
  const heightFt = Math.min(isDoor ? Math.min(k.heightFt, 7) : k.heightFt, room.ceilingFt - 0.3);
  const hinge = from < len - to ? 'from' : 'to';
  return { id: k.id, kind: isDoor ? 'door' : 'opening', wall, from, to, heightFt, hinge };
}

export type KeepOutFurniture =
  | { kind: 'cabinets'; id: string; wall: Wall; from: number; to: number; depthFt: number; heightFt: number; count: number }
  | { kind: 'seats'; id: string; seats: { xFt: number; yFt: number }[]; facing: number };

/** Plan angle in radians, 0 facing +x, pi/2 facing +y (toward the rear wall). */
export const facingAngle = (dx: number, dy: number) => Math.atan2(dy, dx);

/**
 * Furniture a Keep-out area stands for, from its label: shelves against a wall, or rows of seats.
 * The Keep-out box itself stays an overlay; this is the room content it names.
 */
export function keepOutFurniture(k: KeepOutArea, room: Pick<Room, 'widthFt' | 'depthFt'>, boards: Solid[] = []): KeepOutFurniture | null {
  if (SHELF_WORDS.test(k.label)) {
    const mid = { xFt: k.xFt + k.widthFt / 2, yFt: k.yFt + k.depthFt / 2 };
    const { wall } = nearestWallOf(mid, room);
    const alongX = wall === 'front' || wall === 'rear';
    const from = alongX ? k.xFt : k.yFt;
    const len = alongX ? k.widthFt : k.depthFt;
    const depthFt = alongX ? k.depthFt : k.widthFt;
    const count = Math.max(1, Math.round(len / 3.74));
    return { kind: 'cabinets', id: k.id, wall, from, to: from + len, depthFt: Math.min(depthFt, 2.5), heightFt: k.heightFt, count };
  }
  if (SEAT_WORDS.test(k.label)) {
    // Face the nearest board if there is one, else the front wall.
    const cx = k.xFt + k.widthFt / 2;
    const cy = k.yFt + k.depthFt / 2;
    let facing = -Math.PI / 2;
    let best = Infinity;
    for (const b of boards) {
      const bx = b.bounds.xFt + b.bounds.widthFt / 2;
      const by = b.bounds.yFt + b.bounds.depthFt / 2;
      const d = Math.hypot(bx - cx, by - cy);
      if (d < best) {
        best = d;
        facing = snapRight(facingAngle(bx - cx, by - cy));
      }
    }
    const rowsAlongX = Math.abs(Math.sin(facing)) > 0.5; // facing front or rear: rows run across x
    const spanAcross = rowsAlongX ? k.widthFt : k.depthFt;
    const spanDeep = rowsAlongX ? k.depthFt : k.widthFt;
    const perRow = Math.max(1, Math.floor((spanAcross - 0.5) / 2.6));
    const rows = Math.max(1, Math.floor((spanDeep - 0.5) / 3.2));
    const seats: { xFt: number; yFt: number }[] = [];
    for (let r = 0; r < rows; r++)
      for (let i = 0; i < perRow; i++) {
        const u = (i + 0.5) * (spanAcross / perRow);
        const v = (r + 0.5) * (spanDeep / rows);
        seats.push(rowsAlongX ? { xFt: k.xFt + u, yFt: k.yFt + v } : { xFt: k.xFt + v, yFt: k.yFt + u });
      }
    return { kind: 'seats', id: k.id, seats, facing };
  }
  return null;
}

/** An angle snapped to the nearest quarter turn. */
export function snapRight(a: number): number {
  return Math.round(a / (Math.PI / 2)) * (Math.PI / 2);
}

// ---------- ceiling lights ----------

/** 2 by 4 ft light panels on the 2 ft ceiling grid, long side along y. Centres in feet. */
export function lightPanels(widthFt: number, depthFt: number): { xFt: number; yFt: number }[] {
  const nx = Math.max(1, Math.round(widthFt / 8));
  const ny = Math.max(1, Math.round(depthFt / 9));
  const out: { xFt: number; yFt: number }[] = [];
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      // Snap so the panel edges land on grid lines: x from an even foot (2 wide), y from an even foot (4 long).
      const x0 = Math.round(((i + 0.5) * widthFt) / nx - 1);
      const y0 = Math.round(((j + 0.5) * depthFt) / ny - 2);
      const xs = clamp(x0 - (x0 % 2), 0, Math.max(0, widthFt - 2));
      const ys = clamp(y0 - (y0 % 2), 0, Math.max(0, depthFt - 4));
      out.push({ xFt: xs + 1, yFt: ys + 2 });
    }
  return out;
}

/** Where the few real lights go: at most four, each over a cluster of panels. */
export function lightPoints(widthFt: number, depthFt: number): { xFt: number; yFt: number }[] {
  const nx = widthFt > 14 ? 2 : 1;
  const ny = depthFt > 14 ? 2 : 1;
  const out: { xFt: number; yFt: number }[] = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) out.push({ xFt: ((i + 0.5) * widthFt) / nx, yFt: ((j + 0.5) * depthFt) / ny });
  return out;
}

// ---------- furniture styles ----------

export type BoardStyle = 'whiteboard' | 'chalk' | 'screen' | 'chart';
export function boardStyle(label: string): BoardStyle {
  if (/\b(black|green|chalk)\s*board|\bchalk/i.test(label)) return 'chalk';
  if (/\b(screen|tv|television|display|monitor|projection|projector)\b/i.test(label)) return 'screen';
  if (/\b(chart|charts|poster|posters|drawing|drawings|map|plan|plans|diagram)\b/i.test(label)) return 'chart';
  return 'whiteboard';
}

export type TableStyle = 'bed' | 'bench' | 'desk' | 'counter' | 'table';
export function tableStyle(s: Solid): TableStyle {
  if (s.parts.some((p) => p.role === 'mattress')) return 'bed';
  if (/\b(counter|counters|worktop|kitchen)\b/i.test(s.label)) return 'counter';
  if (/\b(desk|desks|workstation)\b/i.test(s.label)) return 'desk';
  if (/\b(bench|benches|workbench|lab)\b/i.test(s.label)) return 'bench';
  return 'table';
}

export type CartStyle = 'console' | 'monitor';
export function cartStyle(label: string): CartStyle {
  return /\b(console|machine|scanner|ultrasound|unit)\b/i.test(label) ? 'console' : 'monitor';
}

export type BoxStyle = 'device' | 'rubber' | 'metal' | 'instrument';
export function boxStyle(label: string): BoxStyle {
  if (/\b(seal|seals|gasket|o-ring|rubber|hose|tyre|tire)\b/i.test(label)) return 'rubber';
  if (/\b(connector|connectors|valve|fitting|bolt|pipe|bracket|metal)\b/i.test(label)) return 'metal';
  if (/\b(meter|gauge|instrument|sensor|scale|tester)\b/i.test(label)) return 'instrument';
  return 'device';
}

/** A person whose head-and-shoulders centre is this low is sitting. The model's figure is about that tall either way. */
export const SEATED_BELOW_FT = 4.8;
export function isSeated(s: Solid): boolean {
  const top = s.bounds.zFt + s.bounds.heightFt;
  return top - 0.5 < SEATED_BELOW_FT;
}

/** The centre of a solid's plan footprint. */
export function planCenter(s: Solid): { xFt: number; yFt: number } {
  return { xFt: s.bounds.xFt + s.bounds.widthFt / 2, yFt: s.bounds.yFt + s.bounds.depthFt / 2 };
}

/** The angle a person or hand faces: toward the nearest working surface within reach, else the room centre. */
export function faceToward(s: Solid, solids: Solid[], shell: Pick<RoomShell, 'widthFt' | 'depthFt'>, kinds: Solid['kind'][], reachFt = 6): number {
  const c = planCenter(s);
  let best: { xFt: number; yFt: number } | null = null;
  let bestD = reachFt;
  for (const o of solids) {
    if (o.id === s.id || !kinds.includes(o.kind)) continue;
    const p = closestOnFootprint(o, c);
    const d = Math.hypot(p.xFt - c.xFt, p.yFt - c.yFt);
    if (d < bestD) {
      bestD = d;
      best = planCenter(o);
    }
  }
  const to = best ?? { xFt: shell.widthFt / 2, yFt: shell.depthFt / 2 };
  const dx = to.xFt - c.xFt;
  const dy = to.yFt - c.yFt;
  return Math.hypot(dx, dy) < 1e-6 ? -Math.PI / 2 : facingAngle(dx, dy);
}

function closestOnFootprint(o: Solid, p: { xFt: number; yFt: number }) {
  const b = o.bounds;
  return { xFt: clamp(p.xFt, b.xFt, b.xFt + b.widthFt), yFt: clamp(p.yFt, b.yFt, b.yFt + b.depthFt) };
}

/** Which way a thin screen faces: toward the nearest person, table or hand, else the room centre. Returns +1 (+y) or -1, or 'x' variants for screens thin in x. */
export function screenFacing(s: Solid, solids: Solid[], shell: Pick<RoomShell, 'widthFt' | 'depthFt'>): { axis: 'x' | 'y'; sign: 1 | -1 } {
  const screen = s.parts.find((p) => p.role === 'screen' && p.shape === 'box');
  const thinX = screen && screen.shape === 'box' ? screen.size.xFt < screen.size.yFt : false;
  const a = faceToward(s, solids, shell, ['person', 'table', 'hand'], 12);
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  return thinX ? { axis: 'x', sign: dx >= 0 ? 1 : -1 } : { axis: 'y', sign: dy >= 0 ? 1 : -1 };
}

/** The end of a bed the pillow goes at: the end nearer a wall. */
export function bedHeadEnd(s: Solid, shell: Pick<RoomShell, 'widthFt' | 'depthFt'>): { axis: 'x' | 'y'; sign: 1 | -1 } {
  const b = s.bounds;
  if (b.depthFt >= b.widthFt) {
    const toFront = b.yFt;
    const toRear = shell.depthFt - (b.yFt + b.depthFt);
    return { axis: 'y', sign: toRear < toFront ? 1 : -1 };
  }
  const toLeft = b.xFt;
  const toRight = shell.widthFt - (b.xFt + b.widthFt);
  return { axis: 'x', sign: toRight < toLeft ? 1 : -1 };
}

/** How many hands a hand target shows: two when its label says "hands". */
export function handCount(label: string): 1 | 2 {
  return /\bhands\b/i.test(label) ? 2 : 1;
}

// ---------- a clock on a free stretch of wall ----------

/** A spot for a wall clock, clear of boards, doors and cameras, or null when no wall has room. */
export function clockSpot(
  shell: Pick<RoomShell, 'widthFt' | 'depthFt' | 'ceilingFt'>,
  boards: Solid[],
  openings: Opening[],
  cameras: Pick<CameraPose, 'position'>[],
): { wall: Wall; along: number; zFt: number } | null {
  const zFt = Math.min(7.6, shell.ceilingFt - 1.6);
  if (zFt < 6) return null;
  const order: Wall[] = ['left', 'right', 'rear', 'front'];
  for (const wall of order) {
    const len = wallLength(wall, shell);
    const gaps: [number, number][] = [];
    for (const o of openings) if (o.wall === wall) gaps.push([o.from, o.to]);
    for (const b of boards) {
      if (b.wall !== wall) continue;
      const lo = alongWall(wall, b.bounds);
      const hi = lo + (wall === 'front' || wall === 'rear' ? b.bounds.widthFt : b.bounds.depthFt);
      if (b.bounds.zFt + b.bounds.heightFt > zFt - 1) gaps.push([lo, hi]);
    }
    for (const c of cameras) {
      const { wall: w, distFt } = nearestWallOf(c.position, shell);
      if (w === wall && distFt < 1.5) {
        const a = alongWall(wall, c.position);
        gaps.push([a - 2, a + 2]);
      }
    }
    const free = segmentsAround(len, gaps, 1.5).filter(([a, b]) => b - a >= 1.5 && a >= 0);
    // Prefer the stretch nearest the wall's middle.
    const best = free
      .map(([a, b]) => ({ at: clamp(len / 2, a + 0.75, b - 0.75), a, b }))
      .sort((p, q) => Math.abs(p.at - len / 2) - Math.abs(q.at - len / 2))[0];
    if (best && best.at - 0.75 >= 1 && best.at + 0.75 <= len - 1) return { wall, along: best.at, zFt };
  }
  return null;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
