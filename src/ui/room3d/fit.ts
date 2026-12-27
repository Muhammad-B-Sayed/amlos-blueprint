// An automatic first line-up of a scan to the room: floor height, yaw, one uniform scale and a
// shift, as plain numbers the person then nudges. Pure maths, no three.js.
//
// The scan comes in its own units with y up or z up. Its horizontal axes map to the Design's
// x and y without negating anything: z up means scan (x, y) is plan (x, y); y up means scan
// (x, z) is plan (x, y), the same swap the app uses between three.js space and the Design.
// applyFit then does, for each point with plan coordinates (a, b) and height h:
//   xFt = scale * (cos(yaw) * a - sin(yaw) * b) + offsetXFt
//   yFt = scale * (sin(yaw) * a + cos(yaw) * b) + offsetYFt
//   zFt = scale * (h - floorHeight)
// In three.js terms (y up, plan on x and z), that turn is a rotation of -yaw about +y.
//
// How it fits real scans, where furniture, an open kitchen or a patio seen through glass make the
// bounding box useless: walls are thin, dense slabs of points. Taking only points at wall height
// (above the furniture, below the ceiling), the yaw that makes the walls line up with the axes
// is the one whose histograms along both axes are the most peaked. The walls are the peaks. The
// room is the pair of peaks along each axis whose spacing matches the Design's width and depth
// at one scale, that are both strong, and that hold most of the scan's floor between them.
// When no pair fits, it falls back to the scan's robust bounding rectangle.

export type UpAxis = 'y' | 'z';
export type FitRoom = { widthFt: number; depthFt: number; ceilingFt: number };

export type ScanFit = {
  upAxis: UpAxis;
  /** Turn in plan, degrees, 0 to 180. A box room looks the same turned 180 degrees, so check front and rear by eye. */
  yawDeg: number;
  /** Design feet per scan unit. */
  scale: number;
  offsetXFt: number;
  offsetYFt: number;
  /** The floor along the up axis, in scan units. */
  floorHeight: number;
  /** Width over the scan's matching side (feet per scan unit). */
  scaleFromWidth: number;
  /** Depth over the scan's matching side. */
  scaleFromDepth: number;
  /** The smaller of the two over the larger: 1 when the scan's shape matches the room exactly. */
  scaleAgreement: number;
  /** Share of the room's plan, in a 10 by 10 grid, that holds floor or ceiling points: about 0.75 for an L-shaped scan. */
  fill: number;
  /** The scan's height above the floor at this scale, from a high percentile, for comparing with the ceiling. */
  scanHeightFt: number;
  /** 0 to 1. Below 0.6 the fit is poor and `note` says what to do. */
  quality: number;
  poor: boolean;
  note: string | null;
  /** Points read for the fit, after subsampling. */
  pointsUsed: number;
  /** Share of the scan's floor that lies inside the fitted room: low when the scan holds more than the room. */
  enclosed: number;
  /** 'walls' when two wall pairs set the size, 'extent' when the robust bounding rectangle did. */
  method: 'walls' | 'extent';
};

export type FitOptions = {
  /** Most points to read for the floor and the size. Default 60,000. */
  maxPoints?: number;
  /** Most points to read for the yaw search. Default 12,000. */
  maxYawPoints?: number;
};

const RAD = Math.PI / 180;
const POOR = 0.6;
/** Half height of the floor and ceiling bands used for fill, in feet. */
const BAND_FT = 0.5;

/** Value at fraction q (0..1) of a sorted array, interpolated. */
function quantile(sorted: Float64Array, q: number): number {
  const n = sorted.length;
  if (n === 0) return NaN;
  const i = Math.min(n - 1, Math.max(0, q * (n - 1)));
  const lo = Math.floor(i);
  const hi = Math.min(n - 1, lo + 1);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

/** Index of the first value >= v in a sorted array. */
function lowerBound(sorted: Float64Array, v: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (sorted[m] < v) lo = m + 1;
    else hi = m;
  }
  return lo;
}

/** Mean of the sorted values in [a, b). */
function meanBetween(sorted: Float64Array, a: number, b: number): number {
  const i = lowerBound(sorted, a);
  const j = lowerBound(sorted, b);
  if (j <= i) return (a + b) / 2;
  let s = 0;
  for (let k = i; k < j; k++) s += sorted[k];
  return s / (j - i);
}

