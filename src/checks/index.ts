// The six Checks. Plain code and camera math, no model. Same Design in, same results out.
// One result per subject: the Design for references, each camera for reach and one-framing,
// each camera View for crop-sharpness and keep-out, each board View for legibility.
import type { Camera, CheckId, CheckResult, Design, RunChecks } from '../contract';
import {
  FULL_FRAME,
  boxInFrame,
  boxTouchesRect,
  clampRectToFrame,
  distanceFt,
  frameWidthFt,
  hfovAtZoom,
  letterPixels,
  reach,
  rectInsideFrame,
  targetPixels,
  CR_N300,
} from '../optics';
import type { PixelRect } from '../optics';
import { camName, capital, cropViews, framingAim, isPluralLabel, lowerFirst, mountOf, round1, sceneName } from './views';
import type { CropView } from './views';

export { cropViews, soloZoom, fitZoom, mountOf, shownSourceIds, scenesShowing, sceneName, framingAim } from './views';

/** Crop sharpness: pass at 960 pixels across the target, warn from 480, fail below. */
export const SHARP = { pass: 960, warn: 480 };
/** Legibility: pass at 20 pixels of letter height, warn from 12, fail below. */
export const LEGIBLE = { pass: 20, warn: 12 };
export const DEFAULT_TEXT_IN = 1.5;

const STATUS_RANK = { pass: 0, warn: 1, fail: 2 } as const;
const worse = (a: CheckResult, b: CheckResult) => (STATUS_RANK[b.status] > STATUS_RANK[a.status] ? b : a);

/** Runs one Check and turns a thrown error into a failed result, so a broken Design never crashes the app. */
function safe(checkId: CheckId, subjectId: string, run: () => CheckResult | null): CheckResult | null {
  try {
    return run();
  } catch (e) {
    return { checkId, status: 'fail', subjectId, message: `This Check could not run: ${(e as Error).message}.`, numbers: {} };
  }
}

// ---------- references ----------

export function checkReferences(design: Design): CheckResult {
  const problems: string[] = [];
  const has = (list: { id: string }[], id: string | undefined) => !!id && list.some((x) => x.id === id);
  const dupes = (kind: string, list: { id: string }[]) => {
    const seen = new Set<string>();
    for (const x of list) {
      if (seen.has(x.id)) problems.push(`Two ${kind} share the name ${x.id}.`);
      seen.add(x.id);
    }
  };
  dupes('cameras', design.cameras);
  dupes('Sources', design.sources);
  dupes('Scenes', design.scenes);
  dupes('Modes', design.modes);
  dupes('Roles', design.roles);
  dupes('targets', design.room.targets);

  let overFour = 0;
  for (const scene of design.scenes) {
    if (scene.tiles.length > 4) {
      overFour++;
      problems.push(`The ${sceneName(design, scene.id)} Scene has ${scene.tiles.length} tiles. The most is four.`);
    }
    for (const t of scene.tiles)
      if (!has(design.sources, t.sourceId)) problems.push(`The ${sceneName(design, scene.id)} Scene shows a Source that does not exist: ${t.sourceId}.`);
  }
  for (const m of design.modes) {
    if (!has(design.scenes, m.sceneId)) problems.push(`The ${m.label} Mode uses a Scene that does not exist: ${m.sceneId}.`);
    for (const id of m.offeredSourceIds)
      if (!has(design.sources, id)) problems.push(`The ${m.label} Mode offers a View that does not exist: ${id}.`);
    for (const id of Object.keys(m.permission))
      if (!has(design.roles, id)) problems.push(`The ${m.label} Mode sets a Permission level for a Role that does not exist: ${id}.`);
  }
  for (const s of design.sources) {
    if (s.block === 'camera') {
      if (!has(design.cameras, s.cameraId)) problems.push(`The ${s.label} Source needs a camera that exists.`);
      if (!has(design.room.targets, s.targetId)) problems.push(`The ${s.label} Source needs a target that exists.`);
    } else if (s.targetId && !has(design.room.targets, s.targetId)) {
      problems.push(`The ${s.label} Source points at a target that does not exist: ${s.targetId}.`);
    }
  }
  for (const c of design.cameras)
    for (const f of c.framings) {
      if (!has(design.scenes, f.sceneId)) problems.push(`${c.label} has a framing for a Scene that does not exist: ${f.sceneId}.`);
      for (const id of f.targetIds)
        if (!has(design.room.targets, id)) problems.push(`${c.label} frames a target that does not exist: ${id}.`);
    }

  const numbers = { problems: problems.length, scenesOverFour: overFour };
  if (problems.length === 0)
    return { checkId: 'references', status: 'pass', subjectId: design.id, message: 'Every name in the Design points to something real, and no Mode shows more than four tiles.', numbers };
  const shown = problems.slice(0, 3).join(' ');
  const more = problems.length > 3 ? ` ${problems.length - 3} more like this.` : '';
  return { checkId: 'references', status: 'fail', subjectId: design.id, message: shown + more, numbers };
}

