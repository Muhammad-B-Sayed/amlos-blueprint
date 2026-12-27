// Fixes for failed Checks. Plain code, no model. proposeFixes returns two fixes for each failed
// Check, and each fix returns a new Design without touching the one it was given.
import { CROP_MARGIN } from '../contract';
import type { Camera, CheckResult, Design, Fix, ProposeFixes, Target } from '../contract';
import { fixtureFor } from '../fixtures';
import { IDS as ULTRASOUND } from '../fixtures/ultrasound-lab';
import { CR_N300, boxTouchesRect, clampRectToFrame, projectPx, rectInsideFrame, targetRectPx } from '../optics';
import { runChecks } from '../checks';
import { camName, capital, cropViews, framingAim, lowerFirst, round1, sceneName, scenesShowing, shownSourceIds, soloZoom } from '../checks/views';

const clone = <T>(v: T): T => structuredClone(v);

// ---------- framing helpers ----------

/** Targets of the Views a camera gives in a Scene, in order, without repeats. */
function viewTargets(design: Design, cameraId: string, sceneId: string): string[] {
  const out: string[] = [];
  for (const id of shownSourceIds(design, sceneId)) {
    const s = design.sources.find((x) => x.id === id);
    if (s?.block === 'camera' && s.cameraId === cameraId && s.targetId && !out.includes(s.targetId)) out.push(s.targetId);
  }
  return out;
}

/** Highest zoom, in 0.1 steps, at which every target's crop fits the frame. 1 if none does. */
function fitAllZoom(design: Design, camera: Camera, targetIds: string[]): number {
  const targets = targetIds.map((id) => design.room.targets.find((t) => t.id === id)).filter((t): t is Target => !!t);
  if (targets.length === 0) return 1;
  if (targets.length === 1) return soloZoom(camera, targets[0]);
  const aim = framingAim(design, { sceneId: '', targetIds, zoom: 1 })!;
  for (let z: number = CR_N300.maxZoom; z >= CR_N300.minZoom; z = round1(z - 0.1)) {
    const fits = targets.every((t) => {
      const r = targetRectPx(camera, aim, z, t, CROP_MARGIN);
      return r !== null && rectInsideFrame(r);
    });
    if (fits) return z;
  }
  return 1;
}

/** Gives a camera exactly one framing in a Scene, aimed at the targets of its Views there. */
function refitFraming(design: Design, cameraId: string, sceneId: string): void {
  const camera = design.cameras.find((c) => c.id === cameraId);
  if (!camera) return;
  const targetIds = viewTargets(design, cameraId, sceneId);
  const framing = { sceneId, targetIds, zoom: targetIds.length ? fitAllZoom(design, camera, targetIds) : 1 };
  const at = camera.framings.findIndex((f) => f.sceneId === sceneId);
  const others = camera.framings.filter((f) => f.sceneId !== sceneId);
  if (at < 0) others.push(framing);
  else others.splice(at, 0, framing); // keeps the Scene's place in the list
  camera.framings = others;
}

/**
 * Takes Views from their camera and gives them to another one. The new camera refits its
 * framing in each Scene that shows them. The old camera stops framing a target no View of its
 * own needs, and keeps its zoom, so its other Views stay as they were.
 */
function moveViews(design: Design, sourceIds: string[], cameraId: string): Design {
  const next = clone(design);
  const scenes = new Set<string>();
  const oldCams = new Set<string>();
  for (const id of sourceIds) {
    const s = next.sources.find((x) => x.id === id);
    if (!s || s.block !== 'camera') continue;
    if (s.cameraId) oldCams.add(s.cameraId);
    s.cameraId = cameraId;
    scenesShowing(next, id).forEach((sc) => scenes.add(sc));
  }
  for (const sceneId of scenes) {
    refitFraming(next, cameraId, sceneId);
    for (const camId of oldCams) {
      if (camId === cameraId) continue;
      const cam = next.cameras.find((c) => c.id === camId);
      const f = cam?.framings.find((fr) => fr.sceneId === sceneId);
      if (!f) continue;
      const needed = viewTargets(next, camId, sceneId);
      f.targetIds = f.targetIds.filter((t) => needed.includes(t));
    }
  }
  return next;
}

