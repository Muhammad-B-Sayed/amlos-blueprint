// Replay: saved agent answers that carry the whole demo with no key and no network.
// The draft is the template's ready Design. Chat edits are a short script matched by
// keyword and applied to whatever Design is current, found by label, not by fixture id.
import type { AgentTurn, Design, Permission, ProposeFixes, RunChecks, Template } from '../contract';
import { fixtureFor } from '../fixtures';

export const REPLAY_QUESTIONS: Record<Template, string[]> = {
  'hands-on-training': [
    'Do trainees scan a practice model, or a real person such as a volunteer?',
    'While you scan, may trainees arrange their own screen, or only watch?',
  ],
  classroom: ['In the lab part, should students pick their own Views?'],
  'design-review': ['Should the supplier see fewer Views than your own engineers?'],
};

export const PERSON_NOTE = 'This Design covers the practice model only. Scanning a person needs your privacy officer first.';
const PERSON_WORDS = /\b(volunteers?|patients?|real (person|people)|live (person|people)|human models?)\b/i;

export function mentionsPerson(texts: string[]): boolean {
  return PERSON_WORDS.test(texts.join(' '));
}

/** The limit in any other room, where there is no practice model to fall back on. True anywhere. */
export const PERSON_NEUTRAL = 'Showing or recording a real person this way needs your privacy officer first, so it is not in the Design.';

const SCANNING_WORDS = /\b(ultrasound|sonograph\w*|scan(s|ning|ned)?|scanners?|probes?)\b/i;

/**
 * True for an ultrasound or scanning lab: the hands-on-training template whose Design or
 * description is about scanning. Only there does the practice-model wording fit.
 */
export function scanningLab(design: Design, texts: string[] = []): boolean {
  if (design.template !== 'hands-on-training') return false;
  const labels = [...design.room.targets, ...design.sources, ...design.modes].map((x) => x.label);
  return SCANNING_WORDS.test([...labels, ...texts].join(' '));
}

/** Adds the privacy note when the customer mentions showing or scanning a person. */
export function withPersonNote(design: Design, texts: string[]): Design {
  if (!mentionsPerson(texts)) return design;
  if (scanningLab(design, texts)) {
    if (design.notes.some((n) => /practice model only/i.test(n))) return design;
    return { ...design, notes: [PERSON_NOTE, ...design.notes] };
  }
  if (design.notes.some((n) => /privacy officer/i.test(n))) return design;
  return { ...design, notes: [PERSON_NEUTRAL, ...design.notes] };
}

/** The sentence a first Design's message carries when the customer mentions scanning a person. */
export const PERSON_DRAFT_SENTENCE = 'It covers the practice model only. Scanning a volunteer or patient needs your privacy officer first.';

/** The draft sentence that fits this Design: the ultrasound wording in a scanning lab, the neutral one elsewhere. */
export function personDraftSentence(design: Design, texts: string[] = []): string {
  return scanningLab(design, texts) ? PERSON_DRAFT_SENTENCE : PERSON_NEUTRAL;
}

/** True when a Design's own labels plan to show or scan a person, such as a "Volunteer" target or Mode. */
export function personInDesign(d: Design): boolean {
  const labels = [...d.room.targets, ...d.sources, ...d.modes, ...d.roles].map((x) => x.label);
  return mentionsPerson(labels);
}

export function replayDraft(description: string, answers: string[], template: Template = 'hands-on-training'): AgentTurn {
  if (answers.length === 0) return { questions: REPLAY_QUESTIONS[template] };
  const texts = [description, ...answers];
  const answered = withAnswers(fixtureFor(template), template, answers);
  const design = withPersonNote(answered.design, texts);
  const extra = answered.said ? ` ${answered.said}` : '';
  if (template !== 'hands-on-training') {
    return { design, message: `Here is a first Design from the template.${extra} Check the Views and Modes, then send it for approval.` };
  }
  const message = mentionsPerson(texts)
    ? `Here is a first Design. ${PERSON_DRAFT_SENTENCE}${extra}`
    : `Here is a first Design for the practice model.${extra}`;
  return { design, message };
}

type YesNo = 'yes' | 'no' | null;

