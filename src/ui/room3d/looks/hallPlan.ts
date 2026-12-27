// The plan of Convocation Hall for the Model look: pure numbers, no three.js, so it runs and is tested
// in node. Every shared size comes from CONVOCATION_HALL in venue.ts. The constants below are this
// drawing's own choices (seat sizes, aisle widths, row rises) where no drawing gives a number.
//
// Two frames are used. Plan points are Design feet ({ xFt, yFt }). Hall frame: `a` is the distance
// along the hall's axis from the centre toward the stage, `l` the distance across it (l > 0 is
// toward +x, the audience's left as it faces the stage).
import { CONVOCATION_HALL as HALL, hallPoint } from '../venue';

export type PlanPt = { xFt: number; yFt: number };
export type HallPt = { a: number; l: number };
export type Level = 'main' | 'first' | 'second';

export type Seat = {
  xFt: number;
  yFt: number;
  /** The floor the seat stands on. */
  zFt: number;
  /** Plan angle the sitter faces, degrees from +x toward +y. */
  facingDeg: number;
  level: Level;
  /** A chart section: A to F on the main floor, G to N on the first balcony, O to U on the second. */
  section: string;
  bay: number;
  row: number;
};

// ---------- this drawing's own sizes ----------

/** Centre to centre of two seats, at least. Charts give counts, not widths; 21 in is a common hall seat. */
export const SEAT_PITCH_FT = 1.7;
/** A seat's footprint: across and front to back (folded down, back included). */
export const SEAT_SIZE_FT = { width: 1.6, depth: 1.9 };
/** Main-floor rows in the centre blocks. */
export const CENTRE_ROW_PITCH_FT = 2.5;
/**
 * The front of the raised tiers (their parapet) is a U open toward the stage: straight lines
 * TIER_SIDE_FT either side of the axis on the stage half, closing to TIER_REAR_FT behind the centre.
 * The flat centre floor ends CROSS_AISLE_FT inside it. Measured off the main seating chart.
 */
export const TIER_SIDE_FT = 25;
export const TIER_REAR_FT = 17;
export const CROSS_AISLE_FT = 3;
/** Tier rows are circles about the hall's centre, the first one TIER_REAR_FT out. */
export const TIER_BASE_FT = TIER_REAR_FT;
export const TIER_ROWS = 10;
export const TIER_ROW_PITCH_FT = 2.75;
/** Floor of tier row k: the first a little above the cross aisle, then one rise per row. */
export const tierFloorFt = (k: number) => 0.9 + 0.42 * k;
export const PARAPET_FT = 3;
/** The tiers stop this far round from the stage axis, where the ramps run up to the doors. */
export const TIER_END_DEG = 42;
/** Radial stair aisles between the nine tier blocks, in degrees round from the stage axis. */
export const TIER_AISLES_DEG = [70, 100, 133, 165, 195, 227, 260, 290];
export const TIER_BLOCKS = ['D1', 'D2', 'D3', 'E1', 'E2', 'E3', 'F1', 'F2', 'F3'];
export const AISLE_HALF_FT = 1.75;
/** The straight centre aisle forks at the hall's centre, round block B. */
export const FORK_A_FT = 6;
export const FORK_DEG = 52;
/** Half the width of a pier face, on the drum. */
export const PIER_HALF_FT = 3;
/** A balcony entry beside each pier, then the seats. */
export const BALCONY_ENTRY_FT = 2.5;
/** How far an arch is deep, from the drum face back. */
export const ARCH_DEPTH_FT = 2.5;
/** The front steps: each tread, toward the audience. */
export const STEP_TREAD_FT = 4 / 3;
/** Under a balcony deck front: fascia depth. */
export const FASCIA_FT = 1;
/** The flat underside of the first balcony, seen from the main floor. */
export const FIRST_SOFFIT_FT = HALL.balconies[0].deckFrontFt - FASCIA_FT;
/** The coloured band round each arch, inside the ceiling's spring line. */
export const ARCH_BAND_FT = 2;
/** Outer wall of the balcony bays: just behind the first balcony's back row. */
export const BAY_REAR_FT = HALL.balconies[0].rearRadiusFt + 0.5;

const D2R = Math.PI / 180;
const H = HALL;
const S = H.stage;
export const BOWL_R = H.bowlRadiusFt;
export const FIRST = H.balconies[0];
export const SECOND = H.balconies[1];
/** The drum: pier faces and the first balcony's curved front are on this circle. */
export const DRUM_R = FIRST.frontRadiusFt;

// ---------- frames ----------