/** The next free camera id and label: cam-c and Camera C after A and B. */
function nextCamera(design: Design): { id: string; label: string } {
  for (let i = 0; i < 26; i++) {
    const letter = String.fromCharCode(65 + i);
    const id = `cam-${letter.toLowerCase()}`;
    if (!design.cameras.some((c) => c.id === id || c.label === `Camera ${letter}`)) return { id, label: `Camera ${letter}` };
  }
  return { id: `cam-${design.cameras.length + 1}`, label: `Camera ${design.cameras.length + 1}` };
}

type Placement = 'overhead' | 'facing';

/** Where a new camera goes: on the ceiling above the target, or 8 ft in front of it toward the room centre. */
function placeFor(design: Design, target: Target, placement: Placement) {
  const { widthFt, depthFt, ceilingFt } = design.room;
  const inside = (v: number, max: number) => Math.min(max - 0.5, Math.max(0.5, v));
  if (placement === 'overhead') return { xFt: inside(target.xFt, widthFt), yFt: inside(target.yFt, depthFt), zFt: ceilingFt - 0.5 };
  const dx = widthFt / 2 - target.xFt;
  const dy = depthFt / 2 - target.yFt;
  const len = Math.hypot(dx, dy) || 1;
  return {
    xFt: round1(inside(target.xFt + (dx / len) * 8, widthFt)),
    yFt: round1(inside(target.yFt + (dy / len) * 8, depthFt)),
    zFt: round1(Math.min(ceilingFt - 0.5, target.zFt + 1)),
  };
}

function addCamera(design: Design, sourceIds: string[], target: Target, placement: Placement): Design {
  const next = clone(design);
  const { id, label } = nextCamera(next);
  next.cameras.push({
    id,
    label,
    model: 'CR-N300',
    ...placeFor(next, target, placement),
    framings: next.scenes.map((s) => ({ sceneId: s.id, targetIds: [], zoom: 1 })),
  });
  return moveViews(next, sourceIds, id);
}

// ---------- scoring a candidate ----------

const failCount = (d: Design) => runChecks(d).filter((r) => r.status === 'fail').length;
const resultFor = (d: Design, checkId: CheckResult['checkId'], subjectId: string) =>
  runChecks(d).find((r) => r.checkId === checkId && r.subjectId === subjectId);

/** The other camera that best takes these Views: fewest fails afterwards, then most pixels on the subject. */
function bestOtherCamera(design: Design, sourceIds: string[], checkId: CheckResult['checkId']): Camera | null {
  const current = new Set(sourceIds.map((id) => design.sources.find((s) => s.id === id)?.cameraId));
  let best: { cam: Camera; fails: number; px: number } | null = null;
  for (const cam of design.cameras) {
    if (current.has(cam.id)) continue;
    const d = moveViews(design, sourceIds, cam.id);
    const fails = failCount(d);
    const px = resultFor(d, checkId, sourceIds[0])?.numbers.pixels ?? 0;
    if (!best || fails < best.fails || (fails === best.fails && px > best.px)) best = { cam, fails, px };
  }
  return best?.cam ?? null;
}

// ---------- fix ids ----------

/**
 * The end of a fix id, so two failed Checks that get the same kind of fix never share an id.
 * The ultrasound probe hand keeps its short ids (fix-zoom-b-hand, fix-overhead-camera), which
 * tests, the store and saved agent replies use.
 */
function idTail(failed: CheckResult): string {
  if (failed.checkId === 'crop-sharpness' && failed.subjectId === ULTRASOUND.srcHand) return '';
  return `-${failed.checkId}-${failed.subjectId}`;
}

