// Plain helpers for the builder screen. No React, so the test can call them directly.
import type { CheckResult, Design, Source } from '../../contract';
import type { Tone } from '../../ui/kit';

export type Status = CheckResult['status'];
const RANK: Record<Status, number> = { fail: 0, warn: 1, pass: 2 };

/** The worst status in a list, or null for an empty list. */
export function worstStatus(results: CheckResult[]): Status | null {
  let worst: Status | null = null;
  for (const r of results) if (worst === null || RANK[r.status] < RANK[worst]) worst = r.status;
  return worst;
}

/** True for a passing Keep-out result that says the View leaves out a Keep-out area its camera sees. */
export function isTrimmed(r: CheckResult): boolean {
  return r.checkId === 'keep-out' && r.status === 'pass' && (r.numbers.inFrame ?? 0) > 0 && /trimmed out/i.test(r.message);
}

/** Where a result sorts: fails, warnings, trimmed Keep-out passes, other Keep-out passes, then the rest. */
function group(r: CheckResult): number {
  if (r.status !== 'pass') return RANK[r.status];
  if (isTrimmed(r)) return 2;
  return r.checkId === 'keep-out' ? 3 : 4;
}

/** Sources that look different after a change: the Source itself, or where it sits in any Scene. */
export function changedSourceIds(before: Design, after: Design): Set<string> {
  const sig = (d: Design, s: Source) =>
    JSON.stringify([s, d.scenes.flatMap((sc) => sc.tiles.flatMap((t, i) => (t.sourceId === s.id ? [`${sc.id}:${i}`] : [])))]);
  const old = new Map(before.sources.map((s) => [s.id, sig(before, s)]));
  const out = new Set<string>();
  for (const s of after.sources) if (old.get(s.id) !== sig(after, s)) out.add(s.id);
  return out;
}

/** Fails first, then warnings, then Keep-out results, then the other passes. Keeps the order inside each group. */
export function sortChecks(results: CheckResult[]): CheckResult[] {
  return results
    .map((r, i) => ({ r, i }))
    .sort((a, b) => group(a.r) - group(b.r) || a.i - b.i)
    .map((x) => x.r);
}

/** A link to a delivered app on its own page (live.html, no assistant code), keeping the query string so ?replay=1 carries over. */
export function appHref(route: 'room' | 'viewer', loc: { pathname: string; search: string } = window.location): string {
  const dir = loc.pathname.slice(0, loc.pathname.lastIndexOf('/') + 1);
  return `${dir}live.html${loc.search}#/${route}`;
}

/** A readable name for whatever a Check result is about. */
export function subjectLabel(design: Design, subjectId: string): string {
  if (subjectId === design.id) return 'Design';
  const hit =
    design.sources.find((x) => x.id === subjectId) ??
    design.cameras.find((x) => x.id === subjectId) ??
    design.room.targets.find((x) => x.id === subjectId) ??
    design.room.keepOut.find((x) => x.id === subjectId) ??
    design.modes.find((x) => x.id === subjectId);
  if (hit) return hit.label;
  const scene = design.scenes.findIndex((x) => x.id === subjectId);
  if (scene >= 0) return `Scene ${scene + 1}`;
  return subjectId;
}

const CHECK_NAMES: Record<CheckResult['checkId'], string> = {
  reach: 'Camera reach',
  'one-framing': 'One framing',
  'crop-sharpness': 'Sharpness',
  legibility: 'Readable writing',
  'keep-out': 'Keep-out area',
  references: 'Names',
};

export function checkName(id: CheckResult['checkId']): string {
  return CHECK_NAMES[id];
}

const ft = (v: number) => `${Number(v.toFixed(1))} ft`;
const inches = (v: number) => `${Number(v.toFixed(1))} inch${v === 1 ? '' : 'es'}`;

/** Numbers a customer can picture, in words. Pixel counts are already in the message, and anything else stays out. */
const NUMBER_WORDS: [string, (v: number) => string][] = [
  ['distanceFt', (v) => `${ft(v)} from the camera`],
  ['frameWidthFt', (v) => `the camera sees ${ft(v)} across`],
  ['zoom', (v) => `${Number(v.toFixed(1))}x zoom`],
  ['textHeightIn', (v) => `writing ${inches(v)} tall`],
  ['neededTextHeightIn', (v) => `needs writing ${inches(v)} tall`],
];

/** The numbers behind a Check result as a short line, such as "13.4 ft from the camera, the camera sees 17.3 ft across". */
export function numbersLine(numbers: Record<string, number>): string {
  const parts = NUMBER_WORDS.filter(([k]) => typeof numbers[k] === 'number' && Number.isFinite(numbers[k])).map(([k, say]) => say(numbers[k]));
  if (parts.length === 0) return '';
  const line = parts.join(', ');
  return line[0].toUpperCase() + line.slice(1) + '.';
}

/** The badge a Source gets in the strip: its worst Check, or where it comes from when nothing is wrong. */
export function sourceBadge(design: Design, source: Source, checks: CheckResult[]): { tone: Tone; text: string } {
  const mine = checks.filter((c) => c.subjectId === source.id);
  const worst = worstStatus(mine);
  const from = source.cameraId ? (design.cameras.find((c) => c.id === source.cameraId)?.label ?? 'Camera') : 'Hub';
  if (worst === 'fail' || worst === 'warn') {
    const bad = mine.find((c) => c.status === worst)!;
    const n = bad.numbers;
    const text = n.pixels !== undefined ? `${n.pixels} px` : worst === 'fail' ? 'Fails' : 'Warning';
    return { tone: worst, text };
  }
  return { tone: worst === 'pass' ? 'pass' : 'info', text: from };
}