// ---------- reach ----------

export function checkReach(design: Design, camera: Camera): CheckResult {
  let worst: CheckResult | null = null;
  for (const f of camera.framings) {
    const aim = framingAim(design, f);
    if (!aim) continue;
    const r = reach(camera, aim, f.zoom, design.room, mountOf(camera, design));
    const numbers = { pan: round1(r.pan), tilt: round1(r.tilt), zoom: round1(r.zoom) };
    const where = `in ${sceneName(design, f.sceneId)}`;
    const why: string[] = [];
    if (!r.panOk) why.push(`it would turn ${Math.abs(Math.round(r.pan))} degrees, past ${CR_N300.panMaxDeg}`);
    if (!r.tiltOk) why.push(`it would tilt ${Math.round(r.tilt)} degrees, outside ${CR_N300.tiltMinDeg} to +${CR_N300.tiltMaxDeg}`);
    if (!r.zoomOk) why.push(`zoom ${round1(r.zoom)}x is outside 1x to 20x`);
    const res: CheckResult = r.ok
      ? { checkId: 'reach', status: 'pass', subjectId: camera.id, message: `${capital(camName(camera))} can turn and zoom to everything it frames.`, numbers }
      : { checkId: 'reach', status: 'fail', subjectId: camera.id, message: `${capital(camName(camera))} cannot reach what it frames ${where}: ${why.join(', and ')}.`, numbers };
    worst = worst ? worse(worst, res) : res;
  }
  return (
    worst ?? { checkId: 'reach', status: 'pass', subjectId: camera.id, message: `${capital(camName(camera))} frames nothing yet.`, numbers: {} }
  );
}

// ---------- one-framing ----------

function overflowPx(rect: PixelRect): number {
  return Math.max(0, -rect.left, -rect.top, rect.right - FULL_FRAME.right, rect.bottom - FULL_FRAME.bottom);
}