// ---------- fixes per Check ----------

const shortCam = (cam: Camera) => cam.id.replace(/^cam-/, '');
const targetName = (t: Target) => (t.kind === 'hand' ? 'the hand' : `the ${lowerFirst(t.label)}`);

function zoomFix(design: Design, sourceId: string, target: Target, failed: CheckResult): Fix | null {
  const cam = bestOtherCamera(design, [sourceId], failed.checkId);
  if (!cam) return null;
  const after = moveViews(design, [sourceId], cam.id);
  const zooms = scenesShowing(after, sourceId)
    .map((sc) => after.cameras.find((c) => c.id === cam.id)?.framings.find((f) => f.sceneId === sc))
    .filter((f) => !!f)
    .map((f) => `${round1(f!.zoom)}x in ${sceneName(after, f!.sceneId)}`);
  return {
    id: `fix-zoom-${shortCam(cam)}-${target.kind}${idTail(failed)}`,
    label: `Zoom ${camName(cam)} on ${targetName(target)}`,
    cost: `No new equipment. ${capital(camName(cam))} zooms to ${zooms.join(' and ')}.`,
    apply: (d) => moveViews(d, [sourceId], cam.id),
  };
}

function cameraFix(design: Design, sourceIds: string[], target: Target, failed: CheckResult): Fix {
  const overhead = target.kind === 'hand' || target.kind === 'object';
  const placement: Placement = overhead ? 'overhead' : 'facing';
  const { label } = nextCamera(design);
  return overhead
    ? {
        id: `fix-overhead-camera${idTail(failed)}`,
        label: 'Add an overhead camera',
        cost: `One more camera. ${label} hangs from the ceiling above ${targetName(target)}.`,
        apply: (d) => addCamera(d, sourceIds, target, placement),
      }
    : {
        id: `fix-facing-camera-${target.id}${idTail(failed)}`,
        label: `Add a camera facing ${targetName(target)}`,
        cost: `One more camera. ${label} stands about 8 ft from ${targetName(target)}.`,
        apply: (d) => addCamera(d, sourceIds, target, placement),
      };
}

function sharpnessFixes(design: Design, failed: CheckResult): Fix[] {
  const source = design.sources.find((s) => s.id === failed.subjectId);
  const target = design.room.targets.find((t) => t.id === source?.targetId);
  if (!source || !target) return [];
  const add = cameraFix(design, [source.id], target, failed);
  const zoom = zoomFix(design, source.id, target, failed);
  if (zoom) return [zoom, add];
  // No other camera: offer both ways of adding one.
  const other = add.id.startsWith('fix-overhead-camera')
    ? cameraFix(design, [source.id], { ...target, kind: 'board' }, failed)
    : cameraFix(design, [source.id], { ...target, kind: 'object' }, failed);
  return [add, other];
}

function legibilityFixes(design: Design, failed: CheckResult): Fix[] {
  const source = design.sources.find((s) => s.id === failed.subjectId);
  const target = design.room.targets.find((t) => t.id === source?.targetId);
  if (!source || !target) return [];
  const neededIn = failed.numbers.neededTextHeightIn ?? 2;
  const larger: Fix = {
    id: `fix-write-larger-${source.id}`,
    label: `Write ${neededIn}-inch letters on the ${lowerFirst(target.label)}`,
    cost: 'No new equipment. Whoever writes on it uses larger letters.',
    apply: (d) => {
      const next = clone(d);
      const t = next.room.targets.find((x) => x.id === target.id);
      if (t) t.textHeightIn = neededIn;
      return next;
    },
  };
  const zoom = zoomFix(design, source.id, target, failed);
  const zoomHelps = zoom && (resultFor(zoom.apply(design), 'legibility', source.id)?.numbers.pixels ?? 0) > (failed.numbers.pixels ?? 0);
  return [zoomHelps ? zoom! : cameraFix(design, [source.id], target, failed), larger];
}