/**
 * Finds a dense slab (a wall, a floor) in sorted 1D values inside [from, to): the densest bin,
 * then the lowest (or highest) bin at least half as dense, which favours the outermost surface.
 * Returns its centre, or null when no bin stands out from the spread.
 */
function slabIn(sorted: Float64Array, from: number, to: number, binW: number, outward: 'low' | 'high', minCount: number): number | null {
  const bins = Math.max(1, Math.ceil((to - from) / binW));
  const counts = new Array<number>(bins);
  for (let b = 0; b < bins; b++) counts[b] = lowerBound(sorted, from + (b + 1) * binW) - lowerBound(sorted, from + b * binW);
  let max = 0;
  for (const c of counts) max = Math.max(max, c);
  if (max < minCount) return null;
  let pick = -1;
  if (outward === 'low') {
    for (let b = 0; b < bins && pick < 0; b++) if (counts[b] * 2 >= max) pick = b;
  } else {
    for (let b = bins - 1; b >= 0 && pick < 0; b--) if (counts[b] * 2 >= max) pick = b;
  }
  const a = from + (pick - 1) * binW;
  return meanBetween(sorted, a, a + 3 * binW);
}

/**
 * Robust extent of sorted values: the 2nd and 98th percentiles, each snapped to a wall slab
 * near it when one stands out, so outliers and stray points past windows do not move it.
 */
function robustExtent(sorted: Float64Array): [number, number] {
  const lo0 = quantile(sorted, 0.02);
  const hi0 = quantile(sorted, 0.98);
  const span = hi0 - lo0;
  if (!(span > 0)) return [lo0, hi0];
  const binW = span / 150;
  // A wall stands out when its bin holds several times an even share.
  const minCount = Math.max(3, (4 * sorted.length) / 150);
  const lo = slabIn(sorted, lo0 - 0.05 * span, lo0 + 0.1 * span, binW, 'low', minCount) ?? lo0;
  const hi = slabIn(sorted, hi0 - 0.1 * span, hi0 + 0.05 * span, binW, 'high', minCount) ?? hi0;
  return hi > lo ? [lo, hi] : [lo0, hi0];
}

/** Every k-th point's plan coordinates and height, at most `max` of them. */
function sample(points: Float32Array | Float64Array, upAxis: UpAxis, max: number) {
  const n = Math.floor(points.length / 3);
  const stride = Math.max(1, Math.ceil(n / max));
  const count = Math.ceil(n / stride);
  const a = new Float64Array(count);
  const b = new Float64Array(count);
  const h = new Float64Array(count);
  let k = 0;
  for (let i = 0; i < n; i += stride) {
    const x = points[3 * i];
    const y = points[3 * i + 1];
    const z = points[3 * i + 2];
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    a[k] = x;
    b[k] = upAxis === 'z' ? y : z;
    h[k] = upAxis === 'z' ? z : y;
    k++;
  }
  return { a: a.subarray(0, k), b: b.subarray(0, k), h: h.subarray(0, k) };
}

/** Sorted copies of the plan coordinates turned by yaw, into the given buffers. */
function turned(a: Float64Array, b: Float64Array, yawDeg: number, u: Float64Array, v: Float64Array) {
  const c = Math.cos(yawDeg * RAD);
  const s = Math.sin(yawDeg * RAD);
  for (let i = 0; i < a.length; i++) {
    u[i] = c * a[i] - s * b[i];
    v[i] = s * a[i] + c * b[i];
  }
  u.sort();
  v.sort();
}

/** Area of the 2nd to 98th percentile rectangle at this yaw. */
function areaAt(a: Float64Array, b: Float64Array, yawDeg: number, u: Float64Array, v: Float64Array): number {
  turned(a, b, yawDeg, u, v);
  return (quantile(u, 0.98) - quantile(u, 0.02)) * (quantile(v, 0.98) - quantile(v, 0.02));
}

/** The yaw in [0, 90) with the smallest robust bounding rectangle: coarse, then two finer passes. */
function bestYaw(a: Float64Array, b: Float64Array): number {
  const u = new Float64Array(a.length);
  const v = new Float64Array(a.length);
  let best = 0;
  let bestArea = Infinity;
  const scan = (from: number, to: number, step: number) => {
    for (let y = from; y <= to + 1e-9; y += step) {
      const area = areaAt(a, b, y, u, v);
      if (area < bestArea) {
        bestArea = area;
        best = y;
      }
    }
  };
  scan(0, 88, 2);
  const c1 = best;
  scan(c1 - 2, c1 + 2, 0.25);
  const c2 = best;
  scan(c2 - 0.25, c2 + 0.25, 0.025);
  return ((best % 90) + 90) % 90;
}