function yesNo(answer: string): YesNo {
  if (/^\W*(yes|yeah|yep|sure|of course|please do|they (can|may|should))\b/i.test(answer)) return 'yes';
  if (/^\W*(no|nope)\b/i.test(answer)) return 'no';
  return null;
}

/** The Permission level an answer asks for. Plain yes or no use the question's own meaning. Unclear gives null. */
function answeredLevel(answer: string | undefined, yes: Permission, no: Permission): Permission | null {
  if (!answer) return null;
  const said = permissionLevel(answer) ?? (/\b(only|just)\b[^.]*\bwatch/i.test(answer) ? 'locked' : null);
  if (said) return said;
  const yn = yesNo(answer);
  return yn === 'yes' ? yes : yn === 'no' ? no : null;
}

const RANK: Record<Permission, number> = { locked: 0, choose: 1, arrange: 2 };
const LEVEL_WORDS = /\b(lock(?:ed|s)?|watch(?:es|ing)?|choos(?:e|es|ing)|pick(?:s|ing)?|arrang(?:e|es|ing))\b/gi;
const NEGATION = /\b(not|never|no|cannot)\s+(?:\w+\s+)?$|n't\s+(?:\w+\s+)?$/i;

function wordLevel(w: string): Permission {
  if (/^(lock|watch)/i.test(w)) return 'locked';
  return /^arrang/i.test(w) ? 'arrange' : 'choose';
}

/** How far apart two places in an answer are. A sentence break counts far more than a comma or "but". */
function apart(text: string, a: number, b: number): number {
  const between = text.slice(Math.min(a, b), Math.max(a, b));
  const sentences = (between.match(/[.;!?]/g) ?? []).length;
  const clauses = (between.match(/,|\b(but|while|whereas)\b/gi) ?? []).length;
  return sentences * 10_000 + clauses * 1_000 + between.length;
}

/**
 * Levels for the Modes an answer names, such as "choose in lab, locked in lecture". Each
 * Permission word goes to the Mode named nearest to it; a Mode given several takes the most
 * open one. Null when the answer names no Mode, so the caller keeps its usual reading.
 */
function levelsByMode(d: Design, answer: string): Map<string, Permission> | null {
  const named = mentioned(d.modes, answer, false).map((h) => ({ mode: h.item, from: h.at, to: h.at + h.item.label.length }));
  if (named.length === 0) return null;
  const out = new Map<string, Permission>();
  for (const m of answer.matchAll(LEVEL_WORDS)) {
    const at = m.index ?? 0;
    if (NEGATION.test(answer.slice(Math.max(0, at - 20), at))) continue;
    const near = named
      .map((n) => ({ n, gap: at < n.from ? apart(answer, at + m[0].length, n.from) : apart(answer, n.to, at) }))
      .sort((a, b) => a.gap - b.gap)[0].n;
    const level = wordLevel(m[0]);
    const had = out.get(near.mode.id);
    if (!had || RANK[level] > RANK[had]) out.set(near.mode.id, level);
  }
  return out.size ? out : null;
}

/** Sets a viewer Role's level Mode by Mode, as levelsByMode read it. */
function setLevelsByMode(d: Design, roleId: string, levels: Map<string, Permission>): { design: Design; said: string } {
  const role = d.roles.find((r) => r.id === roleId);
  if (!role) return { design: d, said: '' };
  const next = structuredClone(d);
  const said: string[] = [];
  for (const m of next.modes) {
    const level = levels.get(m.id);
    if (!level || m.permission[roleId] === level) continue;
    m.permission[roleId] = level;
    said.push(`${role.label}s ${LEVEL_TEXT[level]} in ${m.label}.`);
  }
  return said.length ? { design: next, said: said.join(' ') } : { design: d, said: '' };
}

/** The Permission answer applied to a viewer Role: Mode by Mode when it names Modes, else as setViewerLevel. */
function applyAnswer(d: Design, roleId: string, answer: string | undefined, yes: Permission, no: Permission): { design: Design; said: string } {
  const levels = answer ? levelsByMode(d, answer) : null;
  return levels ? setLevelsByMode(d, roleId, levels) : setViewerLevel(d, roleId, answeredLevel(answer, yes, no));
}