/** True when the Source fails the crop-sharpness Check, so its tile is drawn blurry. */
export function isBlurry(source: Source, checks: CheckResult[]): boolean {
  return checks.some((c) => c.subjectId === source.id && c.checkId === 'crop-sharpness' && c.status === 'fail');
}

/** Source ids that appear in a Mode: its Scene's tiles plus the Views it offers. */
export function sourcesInMode(design: Design, modeId: string): Set<string> {
  const mode = design.modes.find((m) => m.id === modeId) ?? design.modes[0];
  if (!mode) return new Set();
  const scene = design.scenes.find((s) => s.id === mode.sceneId);
  return new Set([...(scene?.tiles.map((t) => t.sourceId) ?? []), ...mode.offeredSourceIds]);
}

/** Why "Send for approval" is not available, or null when it is. */
export function approvalBlock(design: Design, failCount: number): string | null {
  if (design.status === 'in_review') return 'Waiting for sign-off';
  if (design.status === 'approved') return 'Approved';
  if (failCount > 0) return `Fix ${failCount} failed Check${failCount === 1 ? '' : 's'} first`;
  return null;
}

export function statusChip(design: Design): { dot: 'amber' | 'blue' | 'green'; text: string } {
  if (design.status === 'in_review') return { dot: 'blue', text: `In review, version ${design.version}` };
  if (design.status === 'approved') return { dot: 'green', text: `Approved, version ${design.version}` };
  return { dot: 'amber', text: `Draft ${design.version}` };
}

/**
 * Example chat requests for the empty Assistant panel, built from the Design and Mode on screen,
 * so each one names real tiles and works in replay.
 */
export function exampleRequests(design: Design, modeId: string): string[] {
  const out = [design.brand.logoCorner === 'bl' ? 'move the logo to the top right' : 'move the logo to the bottom left'];
  const mode = design.modes.find((m) => m.id === modeId) ?? design.modes[0];
  const scene = design.scenes.find((s) => s.id === mode?.sceneId);
  // Swap the wide room shot if the Scene has one, else the last free tile, for a screen-type Source if one is spare.
  const free = (scene?.tiles ?? []).filter((t) => !t.pinned).map((t) => design.sources.find((s) => s.id === t.sourceId)!).filter(Boolean);
  const isRoom = (s: Source) => design.room.targets.find((t) => t.id === s.targetId)?.kind === 'room';
  const from = free.find(isRoom) ?? free[free.length - 1];
  const others = design.sources.filter((s) => !scene?.tiles.some((t) => t.sourceId === s.id));
  const to = (['media', 'device', 'board', 'crop'] as const).map((k) => others.find((s) => s.kind === k)).find(Boolean);
  if (mode && from && to) {
    const elsewhere = design.modes.some((m) => m.id !== mode.id && design.scenes.find((s) => s.id === m.sceneId)?.tiles.some((t) => t.sourceId === from.id));
    out.push(`swap the ${from.label.toLowerCase()} tile for ${lowerName(to.label)}${elsewhere ? ` in ${mode.label}` : ''}`);
  }
  return out;
}

/** "Slides" reads as "slides", but "3D model" and "pH meter" keep their capitals. */
function lowerName(label: string): string {
  return /^[A-Z][a-z]/.test(label) ? label[0].toLowerCase() + label.slice(1) : label;
}

/** The Check status line, worded the same everywhere it shows. */
export function checksHeadline(failCount: number, warnCount: number): { text: string; tone: 'fail' | 'warn' | 'ok' } {
  if (failCount > 0) return { text: `${failCount} ${failCount === 1 ? 'Check fails' : 'Checks fail'}`, tone: 'fail' };
  if (warnCount > 0) return { text: `No Check fails, ${warnCount} warning${warnCount === 1 ? '' : 's'}`, tone: 'warn' };
  return { text: 'All Checks pass', tone: 'ok' };
}

/** The camera a Check result is about: the camera itself, or the camera feeding its Source. */
export function cameraOfCheck(design: Design, result: CheckResult): string | null {
  if (design.cameras.some((c) => c.id === result.subjectId)) return result.subjectId;
  const src = design.sources.find((s) => s.id === result.subjectId);
  return src?.cameraId && design.cameras.some((c) => c.id === src.cameraId) ? src.cameraId : null;
}

/** The assistant line the store adds for a failed Check, so the fix card can sit under it. */
export const FAIL_SUFFIX = ' Pick a fix in Checks.';

/** Which chat message, by index, speaks for each failed Check: the latest one that repeats its sentence. */
export function failMessageIndex(chat: { from: string; text: string }[], fails: CheckResult[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const f of fails) {
    for (let i = chat.length - 1; i >= 0; i--) {
      if (chat[i].from !== 'designer' && chat[i].text.startsWith(f.message)) {
        out.set(f.message, i);
        break;
      }
    }
  }
  return out;
}