/** The crops of one View that show a Keep-out area, with what the trim needs. */
function touchingViews(design: Design, sourceId: string) {
  return cropViews(design).filter(
    (v) =>
      v.source.id === sourceId &&
      v.framing &&
      v.aim &&
      v.rect &&
      design.room.keepOut.some((k) => boxTouchesRect(v.camera, v.aim!, v.framing!.zoom, k, clampRectToFrame(v.rect!))),
  );
}

/**
 * Trims a View's target, in 3-inch steps, from the side where the Keep-out area shows,
 * keeping the far edge where it is. A crop is its target plus the margin, so this trims the crop.
 */
function trimView(design: Design, sourceId: string): Design {
  const next = clone(design);
  const source = next.sources.find((s) => s.id === sourceId);
  const target = next.room.targets.find((t) => t.id === source?.targetId);
  if (!source || !target) return next;
  const start = touchingViews(next, sourceId)[0];
  if (!start) return next;
  const { camera, aim } = start;
  const zoom = start.framing!.zoom;
  // Which way the Keep-out area lies in the picture, and the room direction that is "right" in it.
  const centre = projectPx(camera, aim!, zoom, target);
  const ko = next.room.keepOut.find((k) => boxTouchesRect(camera, aim!, zoom, k, clampRectToFrame(start.rect!)))!;
  const koPx = projectPx(camera, aim!, zoom, { xFt: ko.xFt + ko.widthFt / 2, yFt: ko.yFt + ko.depthFt / 2, zFt: ko.heightFt / 2 });
  const side = koPx && centre && koPx.x < centre.x ? -1 : 1;
  const fx = aim!.xFt - camera.xFt;
  const fy = aim!.yFt - camera.yFt;
  const fl = Math.hypot(fx, fy) || 1;
  const right = { x: -fy / fl, y: fx / fl }; // plan direction that moves a point right in the picture (up × forward)
  const minWidth = target.widthIn * 0.25;
  for (let i = 0; i < 200 && touchingViews(next, sourceId).length; i++) {
    if (target.widthIn - 3 < minWidth) {
      target.heightIn = Math.max(6, target.heightIn - 3); // last resort: also trim the height
      if (target.heightIn <= 6) break;
      continue;
    }
    target.widthIn -= 3;
    const shiftFt = (-side * 1.5) / 12; // move the centre half a step away from the Keep-out area
    target.xFt += right.x * shiftFt;
    target.yFt += right.y * shiftFt;
  }
  target.xFt = Math.round(target.xFt * 100) / 100;
  target.yFt = Math.round(target.yFt * 100) / 100;
  return next;
}

/** Stops offering a View in every Mode, and takes it off any Scene tile, filled by another offered View where one is free. */
function dropView(design: Design, sourceId: string): Design {
  const next = clone(design);
  for (const m of next.modes) m.offeredSourceIds = m.offeredSourceIds.filter((id) => id !== sourceId);
  for (const scene of next.scenes) {
    if (!scene.tiles.some((t) => t.sourceId === sourceId)) continue;
    const offered = next.modes.filter((m) => m.sceneId === scene.id).flatMap((m) => m.offeredSourceIds);
    const tiles: typeof scene.tiles = [];
    for (const t of scene.tiles) {
      if (t.sourceId !== sourceId) {
        tiles.push(t);
        continue;
      }
      const spare = offered.find((id) => !scene.tiles.some((x) => x.sourceId === id) && !tiles.some((x) => x.sourceId === id));
      if (spare) tiles.push({ sourceId: spare, pinned: t.pinned });
    }
    scene.tiles = tiles;
  }
  return next;
}