/** Sets a viewer Role's level in the Modes the template's question was about: the ones not Locked in the fixture. */
function setViewerLevel(d: Design, roleId: string, level: Permission | null): { design: Design; said: string } {
  const role = d.roles.find((r) => r.id === roleId);
  const modes = d.modes.filter((m) => (m.permission[roleId] ?? 'locked') !== 'locked');
  if (!level || !role || modes.every((m) => m.permission[roleId] === level)) return { design: d, said: '' };
  const next = structuredClone(d);
  for (const m of next.modes) if (modes.some((x) => x.id === m.id)) m.permission[roleId] = level;
  return { design: next, said: `${role.label}s ${LEVEL_TEXT[level]} in ${list(modes.map((m) => m.label))}.` };
}

/** Applies the answers to the replay questions to the template's ready Design. Unclear answers keep the fixture's value. */
function withAnswers(d: Design, template: Template, answers: string[]): { design: Design; said: string } {
  const viewer = (label: RegExp) => d.roles.find((r) => r.app === 'viewer' && label.test(r.label))?.id ?? d.roles.find((r) => r.app === 'viewer')?.id ?? '';
  if (template === 'hands-on-training') return applyAnswer(d, viewer(/trainee/i), answers[1], 'arrange', 'locked');
  if (template === 'classroom') return applyAnswer(d, viewer(/student/i), answers[0], 'choose', 'locked');
  // design-review: "Should the supplier see fewer Views than your own engineers?" No gives the supplier the engineers' level.
  if (yesNo(answers[0] ?? '') !== 'no') return { design: d, said: '' };
  const supplier = d.roles.find((r) => /supplier/i.test(r.label));
  const engineer = d.roles.find((r) => /engineer/i.test(r.label));
  if (!supplier || !engineer) return { design: d, said: '' };
  const next = structuredClone(d);
  for (const m of next.modes) m.permission[supplier.id] = m.permission[engineer.id] ?? m.permission[supplier.id];
  next.notes = next.notes.filter((n) => !new RegExp(`${supplier.label} is Locked`, 'i').test(n));
  return { design: next, said: `The ${supplier.label.toLowerCase()} gets the same Permission level as the ${engineer.label.toLowerCase()}s.` };
}

// ---------- scripted chat edits ----------

type Edit = { design: Design; message: string };
export type EditDeps = { runChecks: RunChecks; proposeFixes: ProposeFixes };

export const NEEDS_LIVE = 'That request needs the live assistant, which is not connected right now. Nothing changed.';

const CORNERS: [RegExp, Design['brand']['logoCorner'], string][] = [
  [/\b(top|upper)[- ]?left\b|\bleft[- ]?(top|upper)\b|\btop[- ]left/i, 'tl', 'top left'],
  [/\b(top|upper)[- ]?right\b|\bright[- ]?(top|upper)\b/i, 'tr', 'top right'],
  [/\b(bottom|lower)[- ]?left\b|\bleft[- ]?(bottom|lower)\b/i, 'bl', 'bottom left'],
  [/\b(bottom|lower)[- ]?right\b|\bright[- ]?(bottom|lower)\b/i, 'br', 'bottom right'],
];

/** The item whose label appears in the text. Longest label wins. */
function byLabel<T extends { label: string }>(items: T[], text: string, loose = false): T | undefined {
  return mentioned(items, text, loose)[0]?.item;
}

/** Common short names for a Source, such as "board" for Whiteboard or "hand" for Probe hand. */
const LOOSE = new Set(['the', 'and', 'from', 'with', 'view', 'tile', 'image', 'camera', 'close', 'up']);

function labelWords(label: string): string[] {
  return label.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !LOOSE.has(w));
}

/**
 * Every item the text names, in the order they appear. A full label always counts. A single
 * distinctive word of a label ("hand", "scan", "board") counts when no other item shares it.
 */