const failed = (upAxis: UpAxis, pointsUsed: number, note: string): ScanFit => ({
  upAxis,
  yawDeg: 0,
  scale: 1,
  offsetXFt: 0,
  offsetYFt: 0,
  floorHeight: 0,
  scaleFromWidth: 1,
  scaleFromDepth: 1,
  scaleAgreement: 0,
  fill: 0,
  scanHeightFt: 0,
  quality: 0,
  poor: true,
  note,
  pointsUsed,
  enclosed: 0,
  method: 'extent',
});

/**
 * A first line-up of raw scan points to the room. Assumes the scan is level (its up axis is
 * the room's up). Reads at most maxPoints points, so 2 million points take well under a second.
 * The yaw has a 180 degree ambiguity in a box room: the person checks front and rear by eye.
 */
export function fitScan(points: Float32Array | Float64Array, upAxis: UpAxis, room: FitRoom, options: FitOptions = {}): ScanFit {
  const maxPoints = options.maxPoints ?? 60_000;
  const maxYawPoints = options.maxYawPoints ?? 12_000;
  const { a, b, h } = sample(points, upAxis, maxPoints);
  const n = a.length;
  if (n < 100) return failed(upAxis, n, 'Too few scan points to line up. Line it up by hand.');

  // Floor: the lowest dense horizontal slab, or the 1st percentile when none stands out.
  const hs = Float64Array.from(h).sort();
  const h1 = quantile(hs, 0.01);
  const h99 = quantile(hs, 0.99);
  const hSpan = h99 - h1;
  if (!(hSpan > 0)) return failed(upAxis, n, 'The scan is flat. Line it up by hand.');
  let floorHeight = slabIn(hs, h1 - 0.03 * hSpan, h1 + 0.35 * hSpan, hSpan / 100, 'low', Math.max(3, (3 * n) / 100)) ?? h1;

  // Wall points: between 30% and 75% of the way from the floor to the top of the scan, so
  // furniture and the ceiling mostly drop out.
  const wallIdx: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = (h[i] - floorHeight) / (h99 - floorHeight);
    if (t > 0.3 && t < 0.75) wallIdx.push(i);
  }
  const useWalls = wallIdx.length >= 200;

  // Yaw: the most peaked wall histograms, or else the smallest robust rectangle, on a smaller sample.
  const yawSrc = useWalls ? wallIdx : null;
  const yawN = yawSrc ? yawSrc.length : n;
  const step = Math.max(1, Math.ceil(yawN / maxYawPoints));
  const ya = new Float64Array(Math.ceil(yawN / step));
  const yb = new Float64Array(ya.length);
  for (let i = 0, k = 0; i < yawN; i += step, k++) {
    const j = yawSrc ? yawSrc[i] : i;
    ya[k] = a[j];
    yb[k] = b[j];
  }
  const yaw0 = useWalls ? peakedYaw(ya, yb) : bestYaw(ya, yb);

  // Size of the rectangle along the turned axes, on the full sample.
  const u = new Float64Array(n);
  const v = new Float64Array(n);
  turned(a, b, yaw0, u, v);
  const [eu0, eu1] = robustExtent(u);
  const [ev0, ev1] = robustExtent(v);
  if (!(eu1 - eu0 > 0 && ev1 - ev0 > 0)) return failed(upAxis, n, 'The scan has no floor plan to measure. Line it up by hand.');

  // The scan's floor in the turned frame, to judge how much of it a rectangle holds.
  const c0 = Math.cos(yaw0 * RAD);
  const s0 = Math.sin(yaw0 * RAD);
  // Low points, up to 15% of the height above the lowest floor, so a room floor a step above a patio still counts.
  const hSpanUp = h99 - floorHeight;
  const fu: number[] = [];
  const fv: number[] = [];
  for (let i = 0; i < n; i++)
    if (h[i] >= floorHeight - 0.05 * hSpanUp && h[i] <= floorHeight + 0.15 * hSpanUp) {
      fu.push(c0 * a[i] - s0 * b[i]);
      fv.push(s0 * a[i] + c0 * b[i]);
    }
  const holds = (u0: number, u1: number, v0: number, v1: number) => {
    let k = 0;
    for (let i = 0; i < fu.length; i++) if (fu[i] >= u0 && fu[i] <= u1 && fv[i] >= v0 && fv[i] <= v1) k++;
    return fu.length ? k / fu.length : 0;
  };

  const ratio = (r: { w: number; d: number }) => Math.min(r.w, r.d) / Math.max(r.w, r.d);
  let rect: { u0: number; u1: number; v0: number; v1: number; swap: boolean } | null = null;
  let method: ScanFit['method'] = 'extent';
  if (useWalls) {
    const wu = Float64Array.from(wallIdx, (i) => c0 * a[i] - s0 * b[i]).sort();
    const wv = Float64Array.from(wallIdx, (i) => s0 * a[i] + c0 * b[i]).sort();
    const span = Math.max(eu1 - eu0, ev1 - ev0);
    const pu = wallPeaks(wu, span);
    const pv = wallPeaks(wv, span);
    let best = 0;
    for (const swap of [false, true]) {
      const W = swap ? room.depthFt : room.widthFt;
      const D = swap ? room.widthFt : room.depthFt;
      for (let i = 0; i < pu.length; i++)
        for (let j = 0; j < pu.length; j++) {
          const su = pu[j].at - pu[i].at;
          if (!(su > 0)) continue;
          for (let k = 0; k < pv.length; k++)
            for (let l = 0; l < pv.length; l++) {
              const sv = pv[l].at - pv[k].at;
              if (!(sv > 0)) continue;
              const agree = ratio({ w: W / su, d: D / sv });
              // Width and depth must agree on one scale within 10%.
              if (agree < 0.9) continue;
              // Both walls of each pair must be real, so the weaker of each pair counts.
              const strength = Math.min(pu[i].str, pu[j].str) + Math.min(pv[k].str, pv[l].str);
              const score = strength * agree ** 8 * holds(pu[i].at, pu[j].at, pv[k].at, pv[l].at);
              if (score > best) {
                best = score;
                rect = { u0: pu[i].at, u1: pu[j].at, v0: pv[k].at, v1: pv[l].at, swap };
              }
            }
        }
    }
    if (rect) method = 'walls';
  }
  if (!rect) {
    // Pick the 90 degree turn whose two scale ratios agree best.
    const su = eu1 - eu0;
    const sv = ev1 - ev0;
    const plainR = { w: room.widthFt / su, d: room.depthFt / sv };
    const swappedR = { w: room.widthFt / sv, d: room.depthFt / su };
    rect = { u0: eu0, u1: eu1, v0: ev0, v1: ev1, swap: ratio(swappedR) > ratio(plainR) };
  }
  const { u0, u1, v0, v1, swap: useSwap } = rect;
  const su = u1 - u0;
  const sv = v1 - v0;
  const plain = { w: room.widthFt / su, d: room.depthFt / sv };
  const swapped = { w: room.widthFt / sv, d: room.depthFt / su };
  const r = useSwap ? swapped : plain;
  const yawDeg = useSwap ? yaw0 + 90 : yaw0;
  const scale = Math.sqrt(r.w * r.d);
  const enclosed = holds(u0, u1, v0, v1);

  // The floor again, from the points inside the room only: a patio or a sunken room next door
  // can be lower than this room's floor.
  const inside: number[] = [];
  for (let i = 0; i < n; i++) {
    // u and v above are sorted, so turn each point again here.
    const pu = c0 * a[i] - s0 * b[i];
    const pv = s0 * a[i] + c0 * b[i];
    if (pu >= u0 && pu <= u1 && pv >= v0 && pv <= v1) inside.push(h[i]);
  }
  if (method === 'walls' && inside.length >= 200) {
    const hin = Float64Array.from(inside).sort();
    const r1 = quantile(hin, 0.01);
    const rSpan = quantile(hin, 0.99) - r1;
    if (rSpan > 0) floorHeight = slabIn(hin, r1 - 0.03 * rSpan, r1 + 0.35 * rSpan, rSpan / 100, 'low', Math.max(3, (3 * hin.length) / 100)) ?? floorHeight;
  }

  // Centre of the rectangle, in the turned frame, goes to the room's centre.
  // Turning by a further 90 degrees maps (u, v) to (-v, u).
  const cu = (u0 + u1) / 2;
  const cv = (v0 + v1) / 2;
  const [cx, cy] = useSwap ? [-cv, cu] : [cu, cv];
  const offsetXFt = room.widthFt / 2 - scale * cx;
  const offsetYFt = room.depthFt / 2 - scale * cy;

  const fit: ScanFit = {
    upAxis,
    yawDeg,
    scale,
    offsetXFt,
    offsetYFt,
    floorHeight,
    scaleFromWidth: r.w,
    scaleFromDepth: r.d,
    scaleAgreement: ratio(r),
    fill: 0,
    scanHeightFt: scale * (h99 - floorHeight),
    quality: 0,
    poor: true,
    note: null,
    pointsUsed: n,
    enclosed,
    method,
  };

  // Fill: share of a 10 by 10 plan grid over the room that holds floor or ceiling. Only points
  // in a thin band at the floor and at the scan's top count, so walls inside an L-shaped scan
  // do not fill the missing part. A cell is filled at half the median filled cell.
  const G = 10;
  const floorCells = new Int32Array(G * G);
  const topCells = new Int32Array(G * G);
  const band = BAND_FT / scale;
  const c = Math.cos(yawDeg * RAD);
  const sn = Math.sin(yawDeg * RAD);
  let floorPts = 0;
  let topPts = 0;
  for (let i = 0; i < n; i++) {
    const onFloor = Math.abs(h[i] - floorHeight) <= band;
    const onTop = Math.abs(h[i] - h99) <= band;
    if (!onFloor && !onTop) continue;
    const x = scale * (c * a[i] - sn * b[i]) + offsetXFt;
    const y = scale * (sn * a[i] + c * b[i]) + offsetYFt;
    const gx = Math.floor((x / room.widthFt) * G);
    const gy = Math.floor((y / room.depthFt) * G);
    if (gx < 0 || gx >= G || gy < 0 || gy >= G) continue;
    if (onFloor) {
      floorCells[gy * G + gx]++;
      floorPts++;
    } else {
      topCells[gy * G + gx]++;
      topPts++;
    }
  }
  const floorFilled = filledCells(floorCells);
  // The top band is a ceiling only when it holds about as many points as the floor.
  const topFilled = topPts * 2 >= floorPts ? filledCells(topCells) : new Uint8Array(G * G);
  let filled = 0;
  for (let k = 0; k < G * G; k++) if (floorFilled[k] || topFilled[k]) filled++;
  fit.fill = filled / (G * G);

  const fillScore = clamp01((fit.fill - 0.6) / (0.95 - 0.6));
  const agreeScore = clamp01((fit.scaleAgreement - 0.7) / (0.95 - 0.7));
  // A scan that runs well past the room (an open plan, a patio through glass) leaves the fit unsure where the room is.
  const enclosedScore = clamp01((enclosed - 0.5) / (0.9 - 0.5));
  fit.quality = Math.min(fillScore, agreeScore, enclosedScore);
  fit.poor = fit.quality < POOR;
  if (fit.poor) {
    const worst = Math.min(fillScore, agreeScore, enclosedScore);
    fit.note =
      worst === fillScore
        ? 'The scan is not a simple box. Line it up by hand.'
        : worst === agreeScore
          ? "The scan's shape does not match the room's width and depth. Check the room size, or line it up by hand."
          : 'The scan holds more than this room, such as an open plan or rooms seen through doors. The fit is a guess: line it up by hand.';
  }
  return fit;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** How peaked the histograms of the turned wall points are: the sum of squared bin counts on both axes. */
