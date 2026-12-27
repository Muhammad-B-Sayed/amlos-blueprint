// Plain functions behind the approval screen. No React here, so they are easy to test.
import type { CheckResult, Design, Operation, PrivacyRow } from '../../contract';
import { describeOperations } from '../../approval';
import { safeViews } from '../../approval/keepout';

export type Block = Operation['block'];
export const BLOCKS: Block[] = ['camera', 'hub', 'edge'];
export const BLOCK_LABEL: Record<Block, string> = { camera: 'Camera', hub: 'Hub', edge: 'Edge' };
/** What each AMLOS block does, in one line for a non-technical reviewer. */
export const BLOCK_ROLE: Record<Block, string> = {
  camera: 'Runs the cameras and cuts each View from their picture.',
  hub: 'Holds the meeting, the files and device video, inside your network.',
  edge: 'Serves the apps people open and lays out their screens.',
};

/** One row in "What this Design uses". */
export type Item = {
  id: string;
  label: string;
  kind: 'Camera' | 'Source' | 'Mode';
  block: Block;
  detail: string;
  worst: CheckResult | null;
  assumed: boolean;
};

const RANK: Record<CheckResult['status'], number> = { pass: 0, warn: 1, fail: 2 };

/** The worst Check result for one subject, or null when no Check looks at it. */
export function worstCheck(checks: CheckResult[], subjectId: string): CheckResult | null {
  let worst: CheckResult | null = null;
  for (const c of checks) {
    if (c.subjectId !== subjectId) continue;
    if (!worst || RANK[c.status] > RANK[worst.status]) worst = c;
  }
  return worst;
}

function cameraName(d: Design, id: string | undefined): string {
  const label = d.cameras.find((c) => c.id === id)?.label;
  if (!label) return 'a hub input';
  return /^camera\b/i.test(label) ? label : theLabel(label);
}

/** "Probe hand" -> "the probe hand"; "pH meter" and "3D model" keep their capitals. */
function theLabel(label: string): string {
  return `the ${/^[A-Z][a-z]/.test(label) ? label[0].toLowerCase() + label.slice(1) : label}`;
}

function sourceDetail(d: Design, s: Design['sources'][number]): string {
  const label = d.room.targets.find((t) => t.id === s.targetId)?.label;
  const target = label ? theLabel(label) : null;
  switch (s.kind) {
    case 'crop':
      return `Cut from ${cameraName(d, s.cameraId)}${target ? `, frames ${target}` : ''}`;
    case 'board':
      return `Board from ${cameraName(d, s.cameraId)}, corrected for angle${target ? `, shows ${target}` : ''}`;
    case 'device':
      return 'Video output of a device in the room';
    case 'media':
      return 'Slides or files played from the hub';
  }
}

/** Every camera, Source and Mode, with its AMLOS block, worst Check result, and whether its step is assumed. */
export function listItems(d: Design, checks: CheckResult[], operations: Operation[] = describeOperations(d)): Item[] {
  const assumedOps = new Set(operations.filter((o) => o.assumed).map((o) => o.id));
  const cams: Item[] = d.cameras.map((c) => ({
    id: c.id,
    label: c.label,
    kind: 'Camera',
    block: 'camera',
    detail: `${c.model}, ${c.zFt} ft high`,
    worst: worstCheck(checks, c.id),
    assumed: assumedOps.has(`op-camera-${c.id}`) || operations.some((o) => o.assumed && o.id.startsWith(`op-framing-${c.id}-`)),
  }));
  const sources: Item[] = d.sources.map((s) => ({
    id: s.id,
    label: s.label,
    kind: 'Source',
    block: s.block,
    detail: sourceDetail(d, s),
    worst: worstCheck(checks, s.id),
    assumed: assumedOps.has(`op-source-${s.id}`),
  }));
  const modes: Item[] = d.modes.map((m) => {
    const tiles = d.scenes.find((sc) => sc.id === m.sceneId)?.tiles.length ?? 0;
    return {
      id: m.id,
      label: m.label,
      kind: 'Mode',
      block: 'edge',
      detail: `Shown in the viewer app, ${tiles} ${tiles === 1 ? 'tile' : 'tiles'}`,
      worst: worstCheck(checks, m.id),
      assumed: assumedOps.has(`op-mode-${m.id}`),
    };
  });
  return [...cams, ...sources, ...modes];
}

export { viewerScreenLabel } from '../../approval/words';

/** Check results whose subject is not a listed item, such as the whole-Design references Check. */
export function otherChecks(d: Design, checks: CheckResult[]): CheckResult[] {
  const ids = new Set([...d.cameras.map((c) => c.id), ...d.sources.map((s) => s.id), ...d.modes.map((m) => m.id)]);
  return checks.filter((c) => !ids.has(c.subjectId));
}

