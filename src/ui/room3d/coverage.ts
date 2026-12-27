// Coverage check: how much of the room's floor, ceiling and walls a scan actually covers.
// Pure maths on Design units (feet, origin at the front-left floor corner, x across,
// y toward the rear wall, z up). Points must already be lined up (see fit.ts applyFit).
// No three.js.

export type CoverageRoom = { widthFt: number; depthFt: number; ceilingFt: number };
export type SurfaceId = 'floor' | 'ceiling' | 'front' | 'rear' | 'left' | 'right';
export type CellStatus = 'covered' | 'thin' | 'empty';

export const SURFACE_LABELS: Record<SurfaceId, string> = {
  floor: 'Floor',
  ceiling: 'Ceiling',
  front: 'Front wall',
  rear: 'Rear wall',
  left: 'Left wall',
  right: 'Right wall',
};

/**
 * One surface cut into cells. Cell (col, row) is counts[row * cols + col].
 * The surface's own axes, in Design feet:
 *   floor, ceiling: u = x, v = y (row 0 at the front wall)
 *   front, rear:    u = x, v = z (row 0 at the floor)
 *   left, right:    u = y, v = z (row 0 at the floor, col 0 at the front wall)
 */
export type CoverageGrid = {
  surface: SurfaceId;
  label: string;
  cols: number;
  rows: number;
  cellUFt: number;
  cellVFt: number;
  counts: Int32Array;
  status: CellStatus[];
};

export type CoverageFinding = {
  surface: SurfaceId;
  /** "left third", "front right corner", or null when the whole surface is poor. */
  region: string | null;
  action: 'record again' | 'thin';
  /** "Rear wall, left third: record again" */
  words: string;
  /** 0..1, higher is worse. Findings come sorted by this. */
  severity: number;
  cells: { col: number; row: number }[];
};

export type CoverageResult = {
  grids: CoverageGrid[];
  /** Median count over cells with at least one point. 0 when no point reached any surface. */
  medianCount: number;
  /** Points read after the stride. */
  pointsRead: number;
  /** Points that counted toward at least one surface. */
  pointsUsed: number;
  coveredCells: number;
  thinCells: number;
  emptyCells: number;
  totalCells: number;
  /** Covered cells over all cells, 0..100, rounded. Thin cells do not count. */
  percent: number;
  verdict: 'pass' | 'needs-work';
  /** The worst findings first, at most maxFindings. */
  findings: CoverageFinding[];
  /** Findings left out by maxFindings. */
  moreFindings: number;
  /** One plain sentence for the panel. */
  summary: string;
};

export type CoverageOptions = {
  /** Target cell size. Each surface uses the nearest whole number of cells. Default 2 ft. */
  cellFt?: number;
  /** How far from a surface a point may be and still count. Default 0.75 ft. */
  toleranceFt?: number;
  /** Read every stride-th point. Default 1. */
  stride?: number;
  /** A cell is thin below this fraction of the median covered cell. Default 0.25. */
  thinFraction?: number;
  /** A cell is empty below this fraction of the median (and always at 0). Default 0.05. */
  emptyFraction?: number;
  /** Pass needs at least this percent covered, no part to record again and no surface thin all over. Default 85. */
  passPercent?: number;
  /** Default 6. */
  maxFindings?: number;
  /** Surfaces to check. Default all six. */
  surfaces?: SurfaceId[];
};

const ALL: SurfaceId[] = ['floor', 'ceiling', 'front', 'rear', 'left', 'right'];

function makeGrid(surface: SurfaceId, uFt: number, vFt: number, cellFt: number): CoverageGrid {
  const cols = Math.max(1, Math.round(uFt / cellFt));
  const rows = Math.max(1, Math.round(vFt / cellFt));
  return { surface, label: SURFACE_LABELS[surface], cols, rows, cellUFt: uFt / cols, cellVFt: vFt / rows, counts: new Int32Array(cols * rows), status: [] };
}

/**
 * Counts scan points near each cell of the room's surfaces and grades the cells.
 * `points` holds x, y, z triples in Design feet. One pass, no allocation per point,
 * so 2 million points is fine. Points farther than the tolerance from every surface,
 * or outside the room by more than the tolerance, are ignored (furniture, strays past windows).
 * Each point counts toward the one surface it is nearest to.
 */