function peakedness(a: Float64Array, b: Float64Array, yawDeg: number, lo: number, binW: number, bins: Float64Array): number {
  const c = Math.cos(yawDeg * RAD);
  const s = Math.sin(yawDeg * RAD);
  const nb = bins.length / 2;
  bins.fill(0);
  for (let i = 0; i < a.length; i++) {
    const ku = Math.floor((c * a[i] - s * b[i] - lo) / binW);
    const kv = Math.floor((s * a[i] + c * b[i] - lo) / binW);
    if (ku >= 0 && ku < nb) bins[ku]++;
    if (kv >= 0 && kv < nb) bins[nb + kv]++;
  }
  let sum = 0;
  for (let k = 0; k < bins.length; k++) sum += bins[k] * bins[k];
  return sum;
}

/** The yaw in [0, 90) that lines the walls up with the axes: coarse, then two finer passes. */
function peakedYaw(a: Float64Array, b: Float64Array): number {
  let r = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < a.length; i++) {
    cx += a[i] / a.length;
    cy += b[i] / a.length;
  }
  const da = Float64Array.from(a, (x) => x - cx);
  const db = Float64Array.from(b, (y) => y - cy);
  const ds = Float64Array.from(da, (x, i) => Math.hypot(x, db[i])).sort();
  r = quantile(ds, 0.98) * 1.05;
  if (!(r > 0)) return 0;
  const binW = (2 * r) / 400;
  const bins = new Float64Array(2 * 400);
  let best = 0;
  let bestScore = -1;
  const scan = (from: number, to: number, step: number) => {
    for (let y = from; y <= to + 1e-9; y += step) {
      const score = peakedness(da, db, y, -r, binW, bins);
      if (score > bestScore) {
        bestScore = score;
        best = y;
      }
    }
  };
  scan(0, 89, 1);
  const c1 = best;
  scan(c1 - 1, c1 + 1, 0.1);
  const c2 = best;
  scan(c2 - 0.1, c2 + 0.1, 0.02);
  return ((best % 90) + 90) % 90;
}