export function groupOperations(ops: Operation[]): { block: Block; ops: Operation[] }[] {
  return BLOCKS.map((block) => ({ block, ops: ops.filter((o) => o.block === block) })).filter((g) => g.ops.length > 0);
}

export const STATUS_WORD: Record<CheckResult['status'], string> = { pass: 'Passes', warn: 'Warning', fail: 'Fails' };

export type SectionId = 'items' | 'operations' | 'privacy' | 'notes';

export type Sections = {
  items: Item[];
  operations: Operation[];
  privacy: PrivacyRow[];
  notes: { notes: string[]; assumptions: string[] };
};

/** Keys of the rows in each section that are new or different since the approved copy. */
export function changedRows(approved: Sections, current: Sections): Set<string> {
  const before = new Map<string, string>();
  const key = (section: string, id: string) => `${section}:${id}`;
  approved.items.forEach((x) => before.set(key('items', x.id), JSON.stringify(x)));
  approved.operations.forEach((x) => before.set(key('operations', x.id), JSON.stringify(x)));
  approved.privacy.forEach((x) => before.set(key('privacy', x.subjectId), JSON.stringify(x)));
  const out = new Set<string>();
  const mark = (k: string, v: unknown) => before.get(k) !== JSON.stringify(v) && out.add(k);
  current.items.forEach((x) => mark(key('items', x.id), x));
  current.operations.forEach((x) => mark(key('operations', x.id), x));
  current.privacy.forEach((x) => mark(key('privacy', x.subjectId), x));
  // Notes and assumptions have no id, so a row is changed when its text is new.
  current.notes.notes.forEach((t) => !approved.notes.notes.includes(t) && out.add(noteKey('note', t)));
  current.notes.assumptions.forEach((t) => !approved.notes.assumptions.includes(t) && out.add(noteKey('assumption', t)));
  return out;
}

/** The changedRows key for one note or assumption, which has only its text. */
export function noteKey(list: 'note' | 'assumption', text: string): string {
  return `notes:${list}:${text}`;
}

/** Which sections differ between the approved copy and the current Design. */
export function changedSections(approved: Sections, current: Sections): Record<SectionId, boolean> {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  return {
    items: !same(approved.items, current.items),
    operations: !same(approved.operations, current.operations),
    privacy: !same(approved.privacy, current.privacy),
    notes: !same(approved.notes, current.notes),
  };
}

/** Why the Approve button is off, or null when it may be used. Name is checked separately. */
export function blockReason(d: Design, failCount: number): { text: string; link: boolean } | null {
  if (d.status === 'approved') return null;
  if (failCount > 0) {
    const many = failCount > 1;
    return {
      text: `${failCount} ${many ? 'Checks fail' : 'Check fails'}. Fix ${many ? 'them' : 'it'} in the builder, then send it for approval.`,
      link: true,
    };
  }
  if (d.status === 'draft') return { text: 'Send it for approval from the builder first.', link: true };
  return null;
}

/**
 * The line under the privacy table about Keep-out areas, built from the Keep-out Check results so it
 * never claims more than they show. Null when the Design has no Keep-out area.
 */
export function keepOutLine(d: Design, checks: CheckResult[]): string | null {
  const areas = d.room.keepOut;
  if (areas.length === 0) return null;
  const many = areas.length > 1;
  const head = `Keep-out ${many ? 'areas' : 'area'}: ${areas.map((k) => k.label).join(', ')}.`;
  const results = checks.filter((c) => c.checkId === 'keep-out');
  const failed = results.filter((c) => c.status !== 'pass');
  if (failed.length) return `${head} The Keep-out Check fails. ${failed.map((c) => c.message).join(' ')}`;
  // A camera View the Check could not test (no single framing) may still show the area.
  const tested = new Set(results.map((c) => c.subjectId));
  const untested = [...new Map(safeViews(d).filter((v) => !tested.has(v.source.id)).map((v) => [v.source.id, v.source.label])).values()];
  if (untested.length) {
    const names = untested.map((l) => `the ${l.charAt(0).toLowerCase()}${l.slice(1)} View`);
    return `${head} The Keep-out Check could not test ${names.join(', ')}, so it may show ${many ? 'them' : 'it'}.`;
  }
  if (results.length === 0) return `${head} No View comes from a camera, so no View shows ${many ? 'them' : 'it'}.`;
  return `${head} The Keep-out Check passes for every camera View, so no View shows ${many ? 'them' : 'it'}.`;
}