function mentioned<T extends { label: string }>(items: T[], text: string, loose = true): { item: T; at: number }[] {
  let t = text.toLowerCase();
  const hits: { item: T; at: number }[] = [];
  for (const item of [...items].sort((a, b) => b.label.length - a.label.length)) {
    const m = new RegExp(`\\b${escape(item.label.toLowerCase())}(e?s)?\\b`).exec(t);
    if (!m) continue;
    hits.push({ item, at: m.index });
    t = t.slice(0, m.index) + ' '.repeat(m[0].length) + t.slice(m.index + m[0].length);
  }
  for (const item of loose ? items : []) {
    if (hits.some((h) => h.item === item)) continue;
    for (const w of labelWords(item.label)) {
      const shared = items.some((o) => o !== item && o.label.toLowerCase().includes(w));
      const re = new RegExp(`\\b${escape(w)}(e?s)?\\b|\\b${escape(w.replace(/^white|^black/, ''))}\\b`);
      const m = shared ? null : re.exec(t);
      if (!m || m[0].trim().length < 4) continue;
      hits.push({ item, at: m.index });
      t = t.slice(0, m.index) + ' '.repeat(m[0].length) + t.slice(m.index + m[0].length);
      break;
    }
  }
  return hits.sort((a, b) => a.at - b.at);
}

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function without(text: string, label: string | undefined): string {
  return label ? text.replace(new RegExp(`\\b${escape(label)}(e?s)?\\b`, 'ig'), ' ') : text;
}

function list(labels: string[]): string {
  if (labels.length <= 1) return labels[0] ?? 'nothing';
  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
}

const NUMBER_WORDS: Record<string, string> = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', half: '0.5' };

/** "two inches" reads as "2 inches", "one and a half" as "1.5". */
function numbered(text: string): string {
  return text
    .replace(/\b(one|two|three|four|five) and a half\b/gi, (_, n: string) => String(Number(NUMBER_WORDS[n.toLowerCase()]) + 0.5))
    .replace(/\b(one|two|three|four|five|six)\b/gi, (n) => NUMBER_WORDS[n.toLowerCase()]);
}

function moveLogo(d: Design, req: string): Edit | null {
  if (!/logo/i.test(req)) return null;
  const hit = CORNERS.find(([re]) => re.test(req));
  if (!hit) return null;
  if (d.brand.logoCorner === hit[1]) return { design: d, message: `The logo is already in the ${hit[2]} corner.` };
  const next = structuredClone(d);
  next.brand.logoCorner = hit[1];
  return { design: next, message: `Moved the logo to the ${hit[2]} corner.` };
}