function keepOutFixes(design: Design, failed: CheckResult): Fix[] {
  const source = design.sources.find((s) => s.id === failed.subjectId);
  if (!source) return [];
  const view = `the ${lowerFirst(source.label)} View`;
  const areas = design.room.keepOut
    .filter((k) => touchingViews(design, source.id).some((v) => boxTouchesRect(v.camera, v.aim!, v.framing!.zoom, k, clampRectToFrame(v.rect!))))
    .map((k) => lowerFirst(k.label));
  const modes = design.modes.filter((m) => m.offeredSourceIds.includes(source.id) || shownSourceIds(design, m.sceneId).includes(source.id));
  const inModes = modes.length === 1 ? ` in ${modes[0].label}` : '';
  return [
    {
      id: `fix-trim-${source.id}`,
      label: `Trim ${view} short of the ${areas.join(' and ') || 'Keep-out area'}`,
      cost: `No new equipment. ${view[0].toUpperCase() + view.slice(1)} shows a little less of the room.`,
      apply: (d) => trimView(d, source.id),
    },
    {
      id: `fix-drop-${source.id}`,
      label: `Stop offering ${view}${inModes}`,
      cost: `No new equipment. Viewers can no longer pick ${view}${inModes}.`,
      apply: (d) => dropView(d, source.id),
    },
  ];
}

/** Views a camera gives in the Scenes where its framing fails, for moving them elsewhere. */
function viewsOfCamera(design: Design, cameraId: string): string[] {
  return design.sources.filter((s) => s.block === 'camera' && s.cameraId === cameraId && scenesShowing(design, s.id).length).map((s) => s.id);
}

function cameraLevelFixes(design: Design, failed: CheckResult): Fix[] {
  const camera = design.cameras.find((c) => c.id === failed.subjectId);
  if (!camera) return [];
  const refit: Fix = {
    id: `fix-refit${idTail(failed)}`,
    label: `Refit ${camName(camera)}'s framings`,
    cost: `No new equipment. ${capital(camName(camera))} holds one framing per Mode, zoomed so every View fits.`,
    apply: (d) => {
      const next = clone(d);
      for (const s of next.scenes) refitFraming(next, camera.id, s.id);
      return next;
    },
  };
  const views = viewsOfCamera(design, camera.id);
  const firstTarget = design.room.targets.find((t) => t.id === design.sources.find((s) => s.id === views[0])?.targetId);
  const other = views.length ? bestOtherCamera(design, views, failed.checkId) : null;
  const move: Fix | null = other
    ? {
        id: `fix-move-to-${other.id}${idTail(failed)}`,
        label: `Give ${camName(camera)}'s Views to ${camName(other)}`,
        cost: `No new equipment. ${capital(camName(other))} refits its framings.`,
        // The camera that gave its Views away stops framing anything left over from before.
        apply: (d) => {
          const next = moveViews(d, views, other.id);
          for (const s of next.scenes) refitFraming(next, camera.id, s.id);
          return next;
        },
      }
    : null;
  // A camera that cannot turn far enough goes to the ceiling above what it films. Same camera, new mount.
  const remount: Fix | null =
    failed.checkId === 'reach' && firstTarget
      ? {
          id: `fix-remount-${camera.id}${idTail(failed)}`,
          label: `Move ${camName(camera)} above ${targetName(firstTarget)}`,
          cost: `No new equipment. ${capital(camName(camera))} hangs from the ceiling above ${targetName(firstTarget)}.`,
          apply: (d) => {
            const next = clone(d);
            const cam = next.cameras.find((c) => c.id === camera.id);
            if (cam) Object.assign(cam, placeFor(next, firstTarget, 'overhead'));
            for (const s of next.scenes) refitFraming(next, camera.id, s.id);
            return next;
          },
        }
      : null;
  const add: Fix | null = firstTarget ? cameraFix(design, views, firstTarget, failed) : null;
  const wide: Fix = { ...refit, id: `${refit.id}-wide`, label: `Zoom ${camName(camera)} out to 1x`, apply: (d) => {
    const next = clone(d);
    for (const f of next.cameras.find((c) => c.id === camera.id)?.framings ?? []) f.zoom = 1;
    return next;
  } };
  // Offer the two fixes that leave the fewest failed Checks, and only fixes that clear this one
  // when any does. A refit cannot help a camera that would have to tilt past its limit, and
  // handing its Views to another camera is no fix if that camera then fails instead.
  const candidates = [refit, move, remount, add, wide].filter((f): f is Fix => f !== null);
  const scored = candidates.map((fix, i) => ({ fix, i, clears: clears(design, failed, fix), fails: failsAfter(design, fix) }));
  const pool = scored.some((c) => c.clears) ? scored.filter((c) => c.clears) : scored;
  return pool.sort((a, b) => a.fails - b.fails || a.i - b.i).slice(0, 2).map((c) => c.fix);
}