export function coverage(points: Float32Array | Float64Array, room: CoverageRoom, options: CoverageOptions = {}): CoverageResult {
  const cellFt = options.cellFt ?? 2;
  const tol = options.toleranceFt ?? 0.75;
  const stride = Math.max(1, Math.floor(options.stride ?? 1));
  const thinFraction = options.thinFraction ?? 0.25;
  const emptyFraction = options.emptyFraction ?? 0.05;
  const passPercent = options.passPercent ?? 85;
  const maxFindings = options.maxFindings ?? 6;
  const wanted = new Set(options.surfaces ?? ALL);
  const W = room.widthFt;
  const D = room.depthFt;
  const C = room.ceilingFt;

  const dims: Record<SurfaceId, [number, number]> = {
    floor: [W, D],
    ceiling: [W, D],
    front: [W, C],
    rear: [W, C],
    left: [D, C],
    right: [D, C],
  };
  const grids = ALL.filter((s) => wanted.has(s)).map((s) => makeGrid(s, dims[s][0], dims[s][1], cellFt));
  const g = (s: SurfaceId) => grids.find((x) => x.surface === s) ?? null;
  const floor = g('floor');
  const ceiling = g('ceiling');
  const front = g('front');
  const rear = g('rear');
  const left = g('left');
  const right = g('right');

  const add = (grid: CoverageGrid, u: number, v: number) => {
    let c = Math.floor(u / grid.cellUFt);
    let r = Math.floor(v / grid.cellVFt);
    if (c < 0) c = 0;
    else if (c >= grid.cols) c = grid.cols - 1;
    if (r < 0) r = 0;
    else if (r >= grid.rows) r = grid.rows - 1;
    grid.counts[r * grid.cols + c]++;
  };

  // The nearest surface within the tolerance takes each point, so a well scanned wall does not
  // make the strip of floor along it look covered. Declared once, outside the loop.
  let best = tol;
  let which = -1;
  const near = (on: CoverageGrid | null, d: number, k: number) => {
    if (on && d <= best && (which < 0 || d < best)) {
      best = d;
      which = k;
    }
  };

  const n = Math.floor(points.length / 3);
  let pointsRead = 0;
  let pointsUsed = 0;
  for (let i = 0; i < n; i += stride) {
    pointsRead++;
    const x = points[3 * i];
    const y = points[3 * i + 1];
    const z = points[3 * i + 2];
    // Written so NaN fails the test and is skipped.
    if (!(x >= -tol && x <= W + tol && y >= -tol && y <= D + tol && z >= -tol && z <= C + tol)) continue;
    best = tol;
    which = -1;
    near(floor, Math.abs(z), 0);
    near(ceiling, Math.abs(C - z), 1);
    near(front, Math.abs(y), 2);
    near(rear, Math.abs(D - y), 3);
    near(left, Math.abs(x), 4);
    near(right, Math.abs(W - x), 5);
    if (which < 0) continue;
    pointsUsed++;
    if (which === 0) add(floor!, x, y);
    else if (which === 1) add(ceiling!, x, y);
    else if (which === 2) add(front!, x, z);
    else if (which === 3) add(rear!, x, z);
    else if (which === 4) add(left!, y, z);
    else add(right!, y, z);
  }

  // Grade cells relative to the median covered cell, so dense and sparse scans grade alike.
  const nonZero: number[] = [];
  for (const grid of grids) for (const c of grid.counts) if (c > 0) nonZero.push(c);
  nonZero.sort((a, b) => a - b);
  const medianCount = nonZero.length ? median(nonZero) : 0;
  const thinBelow = thinFraction * medianCount;
  const emptyBelow = Math.max(1, emptyFraction * medianCount);
  let coveredCells = 0;
  let thinCells = 0;
  let emptyCells = 0;
  for (const grid of grids) {
    grid.status = Array.from(grid.counts, (c): CellStatus => (c < emptyBelow ? 'empty' : c < thinBelow ? 'thin' : 'covered'));
    for (const s of grid.status) {
      if (s === 'covered') coveredCells++;
      else if (s === 'thin') thinCells++;
      else emptyCells++;
    }
  }
  const totalCells = coveredCells + thinCells + emptyCells;
  const percent = totalCells ? Math.round((100 * coveredCells) / totalCells) : 0;

  const all = grids.flatMap(findingsFor).sort((a, b) => b.severity - a.severity || b.cells.length - a.cells.length);
  // Pass needs enough covered cells, nothing to record again and no surface thin all over.
  const blocking = all.some((f) => f.action === 'record again' || f.region === null);
  const verdict = percent >= passPercent && !blocking ? 'pass' : 'needs-work';
  const findings = all.slice(0, Math.max(0, maxFindings));

  let summary: string;
  if (pointsUsed === 0) summary = 'No scan points lie on the floor, walls or ceiling. Check the line-up, or record the room again.';
  else if (verdict === 'pass') summary = `The scan covers ${percent}% of the room's surfaces. Good enough to place cameras.`;
  else summary = `The scan covers ${percent}% of the room's surfaces. Record the parts listed again.`;

  return { grids, medianCount, pointsRead, pointsUsed, coveredCells, thinCells, emptyCells, totalCells, percent, verdict, findings, moreFindings: all.length - findings.length, summary };
}

