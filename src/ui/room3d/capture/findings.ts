// The coverage check as the Capture panel shows it: findings in plain words, openings the person
// dismissed, ceiling findings as advice, and where to look for each one. Display state only:
// nothing here changes the Design. Pure, no three.js.
import { cellCorners, type CoverageFinding, type CoverageResult, type CoverageRoom, type SurfaceId } from '../coverage';
import type { PointFt } from '../../../optics';

export type ShownFinding = {
  key: string; // stable across runs with the same words: `${surface}|${region}`
  finding: CoverageFinding;
  /** Ceiling findings never fail the scan: phone scans rarely reach it. */
  advice: boolean;
  text: string;
};

export type CaptureSummary = {
  percent: number;
  /** "The scan covers 72% of the room's surfaces." */
  sentence: string;
  /** What to do next, in one line. */
  next: string;
  verdict: 'good' | 'record-again';
  findings: ShownFinding[];
  dismissed: ShownFinding[];
};

export const findingKey = (f: CoverageFinding) => `${f.surface}|${f.region ?? 'all'}`;

/** One finding in words. Ceiling findings read as advice. */
export function findingText(f: CoverageFinding): string {
  if (f.surface !== 'ceiling') return f.words;
  const where = f.region ? `Ceiling, ${f.region}` : 'Ceiling';
  const what = f.action === 'record again' ? 'not recorded' : 'thin';
  return `${where}: ${what}. Fine unless a camera hangs there.`;
}

/**
 * The panel's view of a coverage result. Cells of dismissed findings (openings: doorways,
 * a room seen through an arch) leave the percentage altogether.
 */
export function summarize(result: CoverageResult, dismissedKeys: ReadonlySet<string>): CaptureSummary {
  // Parts to record again come first; ceiling advice goes last, worst first within each group.
  const all: ShownFinding[] = result.findings
    .map((f) => ({ key: findingKey(f), finding: f, advice: f.surface === 'ceiling', text: findingText(f) }))
    .sort((p, q) => Number(p.advice) - Number(q.advice));
  const dismissed = all.filter((s) => dismissedKeys.has(s.key));
  const findings = all.filter((s) => !dismissedKeys.has(s.key));
  // Dismissed findings list only their poor cells, so they come off the total and never off the covered count.
  const seen = new Set<string>();
  let removed = 0;
  for (const d of dismissed)
    for (const c of d.finding.cells) {
      const k = `${d.finding.surface}:${c.col}:${c.row}`;
      if (!seen.has(k)) {
        seen.add(k);
        removed++;
      }
    }
  const total = Math.max(0, result.totalCells - removed);
  const percent = total ? Math.round((100 * result.coveredCells) / total) : 0;
  const blocking = findings.some((s) => !s.advice);
  const verdict: CaptureSummary['verdict'] = result.pointsUsed > 0 && percent >= 85 && !blocking ? 'good' : 'record-again';
  const sentence = result.pointsUsed === 0 ? 'No scan points lie on the floor, walls or ceiling. Check the line-up.' : `The scan covers ${percent}% of the room's surfaces.`;
  const next =
    result.pointsUsed === 0
      ? 'Line the scan up to the room first, or record the room again.'
      : verdict === 'good'
        ? 'Good enough to place cameras.'
        : blocking
          ? 'Record the parts listed again, or mark a part as an opening if nothing is there.'
          : 'Most of the room is covered. Record more of it to be safe.';
  return { percent, sentence, next, verdict, findings, dismissed };
}

/** The middle of a finding's cells on its surface, and the way into the room from it. */
export function findingFocus(f: CoverageFinding, result: CoverageResult, room: CoverageRoom): { centre: PointFt; inward: [number, number, number] } | null {
  const grid = result.grids.find((g) => g.surface === f.surface);
  if (!grid || f.cells.length === 0) return null;
  let x = 0;
  let y = 0;
  let z = 0;
  for (const c of f.cells) {
    const q = cellCorners(grid, c.col, c.row, room);
    for (const p of q) {
      x += p.xFt / 4;
      y += p.yFt / 4;
      z += p.zFt / 4;
    }
  }
  const n = f.cells.length;
  return { centre: { xFt: x / n, yFt: y / n, zFt: z / n }, inward: INWARD[f.surface] };
}

const INWARD: Record<SurfaceId, [number, number, number]> = {
  floor: [0, 0, 1],
  ceiling: [0, 0, -1],
  front: [0, 1, 0],
  rear: [0, -1, 0],
  left: [1, 0, 0],
  right: [-1, 0, 0],
};

/**
 * Where to put the eye to look at a finding: back from the surface into the room and a little
 * up, kept inside the room. Floors and ceilings are seen at an angle from above the room centre.
 */
export function showMePose(f: CoverageFinding, result: CoverageResult, room: CoverageRoom): { eye: PointFt; target: PointFt } | null {
  const focus = findingFocus(f, result, room);
  if (!focus) return null;
  const { centre, inward } = focus;
  const W = room.widthFt;
  const D = room.depthFt;
  const C = room.ceilingFt;
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  if (f.surface === 'floor' || f.surface === 'ceiling') {
    // From high above the room for the floor, from low in the room for the ceiling.
    const eye = f.surface === 'floor' ? { xFt: W / 2 + (centre.xFt - W / 2) * 0.3, yFt: -D * 0.35, zFt: C + Math.max(W, D) * 0.9 } : { xFt: W / 2, yFt: D / 2 - (centre.yFt - D / 2) * 0.6, zFt: 4.5 };
    return { eye, target: centre };
  }
  const back = Math.min(f.surface === 'front' || f.surface === 'rear' ? D : W, 14) * 0.9;
  const eye = {
    xFt: clamp(centre.xFt + inward[0] * back, 0.8, W - 0.8),
    yFt: clamp(centre.yFt + inward[1] * back, 0.8, D - 0.8),
    zFt: clamp(5.4, 1, C - 0.5),
  };
  return { eye, target: centre };
}