export function checkOneFraming(design: Design, camera: Camera, views: CropView[]): CheckResult {
  const mine = views.filter((v) => v.camera.id === camera.id);
  for (const scene of design.scenes) {
    const n = camera.framings.filter((f) => f.sceneId === scene.id).length;
    if (n > 1)
      return {
        checkId: 'one-framing',
        status: 'fail',
        subjectId: camera.id,
        message: `${capital(camName(camera))} has ${n} framings in ${sceneName(design, scene.id)}. A camera holds one framing per Mode.`,
        numbers: { framings: n },
      };
  }
  for (const v of mine) {
    const where = sceneName(design, v.sceneId);
    if (v.framingCount === 0)
      return {
        checkId: 'one-framing',
        status: 'fail',
        subjectId: camera.id,
        message: `${capital(camName(camera))} has no framing in ${where}, so it cannot give the ${lowerFirst(v.source.label)} View.`,
        numbers: { framings: 0 },
      };
    if (!v.aim)
      return {
        checkId: 'one-framing',
        status: 'fail',
        subjectId: camera.id,
        message: `${capital(camName(camera))} is not aimed at anything in ${where}, so the ${lowerFirst(v.source.label)} View has nothing to show.`,
        numbers: { framings: 1 },
      };
    if (!v.rect)
      return {
        checkId: 'one-framing',
        status: 'fail',
        subjectId: camera.id,
        message: `The ${lowerFirst(v.source.label)} ${isPluralLabel(v.source.label) ? 'are' : 'is'} behind ${camName(camera)} in ${where}.`,
        numbers: {},
      };
    if (!rectInsideFrame(v.rect)) {
      const over = Math.round(overflowPx(v.rect));
      return {
        checkId: 'one-framing',
        status: 'fail',
        subjectId: camera.id,
        message: `The ${lowerFirst(v.source.label)} View does not fit in ${camName(camera)}'s framing in ${where}. It runs ${over} pixels past the edge.`,
        numbers: { overflowPx: over, zoom: round1(v.framing!.zoom) },
      };
    }
  }
  const scenes = new Set(mine.map((v) => v.sceneId)).size;
  return {
    checkId: 'one-framing',
    status: 'pass',
    subjectId: camera.id,
    message: mine.length
      ? `Every View from ${camName(camera)} fits in the one framing it holds in each Mode.`
      : `${capital(camName(camera))} gives no View yet.`,
    numbers: { views: mine.length, scenes },
  };
}

// ---------- crop-sharpness ----------

function sharpnessFor(design: Design, v: CropView): CheckResult | null {
  if (!v.framing || !(v.framing.zoom > 0)) return null;
  const zoom = v.framing.zoom;
  const d = distanceFt(v.camera, v.target);
  const pixels = Math.round(targetPixels(v.camera, zoom, v.target));
  const numbers = { pixels, needed: SHARP.pass, distanceFt: round1(d), frameWidthFt: round1(frameWidthFt(d, hfovAtZoom(zoom))), zoom: round1(zoom) };
  const what = `The ${lowerFirst(v.source.label)} from ${camName(v.camera)} ${isPluralLabel(v.source.label) ? 'are' : 'is'}`;
  const at = zoom === 1 ? '' : ` at ${round1(zoom)}x zoom`;
  if (pixels >= SHARP.pass)
    return { checkId: 'crop-sharpness', status: 'pass', subjectId: v.source.id, message: `${what} ${pixels} pixels wide${at}. A tile needs ${SHARP.pass}.`, numbers };
  const status = pixels >= SHARP.warn ? 'warn' : 'fail';
  const tail = status === 'warn' ? ' It will look soft on a large tile.' : '';
  return {
    checkId: 'crop-sharpness',
    status,
    subjectId: v.source.id,
    message: `${what} ${pixels} pixels wide${at}. A tile needs ${SHARP.pass}.${tail}`,
    numbers,
  };
}

// ---------- legibility ----------