function letterHeight(d: Design, req: string): Edit | null {
  if (!/writing|letters?|text|handwriting/i.test(req)) return null;
  const m = numbered(req).match(/(\d+(?:\.\d+)?)\s*(?:-\s*)?(?:inch(?:es)?|in\b|")/i);
  if (!m) return null;
  const inches = Number(m[1]);
  if (!(inches > 0 && inches <= 12)) return null;
  const boards = d.room.targets.filter((t) => t.kind === 'board');
  const picked = byLabel(boards, req);
  const chosen = picked ? [picked] : boards;
  if (chosen.length === 0) return { design: d, message: 'This Design has no board, so there is no writing to resize. Nothing changed.' };
  const next = structuredClone(d);
  for (const t of next.room.targets) if (chosen.some((c) => c.id === t.id)) t.textHeightIn = inches;
  const names = chosen.map((c) => c.label);
  return { design: next, message: `The writing on the ${list(names)} is now planned at ${inches}-inch letters. The Checks have rerun.` };
}

function permissionLevel(req: string): Permission | null {
  if (/\block(ed)?\b|only watch|just watch|no changes/i.test(req)) return 'locked';
  if (/only (choose|pick)|just (choose|pick)|not arrange|no arrang|(choose|pick)\b[^.]*(\bnot\b|n't\b|\bnever\b)[^.]*\b(arrang|move|resiz)|(can'?t|cannot|not|never) (arrange|move|resize)/i.test(req)) return 'choose';
  if (/\barrange\b/i.test(req)) return 'arrange';
  if (/\b(choose|pick)\b/i.test(req)) return 'choose';
  return null;
}

const LEVEL_TEXT: Record<Permission, string> = {
  locked: 'can only watch',
  choose: 'can choose Views but not arrange them',
  arrange: 'can choose and arrange Views',
};

function permission(d: Design, req: string): Edit | null {
  const viewers = d.roles.filter((r) => r.app === 'viewer');
  const role = byLabel(d.roles, req) ?? (/\b(trainees?|students?|viewers?)\b/i.test(req) ? viewers[0] : undefined);
  if (!role) return null;
  const level = permissionLevel(req);
  if (!level) return null;
  const mode = byLabel(d.modes, req);
  // With no Mode named, leave Locked Modes as they are unless the request is to lock.
  const modes = mode ? [mode] : d.modes.filter((m) => level === 'locked' || (m.permission[role.id] ?? 'locked') !== 'locked');
  const changed = modes.filter((m) => m.permission[role.id] !== level);
  if (changed.length === 0) return { design: d, message: `${role.label}s already ${LEVEL_TEXT[level]}. Nothing changed.` };
  const next = structuredClone(d);
  for (const m of next.modes) if (changed.some((c) => c.id === m.id)) m.permission[role.id] = level;
  return {
    design: next,
    message: `${role.label}s ${LEVEL_TEXT[level].replace(/^can/, 'can now')} in ${list(changed.map((m) => m.label))}.`,
  };
}

function addToMode(d: Design, req: string): Edit | null {
  if (!/\b(add|put|show|include)\b/i.test(req)) return null;
  const mode = byLabel(d.modes, req);
  if (!mode) return null;
  const source = byLabel(d.sources, without(req, mode.label), true);
  if (!source) return null;
  const next = structuredClone(d);
  const m = next.modes.find((x) => x.id === mode.id)!;
  const scene = next.scenes.find((s) => s.id === m.sceneId);
  if (!scene) return null;
  if (scene.tiles.some((t) => t.sourceId === source.id)) {
    return { design: d, message: `${source.label} is already on screen in ${mode.label}. Nothing changed.` };
  }
  const offer = (id: string) => {
    if (m.permission && Object.values(m.permission).some((p) => p !== 'locked') && !m.offeredSourceIds.includes(id)) m.offeredSourceIds.push(id);
  };
  if (scene.tiles.length < 4) {
    scene.tiles.push({ sourceId: source.id, pinned: false });
    offer(source.id);
    return { design: next, message: `Added ${source.label} as a tile in ${mode.label}.` };
  }
  const free = scene.tiles.map((t, i) => ({ t, i })).filter((x) => !x.t.pinned);
  const last = free[free.length - 1];
  if (!last) return { design: d, message: `Every tile in ${mode.label} is Pinned, so there is no room for ${source.label}. Nothing changed.` };
  const replaced = d.sources.find((s) => s.id === last.t.sourceId)?.label ?? 'the last tile';
  offer(last.t.sourceId);
  scene.tiles[last.i] = { sourceId: source.id, pinned: false };
  offer(source.id);
  const still = m.offeredSourceIds.includes(last.t.sourceId) ? ` ${replaced} stays on offer as a View.` : '';
  return { design: next, message: `The tile that showed ${replaced} in ${mode.label} now shows ${source.label}.${still}` };
}

function dropFromMode(d: Design, req: string): Edit | null {
  if (!/\b(drop|remove|delete|hide)\b|\btake\b.*\bout\b/i.test(req)) return null;
  const mode = byLabel(d.modes, req);
  if (!mode) return null;
  const source = byLabel(d.sources, without(req, mode.label), true);
  if (!source) return null;
  const next = structuredClone(d);
  const m = next.modes.find((x) => x.id === mode.id)!;
  const scene = next.scenes.find((s) => s.id === m.sceneId);
  const before = scene?.tiles.length ?? 0;
  if (scene) scene.tiles = scene.tiles.filter((t) => t.sourceId !== source.id);
  const offered = m.offeredSourceIds.length;
  m.offeredSourceIds = m.offeredSourceIds.filter((id) => id !== source.id);
  if ((scene?.tiles.length ?? 0) === before && m.offeredSourceIds.length === offered) {
    return { design: d, message: `${source.label} is not in ${mode.label}. Nothing changed.` };
  }
  const left = (scene?.tiles ?? []).map((t) => d.sources.find((s) => s.id === t.sourceId)?.label ?? t.sourceId);
  return { design: next, message: `Removed ${source.label} from ${mode.label}. It now shows ${list(left)}.` };
}

/** Modes the request names, or every Mode when it names none. */
function modesIn(d: Design, req: string): Design['modes'] {
  const named = mentioned(d.modes, req, false).map((h) => h.item);
  return named.length ? named : d.modes;
}

function stripModes(d: Design, req: string): string {
  return d.modes.reduce((t, m) => without(t, m.label), req);
}

/** "swap the room tile for slides", "replace the room view with the slides", "put slides in place of the room". */
function swapTile(d: Design, req: string): Edit | null {
  if (!/\b(swap|replace|switch|change|exchange|trade)\b|\binstead of\b|\bin place of\b/i.test(req)) return null;
  const text = stripModes(d, req);
  const named = mentioned(d.sources, text);
  if (named.length < 2) return null;
  let [first, second] = [named[0].item, named[1].item];
  // "replace A with B", "swap A for B", "change A to B": A goes, B shows.
  // "B instead of A", "B in place of A", "swap in B for A": the new Source comes first.
  if (/\b(instead of|in place of|rather than)\b|\bswap in\b|\bin for\b/i.test(text)) [first, second] = [second, first];
  const modes = modesIn(d, req);
  const showing = (src: typeof first) =>
    modes.some((m) => d.scenes.find((s) => s.id === m.sceneId)?.tiles.some((t) => t.sourceId === src.id));
  // Only "swap A and B" states no direction, so there what is on screen decides.
  const between = text.slice(named[0].at, named[1].at);
  const twoWay = /\band\b/i.test(between) && !/\b(for|with|to|into|by)\b/i.test(between);
  if (twoWay && !showing(first) && showing(second)) [first, second] = [second, first];
  const [oldSrc, newSrc] = [first, second];
  const next = structuredClone(d);
  const changed: string[] = [];
  for (const mode of modes) {
    const m = next.modes.find((x) => x.id === mode.id)!;
    const scene = next.scenes.find((s) => s.id === m.sceneId);
    if (!scene || scene.tiles.some((t) => t.sourceId === newSrc.id)) continue;
    const tile = scene.tiles.find((t) => t.sourceId === oldSrc.id);
    if (!tile) continue;
    tile.sourceId = newSrc.id;
    if (m.offeredSourceIds.includes(oldSrc.id) && !m.offeredSourceIds.includes(newSrc.id)) m.offeredSourceIds.push(newSrc.id);
    changed.push(m.label);
  }
  if (changed.length === 0) {
    return { design: d, message: `No tile shows ${oldSrc.label} where ${newSrc.label} could take its place. Nothing changed.` };
  }
  return { design: next, message: `The ${oldSrc.label} tile now shows ${newSrc.label} in ${list(changed)}.` };
}

/** "pin the room tile in Scanning", "unpin the whiteboard". */
function pinTile(d: Design, req: string): Edit | null {
  const m = /\b(un-?pin|pin|release|free up)\b/i.exec(req);
  if (!m) return null;
  const pin = !/^(un-?pin|release|free up)$/i.test(m[1]);
  const source = byLabel(d.sources, stripModes(d, req), true);
  if (!source) return null;
  const next = structuredClone(d);
  const changed: string[] = [];
  for (const mode of modesIn(d, req)) {
    const scene = next.scenes.find((s) => s.id === mode.sceneId);
    const tile = scene?.tiles.find((t) => t.sourceId === source.id);
    if (!tile || tile.pinned === pin) continue;
    tile.pinned = pin;
    changed.push(mode.label);
  }
  if (changed.length === 0) {
    return { design: d, message: `${source.label} is already ${pin ? 'Pinned' : 'free'} wherever it shows, or is not on screen. Nothing changed.` };
  }
  const what = pin ? 'is now a Pinned tile, so no viewer can swap, move or resize it' : 'is no longer Pinned, so viewers may move it if their Permission level allows';
  return { design: next, message: `${source.label} ${what}, in ${list(changed)}.` };
}

/** "rename Scanning to Practice", "call the Briefing mode Intro", "change Scanning's name to Hands-on". */
function renameMode(d: Design, req: string): Edit | null {
  if (!/\brename\b|\bcall\b|\bchange\b[^.]*\bname\b|\bname\b[^.]*\b(to|as)\b/i.test(req)) return null;
  const mode = byLabel(d.modes, req);
  if (!mode) return null;
  const after = req.slice(req.toLowerCase().lastIndexOf(mode.label.toLowerCase()) + mode.label.length);
  const m =
    /^(?:'s)?\s*(?:mode\s*)?(?:'s\s*)?(?:name\s*)?(?:to|as|into)?\s*["']?([^"'.!?]+?)["']?\s*[.!?]?$/i.exec(after) ??
    /\b(?:to|as)\s+["']?([^"'.!?]+?)["']?\s*[.!?]?$/i.exec(req);
  const name = m?.[1]?.trim().replace(/^(the|a)\s+/i, '').replace(/\s+mode$/i, '');
  if (!name || name.length > 30 || name.toLowerCase() === mode.label.toLowerCase()) return null;
  const label = name[0].toUpperCase() + name.slice(1);
  if (d.modes.some((x) => x.id !== mode.id && x.label.toLowerCase() === label.toLowerCase())) {
    return { design: d, message: `Another Mode is already called ${label}. Nothing changed.` };
  }
  const next = structuredClone(d);
  next.modes.find((x) => x.id === mode.id)!.label = label;
  return { design: next, message: `Renamed the ${mode.label} Mode to ${label}.` };
}

function words(s: string): string[] {
  return s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
}

/** A request that names one of the fixes offered for a failed Check, such as "zoom Camera B on the hand". */
function namedFix(d: Design, req: string, deps: EditDeps): Edit | null {
  const asked = new Set(words(req));
  for (const failed of deps.runChecks(d).filter((c) => c.status === 'fail')) {
    for (const fix of deps.proposeFixes(d, failed)) {
      if (!words(fix.label).every((w) => asked.has(w))) continue;
      return { design: fix.apply(d), message: `${fix.label.replace(/\.$/, '')}: done. The Checks have rerun.` };
    }
  }
  return null;
}

/** The reply to a request to show or scan a person. The Design changes only to gain the practice-model note. */
export function declinePersonEdit(d: Design): Edit {
  if (!scanningLab(d)) return { design: d, message: `${PERSON_NEUTRAL} Nothing changed.` };
  const next = d.notes.some((n) => /practice model only/i.test(n)) ? d : { ...d, notes: [PERSON_NOTE, ...d.notes] };
  const noted = next === d ? '' : ' I added that limit to the Design notes.';
  return { design: next, message: `${PERSON_NOTE} I have not added it.${noted}` };
}

/**
 * A request to show or scan a person is declined, whatever else it asks. Plain code, shared by
 * replay and the live path, which runs it before any model call.
 */
export function refusePerson(d: Design, req: string): Edit | null {
  return mentionsPerson([req]) ? declinePersonEdit(d) : null;
}

const EDIT_VERBS = 'un-?pin|pin|release|free|swap|replace|switch|change|exchange|trade|rename|call|name|move|put|add|show|include|drop|remove|delete|hide|take|make|set|plan|zoom|let|lock|give|allow|use';
const NEGATED = new RegExp(`\\b(do not|don'?t|dont|never|no need to)\\s+(?:\\w+\\s+){0,2}?(${EDIT_VERBS})\\b`, 'i');
const QUESTION = /^\W*(what|which|who|whom|whose|where|when|why|how|is|are|was|were|does|did|do|has|have|am)\b/i;

export const NOT_CHANGED = 'You asked me to leave that as it is, so I did. Nothing changed.';
export const QUESTION_NEEDS_LIVE = 'Answering questions needs the live assistant, which is not connected right now. Nothing changed.';

export function replayEdit(design: Design, request: string, deps: EditDeps): Edit {
  const refused = refusePerson(design, request);
  if (refused) return refused;
  // Only an affirmative request changes the Design. A "don't" or a question leaves it alone.
  if (NEGATED.test(request)) return { design, message: NOT_CHANGED };
  if (QUESTION.test(request)) return { design, message: QUESTION_NEEDS_LIVE };
  const steps = [renameMode, moveLogo, letterHeight, pinTile, swapTile, permission, dropFromMode, addToMode];
  for (const step of steps) {
    const hit = step(design, request);
    if (hit) return hit;
  }
  return namedFix(design, request, deps) ?? { design, message: NEEDS_LIVE };
}