const AX = { x: Math.cos(H.stageDeg * D2R), y: Math.sin(H.stageDeg * D2R) };
const LAT = { x: -AX.y, y: AX.x };

export function toPlan(p: HallPt): PlanPt {
  return { xFt: H.center.xFt + p.a * AX.x + p.l * LAT.x, yFt: H.center.yFt + p.a * AX.y + p.l * LAT.y };
}
export function toHall(p: PlanPt): HallPt {
  const dx = p.xFt - H.center.xFt;
  const dy = p.yFt - H.center.yFt;
  return { a: dx * AX.x + dy * AX.y, l: dx * LAT.x + dy * LAT.y };
}
export function polar(rFt: number, deg: number): PlanPt {
  const p = hallPoint(rFt, deg);
  return { xFt: p.xFt, yFt: p.yFt };
}
export const radiusOf = (p: PlanPt) => Math.hypot(p.xFt - H.center.xFt, p.yFt - H.center.yFt);
export const angleOf = (p: PlanPt) => ((Math.atan2(p.yFt - H.center.yFt, p.xFt - H.center.xFt) / D2R) % 360 + 360) % 360;
/** Degrees round from the stage axis, 0 to 360 (180 is the rear of the hall). */
export const offsetOf = (deg: number) => (((deg - H.stageDeg) % 360) + 360) % 360;
/** Unsigned degrees from the stage axis, 0 to 180. */
export const fromAxisDeg = (deg: number) => {
  const o = offsetOf(deg);
  return o > 180 ? 360 - o : o;
};
/** The middle of bay i in plan degrees (0 is the organ bay). */
export const bayCenterDeg = (i: number) => H.stageDeg + i * H.bayDeg;
/** The pier between bay i and bay i + 1. */
export const pierDeg = (i: number) => H.stageDeg + (i + 0.5) * H.bayDeg;

// ---------- the stage ----------

export const STAGE = (() => {
  const halfChord = S.chordFt / 2;
  const tipA = Math.sqrt(BOWL_R * BOWL_R - halfChord * halfChord);
  const sag = tipA - S.lipFromCentreFt; // how far the lip bows toward the audience
  const lipR = (halfChord * halfChord + sag * sag) / (2 * sag);
  const lipCA = S.lipFromCentreFt + lipR; // the lip's circle is centred on the axis, behind the stage
  const rearA = S.lipFromCentreFt + S.depthFt;
  const rearHalf = S.rearBayFt / 2;
  return { halfChord, tipA, lipR, lipCA, rearA, rearHalf };
})();

/** The lip: where the 2.5 ft platform ends toward the audience, at lateral l. */
export function lipA(l: number): number {
  return STAGE.lipCA - Math.sqrt(Math.max(0, STAGE.lipR * STAGE.lipR - l * l));
}
/** A curve parallel to the lip, `offFt` toward the audience (negative: toward the rear wall). */
export function lipOffsetA(l: number, offFt: number): number {
  const r = STAGE.lipR + offFt;
  return STAGE.lipCA - Math.sqrt(Math.max(0, r * r - l * l));
}
/** The back of the stage at lateral l: the rear wall in the middle, then the splayed side walls out to the tips. */
export function stageBackA(l: number): number {
  const { rearHalf, halfChord, rearA, tipA } = STAGE;
  const x = Math.abs(l);
  if (x <= rearHalf) return rearA;
  return rearA + ((x - rearHalf) / (halfChord - rearHalf)) * (tipA - rearA);
}
/** The front of everything on the stage at lateral l: the lowest step in the middle, the lip outside it. */
export function stageFrontA(l: number): number {
  if (Math.abs(l) <= STAGE.rearHalf) return lipOffsetA(l, S.frontStepsFt.length * STEP_TREAD_FT);
  return lipA(l);
}
export function onStage(p: PlanPt): boolean {
  const { a, l } = toHall(p);
  if (Math.abs(l) > STAGE.halfChord) return false;
  return a >= stageFrontA(l) && a <= stageBackA(l);
}

/** A region of the hall frame between two curves a = front(l) and a = back(l), as a plan polygon. */
export function stripPolygon(front: (l: number) => number, back: (l: number) => number, lMin: number, lMax: number, n = 48): PlanPt[] {
  // Narrow the range to where the strip is open, so the outline has no folded edge.
  const open = (l: number) => back(l) - front(l) > 1e-6;
  const edge = (inside: number, outside: number) => {
    let i = inside;
    let o = outside;
    for (let k = 0; k < 40; k++) {
      const m = (i + o) / 2;
      if (open(m)) i = m;
      else o = m;
    }
    return i;
  };
  let lo = lMin;
  let hi = lMax;
  if (!open(0)) return [];
  if (!open(lo)) lo = edge(0, lo);
  if (!open(hi)) hi = edge(0, hi);
  const fronts: PlanPt[] = [];
  const backs: PlanPt[] = [];
  for (let i = 0; i <= n; i++) {
    const l = lo + ((hi - lo) * i) / n;
    fronts.push(toPlan({ a: front(l), l }));
    backs.push(toPlan({ a: back(l), l }));
  }
  return [...fronts, ...backs.reverse()];
}