function legibilityFor(design: Design, v: CropView): CheckResult | null {
  if (v.target.kind !== 'board' && v.source.kind !== 'board') return null;
  if (!v.framing || !(v.framing.zoom > 0)) return null;
  const zoom = v.framing.zoom;
  const textIn = v.target.textHeightIn ?? DEFAULT_TEXT_IN;
  const pixels = Math.round(letterPixels(v.camera, zoom, v.target, textIn));
  const numbers = { pixels, needed: LEGIBLE.pass, distanceFt: round1(distanceFt(v.camera, v.target)), textHeightIn: textIn, zoom: round1(zoom) };
  const what = `Writing on the ${lowerFirst(v.source.label)} from ${camName(v.camera)}`;
  const where = design.scenes.length > 1 ? ` in ${sceneName(design, v.sceneId)}` : '';
  if (pixels >= LEGIBLE.pass)
    return { checkId: 'legibility', status: 'pass', subjectId: v.source.id, message: `${what} is ${pixels} pixels tall${where}. ${LEGIBLE.pass} pixels reads well.`, numbers };
  // Smallest writing, in half inches, that would reach the pass line.
  const neededIn = Math.ceil(((textIn * LEGIBLE.pass) / Math.max(pixels, 0.1)) * 2) / 2;
  const status = pixels >= LEGIBLE.warn ? 'warn' : 'fail';
  return {
    checkId: 'legibility',
    status,
    subjectId: v.source.id,
    message: `${what} is ${pixels} pixels tall${where}. Letters ${neededIn} inches or taller would read well.`,
    numbers: { ...numbers, neededTextHeightIn: neededIn },
  };
}

// ---------- keep-out ----------

function keepOutFor(design: Design, v: CropView): CheckResult | null {
  if (!v.framing || !v.aim || !v.rect || !(v.framing.zoom > 0)) return null;
  const visible = clampRectToFrame(v.rect);
  const view = `the ${lowerFirst(v.source.label)} View`;
  const shows = design.room.keepOut.filter((k) => boxTouchesRect(v.camera, v.aim!, v.framing!.zoom, k, visible));
  if (shows.length)
    return {
      checkId: 'keep-out',
      status: 'fail',
      subjectId: v.source.id,
      message: `The ${shows.map((k) => lowerFirst(k.label)).join(' and ')} ${shows.length > 1 || isPluralLabel(shows[0].label) ? 'show' : 'shows'} in ${view} from ${camName(v.camera)} in ${sceneName(design, v.sceneId)}. A Keep-out area must never appear in a View.`,
      numbers: { areas: shows.length },
    };
  const inFrame = design.room.keepOut.filter((k) => boxInFrame(v.camera, v.aim!, v.framing!.zoom, k) !== 'none');
  return {
    checkId: 'keep-out',
    status: 'pass',
    subjectId: v.source.id,
    message: inFrame.length && v.target.kind === 'room'
      ? `The ${inFrame.map((k) => lowerFirst(k.label)).join(' and ')} ${inFrame.length > 1 || isPluralLabel(inFrame[0].label) ? 'are' : 'is'} in ${camName(v.camera)}'s picture but trimmed out of ${view}.`
      : `No Keep-out area shows in ${view}.`,
    numbers: { areas: 0, inFrame: inFrame.length },
  };
}

/** One result per Source: the worst across every Scene that shows it. */
function perSource(views: CropView[], fn: (v: CropView) => CheckResult | null, checkId: CheckId): CheckResult[] {
  const bySource = new Map<string, CheckResult>();
  for (const v of views) {
    const r = safe(checkId, v.source.id, () => fn(v));
    if (!r) continue;
    const prev = bySource.get(v.source.id);
    bySource.set(v.source.id, prev ? worse(prev, r) : r);
  }
  return [...bySource.values()];
}

export const runChecks: RunChecks = (design) => {
  const results: CheckResult[] = [];
  const push = (r: CheckResult | null) => r && results.push(r);

  push(safe('references', design.id, () => checkReferences(design)));
  let views: CropView[] = [];
  try {
    views = cropViews(design);
  } catch {
    views = [];
  }
  for (const cam of design.cameras) push(safe('reach', cam.id, () => checkReach(design, cam)));
  for (const cam of design.cameras) push(safe('one-framing', cam.id, () => checkOneFraming(design, cam, views)));
  results.push(...perSource(views, (v) => sharpnessFor(design, v), 'crop-sharpness'));
  results.push(...perSource(views, (v) => legibilityFor(design, v), 'legibility'));
  if (design.room.keepOut.length) results.push(...perSource(views, (v) => keepOutFor(design, v), 'keep-out'));
  return results;
};