/**
 * Walls along one axis: local maxima of a lightly smoothed histogram of sorted wall points that
 * stand well above the typical bin. Each comes with its share of the points. The strongest ten.
 */
function wallPeaks(sorted: Float64Array, span: number): { at: number; str: number }[] {
  const n = sorted.length;
  if (n < 50 || !(span > 0)) return [];
  const lo = quantile(sorted, 0.005) - 0.02 * span;
  const hi = quantile(sorted, 0.995) + 0.02 * span;
  const w = span / 200;
  const bins = Math.max(3, Math.ceil((hi - lo) / w));
  const h = new Float64Array(bins);
  for (let i = 0; i < n; i++) {
    const k = Math.floor((sorted[i] - lo) / w);
    if (k >= 0 && k < bins) h[k]++;
  }
  const sm = Float64Array.from(h, (x, k) => 0.5 * (h[k - 1] ?? 0) + x + 0.5 * (h[k + 1] ?? 0));
  const nonZero = Array.from(sm).filter((x) => x > 0).sort((p, q) => p - q);
  const med = nonZero.length ? nonZero[nonZero.length >> 1] : 0;
  const out: { at: number; str: number }[] = [];
  for (let k = 0; k < bins; k++) {
    const left = k > 0 ? sm[k - 1] : 0;
    const right = k < bins - 1 ? sm[k + 1] : 0;
    if (sm[k] >= left && sm[k] > right && sm[k] > 2 * med) {
      const a = lo + (k - 1) * w;
      out.push({ at: meanBetween(sorted, a, a + 3 * w), str: sm[k] / n });
    }
  }
  return out.sort((p, q) => q.str - p.str).slice(0, 10);
}