export type StageBlock = { id: string; zFt: number; outline: PlanPt[] };

/** Everything on the stage as stacked blocks, lowest first: the three steps, the platform and the six tiers behind it. */
export function stageBlocks(): StageBlock[] {
  const out: StageBlock[] = [];
  const { rearHalf, halfChord, lipCA, rearA } = STAGE;
  const steps = S.frontStepsFt;
  steps.forEach((z, j) => {
    const off = (steps.length - j) * STEP_TREAD_FT;
    out.push({ id: `step-${j}`, zFt: z, outline: stripPolygon((l) => lipOffsetA(l, off), (l) => lipOffsetA(l, off - STEP_TREAD_FT), -rearHalf, rearHalf) });
  });
  out.push({ id: 'platform', zFt: S.platformFt, outline: stripPolygon(lipA, stageBackA, -halfChord, halfChord, 64) });
  S.tiersFt.forEach((z, k) => {
    // Tier k's front edge is a circle about the lip's centre, so the tiers run parallel to the lip.
    const frontOnAxis = rearA - (S.tiersFt.length - k) * S.tierDepthFt;
    const r = lipCA - frontOnAxis;
    const front = (l: number) => lipCA - Math.sqrt(Math.max(0, r * r - l * l));
    const nextR = r - S.tierDepthFt;
    const back = k === S.tiersFt.length - 1 ? stageBackA : (l: number) => Math.min(stageBackA(l), lipCA - Math.sqrt(Math.max(0, nextR * nextR - l * l)));
    out.push({ id: `tier-${k}`, zFt: z, outline: stripPolygon(front, back, -halfChord, halfChord) });
  });
  return out;
}

/** Is a plan point inside a polygon? */
export function inPolygon(p: PlanPt, poly: PlanPt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.yFt > p.yFt !== b.yFt > p.yFt && p.xFt < ((b.xFt - a.xFt) * (p.yFt - a.yFt)) / (b.yFt - a.yFt) + a.xFt) inside = !inside;
  }
  return inside;
}
/** The height of the stage's top surface at a plan point, 0 off the stage. */
export function stageTopAt(p: PlanPt): number {
  let z = 0;
  for (const b of stageBlocks()) if (b.zFt > z && inPolygon(p, b.outline)) z = b.zFt;
  return z;
}

/** The fixed organ console on the axis: its four plan corners (front left, front right, back right, back left). */
export function consoleCorners(): PlanPt[] {
  const c = S.console;
  const a0 = S.lipFromCentreFt + c.frontFromLipFt;
  const a1 = a0 + c.depthFt;
  const w = c.widthFt / 2;
  return [toPlan({ a: a0, l: w }), toPlan({ a: a0, l: -w }), toPlan({ a: a1, l: -w }), toPlan({ a: a1, l: w })];
}

// ---------- main floor: regions and aisles ----------

/** The tier front's distance from the centre in a direction: TIER_SIDE_FT square to the axis on the stage half, TIER_REAR_FT straight back. */
export function tierFrontR(h: HallPt): number {
  if (h.a >= 0) return Infinity; // on the stage half the front is the straight line |l| = TIER_SIDE_FT
  const r = Math.hypot(h.a, h.l) || 1;
  const s2 = (h.l / r) ** 2;
  return TIER_REAR_FT + (TIER_SIDE_FT - TIER_REAR_FT) * s2;
}
/** How far a point is outside the tier front (negative: inside the U). */
export function pastTierFront(h: HallPt, inset = 0): number {
  if (h.a >= 0) return Math.abs(h.l) - (TIER_SIDE_FT - inset);
  return Math.hypot(h.a, h.l) - (tierFrontR(h) - inset);
}
/** The flat centre floor (blocks A, B and C). */
export function inCentreFloor(p: PlanPt): boolean {
  const h = toHall(p);
  if (h.a >= stageFrontA(h.l) - 2.5) return false;
  return pastTierFront(h, CROSS_AISLE_FT) <= 0;
}
/** The raised perimeter tiers (blocks D, E and F). */
export function inTiers(p: PlanPt): boolean {
  const h = toHall(p);
  if (Math.hypot(h.a, h.l) > BOWL_R) return false;
  if (fromAxisDeg(angleOf(p)) < TIER_END_DEG) return false;
  return pastTierFront(h) >= 0;
}
/** The tier row a hall radius falls on, or -1 inside the first row, TIER_ROWS for the passage behind. */
export function tierRowAt(rFt: number): number {
  if (rFt < TIER_BASE_FT) return -1;
  return Math.min(TIER_ROWS, Math.floor((rFt - TIER_BASE_FT) / TIER_ROW_PITCH_FT));
}