function median(sorted: number[]): number {
  const m = sorted.length >> 1;
  return sorted.length % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2;
}

/** Which third a cell falls in along an axis of `n` cells: 0, 1 or 2. */
const third = (i: number, n: number) => Math.min(2, Math.floor((3 * (i + 0.5)) / n));

/** The plain name of a region of a surface, from the thirds along its two axes. */
function regionName(surface: SurfaceId, a: number, b: number): string {
  if (surface === 'floor' || surface === 'ceiling') {
    const across = ['left', 'middle', 'right'][a];
    const along = ['front', 'middle', 'rear'][b];
    if (a !== 1 && b !== 1) return `${along} ${across} corner`;
    if (a === 1 && b === 1) return 'centre';
    return a === 1 ? `${along} edge` : `${across} edge`;
  }
  // Walls: thirds along the wall only. Front and rear walls run left to right (x);
  // side walls run front to rear (y).
  const names = surface === 'front' || surface === 'rear' ? ['left', 'middle', 'right'] : ['front', 'middle', 'rear'];
  return `${names[a]} third`;
}

type Region = { key: string; name: string; cells: { col: number; row: number; status: CellStatus }[] };

function regionsOf(grid: CoverageGrid): Region[] {
  const flat = grid.surface === 'floor' || grid.surface === 'ceiling';
  const map = new Map<string, Region>();
  for (let row = 0; row < grid.rows; row++)
    for (let col = 0; col < grid.cols; col++) {
      const a = third(col, grid.cols);
      const b = flat ? third(row, grid.rows) : 0;
      const key = `${a},${b}`;
      let r = map.get(key);
      if (!r) map.set(key, (r = { key, name: regionName(grid.surface, a, b), cells: [] }));
      r.cells.push({ col, row, status: grid.status[row * grid.cols + col] });
    }
  return [...map.values()];
}

type Graded = { action: CoverageFinding['action']; severity: number } | null;

/** A region is reported when at least a third of its cells are poor; "record again" when half are empty. */
function grade(cells: { status: CellStatus }[]): Graded {
  const empty = cells.filter((c) => c.status === 'empty').length;
  const thin = cells.filter((c) => c.status === 'thin').length;
  if ((empty + thin) * 3 < cells.length) return null;
  return { action: empty * 2 >= cells.length ? 'record again' : 'thin', severity: (empty + 0.5 * thin) / cells.length };
}

function findingsFor(grid: CoverageGrid): CoverageFinding[] {
  const regions = regionsOf(grid);
  const poor = regions.map((r) => ({ r, g: grade(r.cells) })).filter((x): x is { r: Region; g: NonNullable<Graded> } => !!x.g);
  const poorCells = (cells: Region['cells']) => cells.filter((c) => c.status !== 'covered').map(({ col, row }) => ({ col, row }));
  if (poor.length === 0) return [];
  // Every part of the surface is poor: one finding for the whole surface.
  if (poor.length === regions.length && regions.length > 1) {
    const cells = regions.flatMap((r) => r.cells);
    const g = grade(cells) ?? poor[0].g;
    return [{ surface: grid.surface, region: null, action: g.action, words: `${grid.label}: ${g.action}`, severity: g.severity, cells: poorCells(cells) }];
  }
  return poor.map(({ r, g }) => ({
    surface: grid.surface,
    region: regions.length > 1 ? r.name : null,
    action: g.action,
    words: regions.length > 1 ? `${grid.label}, ${r.name}: ${g.action}` : `${grid.label}: ${g.action}`,
    severity: g.severity,
    cells: poorCells(r.cells),
  }));
}

/**
 * The four corners of one cell in Design feet, in order around the cell, for drawing.
 * Lies on the surface itself (z = 0 for the floor, y = depth for the rear wall, and so on).
 */
export function cellCorners(grid: CoverageGrid, col: number, row: number, room: CoverageRoom): { xFt: number; yFt: number; zFt: number }[] {
  const u0 = col * grid.cellUFt;
  const u1 = u0 + grid.cellUFt;
  const v0 = row * grid.cellVFt;
  const v1 = v0 + grid.cellVFt;
  const at = (u: number, v: number) => {
    switch (grid.surface) {
      case 'floor':
        return { xFt: u, yFt: v, zFt: 0 };
      case 'ceiling':
        return { xFt: u, yFt: v, zFt: room.ceilingFt };
      case 'front':
        return { xFt: u, yFt: 0, zFt: v };
      case 'rear':
        return { xFt: u, yFt: room.depthFt, zFt: v };
      case 'left':
        return { xFt: 0, yFt: u, zFt: v };
      case 'right':
        return { xFt: room.widthFt, yFt: u, zFt: v };
    }
  };
  return [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
}