/** 1 for each cell holding at least half the median of the cells with any points. */
function filledCells(cells: Int32Array): Uint8Array {
  const nonZero = Array.from(cells).filter((k) => k > 0).sort((p, q) => p - q);
  const med = nonZero.length ? nonZero[nonZero.length >> 1] : 0;
  return Uint8Array.from(cells, (k) => (med && k >= 0.5 * med ? 1 : 0));
}

/**
 * Raw scan points to Design feet with a fit (automatic or nudged by hand). One pass, no
 * allocation per point. Pass `out` (same length) to reuse a buffer; non-finite points stay non-finite.
 */
export function applyFit(points: Float32Array | Float64Array, fit: Pick<ScanFit, 'upAxis' | 'yawDeg' | 'scale' | 'offsetXFt' | 'offsetYFt' | 'floorHeight'>, out?: Float32Array): Float32Array {
  const res = out ?? new Float32Array(points.length);
  if (res.length < points.length) throw new Error('applyFit: out is shorter than points');
  const c = Math.cos(fit.yawDeg * RAD) * fit.scale;
  const s = Math.sin(fit.yawDeg * RAD) * fit.scale;
  const zUp = fit.upAxis === 'z';
  const n = Math.floor(points.length / 3);
  for (let i = 0; i < n; i++) {
    const x = points[3 * i];
    const y = points[3 * i + 1];
    const z = points[3 * i + 2];
    const pa = x;
    const pb = zUp ? y : z;
    const ph = zUp ? z : y;
    res[3 * i] = c * pa - s * pb + fit.offsetXFt;
    res[3 * i + 1] = s * pa + c * pb + fit.offsetYFt;
    res[3 * i + 2] = fit.scale * (ph - fit.floorHeight);
  }
  return res;
}