const failsAfter = (design: Design, fix: Fix): number => {
  try {
    return failCount(fix.apply(design));
  } catch {
    return Number.MAX_SAFE_INTEGER;
  }
};

/** True when the fix leaves this Check no longer failing for this subject. */
function clears(design: Design, failed: CheckResult, fix: Fix): boolean {
  try {
    return resultFor(fix.apply(design), failed.checkId, failed.subjectId)?.status !== 'fail';
  } catch {
    return false;
  }
}

/** Drops every name that points at nothing, and keeps at most four tiles per Scene (Pinned first). */
function removeBroken(design: Design): Design {
  const next = clone(design);
  const ids = (l: { id: string }[]) => new Set(l.map((x) => x.id));
  const cams = ids(next.cameras);
  const targets = ids(next.room.targets);
  next.sources = next.sources.filter((s) => s.block !== 'camera' || (s.cameraId && cams.has(s.cameraId) && s.targetId && targets.has(s.targetId)));
  for (const s of next.sources) if (s.block !== 'camera' && s.targetId && !targets.has(s.targetId)) delete s.targetId;
  const sources = ids(next.sources);
  const scenes = ids(next.scenes);
  const roles = ids(next.roles);
  for (const sc of next.scenes) {
    const kept = sc.tiles.filter((t) => sources.has(t.sourceId));
    sc.tiles = [...kept.filter((t) => t.pinned), ...kept.filter((t) => !t.pinned)].slice(0, 4);
  }
  for (const m of next.modes) {
    if (!scenes.has(m.sceneId) && next.scenes[0]) m.sceneId = next.scenes[0].id;
    m.offeredSourceIds = m.offeredSourceIds.filter((id) => sources.has(id));
    m.permission = Object.fromEntries(Object.entries(m.permission).filter(([r]) => roles.has(r)));
  }
  for (const c of next.cameras) {
    c.framings = c.framings.filter((f) => scenes.has(f.sceneId));
    for (const f of c.framings) f.targetIds = f.targetIds.filter((t) => targets.has(t));
  }
  return next;
}

function referenceFixes(design: Design): Fix[] {
  return [
    { id: 'fix-remove-broken', label: 'Remove what points at nothing', cost: 'Tiles or Views with a missing Source are dropped. Scenes keep four tiles at most.', apply: removeBroken },
    {
      id: 'fix-start-from-template',
      label: 'Go back to the ready Design for this template',
      cost: 'Your changes since the template are lost. The brand stays.',
      apply: (d) => ({ ...fixtureFor(d.template), brand: clone(d.brand), version: d.version }),
    },
  ];
}

export const proposeFixes: ProposeFixes = (design, failed) => {
  if (failed.status === 'pass') return [];
  try {
    switch (failed.checkId) {
      case 'crop-sharpness':
        return sharpnessFixes(design, failed);
      case 'legibility':
        return legibilityFixes(design, failed);
      case 'keep-out':
        return keepOutFixes(design, failed);
      case 'reach':
      case 'one-framing':
        return cameraLevelFixes(design, failed);
      case 'references':
        return referenceFixes(design);
    }
  } catch {
    return referenceFixes(design);
  }
  return [];
};