/** Distance from a point to a segment, in the hall frame. */
function segDist(p: HallPt, a: HallPt, b: HallPt): number {
  const dx = b.a - a.a;
  const dy = b.l - a.l;
  const t = Math.max(0, Math.min(1, ((p.a - a.a) * dx + (p.l - a.l) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p.a - (a.a + t * dx), p.l - (a.l + t * dy));
}

/** The two fork aisles run from the fork point toward the rear, FORK_DEG either side of the axis. */
export function forkEnds(): [HallPt, HallPt] {
  const len = TIER_REAR_FT / Math.cos(FORK_DEG * D2R) + 2;
  const s = Math.sin(FORK_DEG * D2R) * len;
  const c = Math.cos(FORK_DEG * D2R) * len;
  return [
    { a: FORK_A_FT - c, l: -s },
    { a: FORK_A_FT - c, l: s },
  ];
}

/** Which drawn aisle a plan point is in on the main floor, or null. */
export function mainAisleAt(p: PlanPt): string | null {
  const h = toHall(p);
  const r = Math.hypot(h.a, h.l);
  // The cross aisle: between the centre floor and the tier parapet.
  const inCentre = pastTierFront(h, CROSS_AISLE_FT) <= 0;
  const inTierU = pastTierFront(h) >= 0;
  if (!inCentre && !inTierU && r < BOWL_R) return 'cross';
  if (inCentre) {
    if (h.a >= FORK_A_FT && Math.abs(h.l) < AISLE_HALF_FT) return 'centre';
    const fork = { a: FORK_A_FT, l: 0 };
    const [e1, e2] = forkEnds();
    if (h.a <= FORK_A_FT + AISLE_HALF_FT && (segDist(h, fork, e1) < AISLE_HALF_FT || segDist(h, fork, e2) < AISLE_HALF_FT)) return 'fork';
  }
  if (inTierU) {
    for (const o of TIER_AISLES_DEG) {
      const d = (H.stageDeg + o) * D2R;
      // Distance across the radial line, on the near side of the centre.
      const dx = p.xFt - H.center.xFt;
      const dy = p.yFt - H.center.yFt;
      const along = dx * Math.cos(d) + dy * Math.sin(d);
      const across = Math.abs(-dx * Math.sin(d) + dy * Math.cos(d));
      if (along > 0 && across < AISLE_HALF_FT) return `stair-${o}`;
    }
    if (r >= TIER_BASE_FT + TIER_ROWS * TIER_ROW_PITCH_FT) return 'passage';
  }
  return null;
}

/** Which centre block a point is in: B between the fork aisles, A and C either side. */
export function centreBlockOf(p: PlanPt): 'A' | 'B' | 'C' {
  const h = toHall(p);
  if (h.a < FORK_A_FT && Math.abs(h.l) < (FORK_A_FT - h.a) * Math.tan(FORK_DEG * D2R)) return 'B';
  // A is on the audience's right as it faces the stage (toward -x); see the seating chart.
  return h.l < 0 ? 'A' : 'C';
}
export function tierBlockOf(p: PlanPt): string {
  const o = offsetOf(angleOf(p));
  // Offsets grow from the stage toward -x first (D), round the rear (E), and back up the +x side (F).
  const off = 360 - o;
  const i = TIER_AISLES_DEG.findIndex((a) => off < a);
  return TIER_BLOCKS[i === -1 ? TIER_BLOCKS.length - 1 : i];
}

// ---------- balconies ----------

export type Balcony = (typeof H.balconies)[number];

/** Sections round each balcony, in bay order 1 to 7 (bay 1 is next to the organ on the +x side). */
export const BALCONY_SECTIONS: Record<'first' | 'second', string[]> = {
  first: ['N', 'M', 'L', 'K', 'I', 'H', 'G'],
  second: ['U', 'T', 'S', 'R', 'Q', 'P', 'O'],
};

/** The row band k of a balcony: from the front walk to the rear, in equal steps. */
export function balconyRow(b: Balcony, k: number): { from: number; to: number; zFt: number } {
  const start = b.frontRadiusFt + 0.8;
  const pitch = (b.rearRadiusFt - start) / b.rows;
  const z = b.deckFrontFt + ((b.deckRearFt - b.deckFrontFt) * k) / Math.max(1, b.rows - 1);
  return { from: start + k * pitch, to: start + (k + 1) * pitch, zFt: z };
}
/** For a faceted balcony, the distance from the centre measured square to bay i's facet. */
export function facetDist(p: PlanPt, bay: number): number {
  const d = bayCenterDeg(bay) * D2R;
  return (p.xFt - H.center.xFt) * Math.cos(d) + (p.yFt - H.center.yFt) * Math.sin(d);
}
/** Distance across from a plan point to the nearer pier line of bay i (the radial lines at its edges). */
export function pierClearance(p: PlanPt, bay: number): number {
  const dx = p.xFt - H.center.xFt;
  const dy = p.yFt - H.center.yFt;
  let best = Infinity;
  for (const e of [-0.5, 0.5]) {
    const d = (bayCenterDeg(bay) + e * H.bayDeg) * D2R;
    best = Math.min(best, Math.abs(-dx * Math.sin(d) + dy * Math.cos(d)));
  }
  return best;
}
/** Is a plan point inside bay i's wedge (between its two pier lines)? */
export function inBay(p: PlanPt, bay: number): boolean {
  const o = offsetOf(angleOf(p) - bay * H.bayDeg);
  return o <= H.bayDeg / 2 || o >= 360 - H.bayDeg / 2;
}
/** The depth of a balcony at a plan point: the radius for a curved one, the facet distance for a faceted one. */
export function balconyDepthAt(b: Balcony, p: PlanPt, bay: number): number {
  return b.front === 'curved' ? radiusOf(p) : facetDist(p, bay);
}

// ---------- seats ----------

type Interval = { pts: (t: number) => { p: PlanPt; facingDeg: number }; t0: number; t1: number; section: string; zFt: number; row: number; bay: number; level: Level };

/** Valid stretches of a row: walk a parameter in small steps and keep the runs where `ok` holds. */
function runs(t0: number, t1: number, step: number, ok: (t: number) => boolean): [number, number][] {
  const out: [number, number][] = [];
  let start: number | null = null;
  let last = t0;
  for (let t = t0; t <= t1 + 1e-9; t += step) {
    if (ok(t)) {
      if (start === null) start = t;
      last = t;
    } else if (start !== null) {
      out.push([start, last]);
      start = null;
    }
  }
  if (start !== null) out.push([start, last]);
  return out;
}

/** The corners of a seat's footprint around a centre, facing a plan angle. */
function footprint(p: PlanPt, facingDeg: number): PlanPt[] {
  const f = facingDeg * D2R;
  const fx = Math.cos(f);
  const fy = Math.sin(f);
  const w = SEAT_SIZE_FT.width / 2;
  const d = SEAT_SIZE_FT.depth / 2;
  const out: PlanPt[] = [p];
  for (const s of [-1, 1]) for (const t of [-1, 1]) out.push({ xFt: p.xFt + s * d * fx - t * w * fy, yFt: p.yFt + s * d * fy + t * w * fx });
  return out;
}

/**
 * Put exactly `target` seats on a set of row stretches. Seats sit at least SEAT_PITCH_FT apart and
 * are spread evenly along each stretch. The pitch grows until the rows hold no more than the target,
 * then the last few rows give up a seat each.
 */
function fill(intervals: Interval[], target: number): Seat[] {
  const len = intervals.map((iv) => iv.t1 - iv.t0);
  const cap = (pitch: number) => len.map((L) => Math.floor(L / pitch + 1e-9) + 1);
  const total = (pitch: number) => cap(pitch).reduce((s, n) => s + n, 0);
  if (total(SEAT_PITCH_FT) < target) throw new Error(`hall plan: room for ${total(SEAT_PITCH_FT)} seats, ${target} wanted (${intervals.map((iv, i) => `${iv.section}${iv.row}:${cap(SEAT_PITCH_FT)[i]}`).join(' ')})`);
  let lo = SEAT_PITCH_FT;
  let hi = SEAT_PITCH_FT * 4;
  for (let k = 0; k < 60; k++) {
    const m = (lo + hi) / 2;
    if (total(m) >= target) lo = m;
    else hi = m;
  }
  const counts = cap(lo);
  let extra = counts.reduce((s, n) => s + n, 0) - target;
  // Take the extra seats from the back rows first: the front rows stay full.
  const order = intervals.map((_, i) => i).sort((x, y) => intervals[y].row - intervals[x].row || len[y] - len[x]);
  for (const i of order) {
    if (extra <= 0) break;
    if (counts[i] > 0) {
      counts[i]--;
      extra--;
    }
  }
  const seats: Seat[] = [];
  intervals.forEach((iv, i) => {
    const n = counts[i];
    for (let k = 0; k < n; k++) {
      const t = n === 1 ? (iv.t0 + iv.t1) / 2 : iv.t0 + ((iv.t1 - iv.t0) * k) / (n - 1);
      const { p, facingDeg } = iv.pts(t);
      seats.push({ xFt: p.xFt, yFt: p.yFt, zFt: iv.zFt, facingDeg, level: iv.level, section: iv.section, bay: iv.bay, row: iv.row });
    }
  });
  return seats;
}

/**
 * The main chart's own split of the 241 centre-floor seats: A 89 and C 91 either side of the centre
 * aisle, B 61 between the fork aisles. hallSeats() checks they add up to the venue's count.
 */
export const CENTRE_BLOCK_SEATS = { A: 89, B: 61, C: 91 } as const;

/** The centre blocks' rows are arcs parallel to the stage lip (about the lip's own centre), so every seat faces the stage. */
export const FOCUS_A_FT = STAGE.lipCA;

function centreSeats(): Seat[] {
  const F = { a: FOCUS_A_FT, l: 0 };
  const firstR = F.a - (stageFrontA(0) - 2.5 - SEAT_SIZE_FT.depth / 2);
  const intervals: Interval[] = [];
  const at = (rho: number, psi: number) => {
    // psi: degrees from straight back (toward the rear) round the focus; seats face the focus.
    const h = { a: F.a - rho * Math.cos(psi * D2R), l: rho * Math.sin(psi * D2R) };
    const p = toPlan(h);
    const f = toPlan(F);
    return { p, facingDeg: (Math.atan2(f.yFt - p.yFt, f.xFt - p.xFt) / D2R + 360) % 360 };
  };
  for (let row = 0; row < 40; row++) {
    const rho = firstR + row * CENTRE_ROW_PITCH_FT;
    if (F.a - rho < -TIER_REAR_FT - 2) break;
    const ok = (psi: number) => {
      const { p, facingDeg } = at(rho, psi);
      const block = centreBlockOf(p);
      return footprint(p, facingDeg).every((q) => inCentreFloor(q) && !mainAisleAt(q) && centreBlockOf(q) === block);
    };
    // Arc length steps of about 0.05 ft.
    const step = (0.05 / rho) / D2R;
    for (const [t0, t1] of runs(-70, 70, step, ok)) {
      const mid = at(rho, (t0 + t1) / 2).p;
      intervals.push({
        pts: (t) => at(rho, t / (rho * D2R)),
        t0: t0 * rho * D2R,
        t1: t1 * rho * D2R,
        section: centreBlockOf(mid),
        zFt: 0,
        row,
        bay: 4,
        level: 'main',
      });
    }
  }
  return (['A', 'B', 'C'] as const).flatMap((b) => fill(intervals.filter((iv) => iv.section === b), CENTRE_BLOCK_SEATS[b]));
}

function tierSeats(): Seat[] {
  const intervals: Interval[] = [];
  for (let row = 0; row < TIER_ROWS; row++) {
    const r = TIER_BASE_FT + row * TIER_ROW_PITCH_FT + 0.45 + SEAT_SIZE_FT.depth / 2;
    const at = (deg: number) => ({ p: polar(r, deg), facingDeg: (deg + 180) % 360 });
    const ok = (deg: number) => {
      const { p, facingDeg } = at(deg);
      return footprint(p, facingDeg).every((q) => inTiers(q) && !mainAisleAt(q) && tierRowAt(radiusOf(q)) === row) && fromAxisDeg(deg) >= TIER_END_DEG + (SEAT_SIZE_FT.width / 2 + 0.6) / (r * D2R);
    };
    const step = (0.05 / r) / D2R;
    const from = H.stageDeg + TIER_END_DEG;
    for (const [t0, t1] of runs(from, from + 360 - 2 * TIER_END_DEG, step, ok)) {
      const mid = polar(r, (t0 + t1) / 2);
      intervals.push({ pts: (t) => at(t / (r * D2R)), t0: t0 * r * D2R, t1: t1 * r * D2R, section: tierBlockOf(mid), zFt: tierFloorFt(row), row, bay: 0, level: 'main' });
    }
  }
  const seats = fill(intervals, H.seats.main.tiers);
  for (const s of seats) s.bay = bayIndexOf(s);
  return seats;
}

function bayIndexOf(p: PlanPt): number {
  for (let i = 0; i < H.bays; i++) if (inBay(p, i)) return i;
  return 0;
}

/** The second balcony's two end blocks next to the organ are shallower: three rows on the chart. */
export const SHORT_SECTIONS: Record<string, number> = { O: 3, U: 3 };

/** The plan point and facing of a seat in balcony b, bay i, row band k, at position t (ft across). */
function balconySeatAt(b: Balcony, bay: number, depth: number, t: number): { p: PlanPt; facingDeg: number } {
  const c = bayCenterDeg(bay);
  if (b.front === 'curved') {
    const deg = c + t / (depth * D2R);
    return { p: polar(depth, deg), facingDeg: (deg + 180) % 360 };
  }
  // Faceted: a straight row square to the bay's middle line.
  const n = c * D2R;
  const p = { xFt: H.center.xFt + depth * Math.cos(n) - t * Math.sin(n), yFt: H.center.yFt + depth * Math.sin(n) + t * Math.cos(n) };
  return { p, facingDeg: (c + 180) % 360 };
}

export const SEAT_FROM_ROW_FRONT_FT = 0.45 + SEAT_SIZE_FT.depth / 2;

function balconySeats(b: Balcony): Seat[] {
  const level = b.id as 'first' | 'second';
  const sections = BALCONY_SECTIONS[level];
  const counts = H.seats[level] as Record<string, number>;
  const seats: Seat[] = [];
  sections.forEach((section, i) => {
    const bay = i + 1;
    const rowIntervals = (row: number): Interval[] => {
      const band = balconyRow(b, row);
      // A shallow row (the second balcony) pulls its seats forward so a back never meets the row behind.
      const depth = band.from + Math.min(SEAT_FROM_ROW_FRONT_FT, band.to - band.from - SEAT_SIZE_FT.depth / 2 - 0.05);
      const clear = PIER_HALF_FT + BALCONY_ENTRY_FT;
      const ok = (t: number) => {
        const { p, facingDeg } = balconySeatAt(b, bay, depth, t);
        return footprint(p, facingDeg).every((q) => inBay(q, bay) && pierClearance(q, bay) >= clear);
      };
      const half = depth * Math.tan((H.bayDeg / 2) * D2R) + 2;
      return runs(-half, half, 0.05, ok).map(([t0, t1]) => ({ pts: (t: number) => balconySeatAt(b, bay, depth, t), t0, t1, section, zFt: band.zFt, row, bay, level }));
    };
    const all = Array.from({ length: b.rows }, (_, row) => rowIntervals(row)).flat();
    const n = SHORT_SECTIONS[section] ?? b.rows;
    seats.push(...fill(all.filter((iv) => iv.row < n), counts[section]));
  });
  return seats;
}

let cachedSeats: Seat[] | null = null;
/** Every seat in the hall, 1,725 of them, matching the university's charts section by section. */
export function hallSeats(): Seat[] {
  const blocks = CENTRE_BLOCK_SEATS.A + CENTRE_BLOCK_SEATS.B + CENTRE_BLOCK_SEATS.C;
  if (blocks !== H.seats.main.centre) throw new Error(`hall plan: centre blocks hold ${blocks}, the venue says ${H.seats.main.centre}`);
  if (!cachedSeats) cachedSeats = [...centreSeats(), ...tierSeats(), ...balconySeats(FIRST), ...balconySeats(SECOND)];
  return cachedSeats;
}

// ---------- drum, arches, ceiling ----------

/** Each bay's arch on the drum: it springs from the piers and its crown meets the ceiling's spring line. */
export const ARCH = (() => {
  const halfSpan = (DRUM_R * (H.bayDeg / 2) * D2R) - PIER_HALF_FT; // along the drum, in feet
  const crownFt = H.ceiling.springFt - ARCH_BAND_FT; // the band's top meets the ceiling's spring at the crown
  return { halfSpan, crownFt, springFt: crownFt - halfSpan };
})();
/** Height of a bay's arch at `s` feet along the drum from the bay's middle (the spring height past the ends). */
export function archTopFt(s: number): number {
  const x = Math.min(Math.abs(s), ARCH.halfSpan);
  return ARCH.springFt + Math.sqrt(ARCH.halfSpan * ARCH.halfSpan - x * x);
}

/** Where the curved ceiling ends at the laylight's flat ring, and the ring's width. */
export const LAYLIGHT_RING_FT = 3.5;
export const RING_Z_FT = H.ceiling.crownFt - 6;
/** The ceiling's section, from the drum at the spring line up to the laylight ring: a quarter ellipse. */
export function domeAt(t: number): { r: number; z: number } {
  const rIn = H.ceiling.laylightRadiusFt + LAYLIGHT_RING_FT;
  return { r: rIn + (DRUM_R - rIn) * Math.cos(t * Math.PI / 2), z: H.ceiling.springFt + (RING_Z_FT - H.ceiling.springFt) * Math.sin(t * Math.PI / 2) };
}
/** Height of the ceiling at a hall radius between the laylight ring and the drum. */
export function domeZAt(r: number): number {
  const rIn = H.ceiling.laylightRadiusFt + LAYLIGHT_RING_FT;
  const c = Math.max(0, Math.min(1, (r - rIn) / (DRUM_R - rIn)));
  return H.ceiling.springFt + (RING_Z_FT - H.ceiling.springFt) * Math.sqrt(1 - c * c);
}
/** The coloured-glass laylight: a shallow cap from the ring up to the crown. */
export function laylightZAt(r: number): number {
  const R = H.ceiling.laylightRadiusFt;
  const rise = H.ceiling.crownFt - (RING_Z_FT + 1.5);
  const c = Math.min(1, r / R);
  return RING_Z_FT + 1.5 + rise * Math.sqrt(1 - c * c);
}
/** The eight pendant lamps hang on long rods in front of the ribs, about level with the arch crowns. */
export function chandelierPoints(): { xFt: number; yFt: number; zFt: number }[] {
  const r = H.ceiling.laylightRadiusFt + LAYLIGHT_RING_FT + 8;
  return Array.from({ length: H.bays }, (_, i) => ({ ...polar(r, pierDeg(i)), zFt: H.ceiling.springFt - 2 }));
}

// ---------- screens and doors ----------

/** Degrees round from the stage axis to the middle of each side screen. */
export const SIDE_SCREEN_DEG = 49;

export type ScreenPlace = { id: string; center: { xFt: number; yFt: number; zFt: number }; facingDeg: number; widthFt: number; heightFt: number };

export function screenPlaces(): ScreenPlace[] {
  const m = H.screens.main;
  const side = H.screens.side;
  const main: ScreenPlace = { id: 'main', center: { ...toPlan({ a: m.fromCentreFt, l: 0 }), zFt: m.bottomFt + m.heightFt / 2 }, facingDeg: (H.stageDeg + 180) % 360, widthFt: m.widthFt, heightFt: m.heightFt };
  // Side screens hang on the bowl wall in the bays either side of the organ, just under the first
  // balcony front, as in photographs of the hall. Clear of the stage doors below them.
  const z = FIRST_SOFFIT_FT - 0.15 - side.heightFt / 2;
  const sides = [1, -1].map((s) => {
    const deg = H.stageDeg + s * SIDE_SCREEN_DEG;
    const p = polar(BOWL_R - 0.4, deg);
    return { id: s > 0 ? 'side-right' : 'side-left', center: { ...p, zFt: z }, facingDeg: (deg + 180) % 360, widthFt: side.widthFt, heightFt: side.heightFt };
  });
  return [main, ...sides];
}

export type DoorPlace = { id: string; center: PlanPt; facingDeg: number; sillFt: number; widthFt: number; heightFt: number; kind: 'wall' | 'vomitory' };

/** Doors: two at the ends of the tiers beside the stage, two vomitories in the parapet behind the centre floor. */
export function doorPlaces(): DoorPlace[] {
  const out: DoorPlace[] = [];
  for (const s of [1, -1]) {
    const deg = H.stageDeg + s * (TIER_END_DEG - 2.5);
    out.push({ id: `stage-door-${s > 0 ? 'right' : 'left'}`, center: polar(BOWL_R, deg), facingDeg: (deg + 180) % 360, sillFt: 10 / 12, widthFt: 4, heightFt: 7.25, kind: 'wall' });
  }
  for (const o of [165, 195]) {
    const deg = H.stageDeg + o;
    out.push({ id: `vomitory-${o}`, center: polar(TIER_REAR_FT + (TIER_SIDE_FT - TIER_REAR_FT) * Math.sin(((o - 180) * Math.PI) / 180) ** 2, deg), facingDeg: (deg + 180) % 360, sillFt: 0, widthFt: AISLE_HALF_FT * 2, heightFt: 7, kind: 'vomitory' });
  }
  return out;
}
