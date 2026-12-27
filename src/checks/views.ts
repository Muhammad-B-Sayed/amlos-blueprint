// Shared lookups for the Checks and the fixes: which camera Views each Scene shows,
// the framing each camera holds for a Scene, and the crop each View takes in that framing.
import { CROP_MARGIN } from '../contract';
import type { Camera, Design, Framing, Source, Target } from '../contract';
import { aimPoint, distanceFt, targetRectPx, zoomToFrame, CR_N300 } from '../optics';
import type { Mount, PixelRect, PointFt } from '../optics';

const RAD = Math.PI / 180;

/** Inches of working area a camera frames around a target, beyond the target itself. The probe moves over about 16 in. */
export const WORK_AREA_IN: Partial<Record<Target['kind'], number>> = { hand: 16 };

/** A camera mounted within half a foot of the ceiling hangs upside down. The contract has no mount field. */
export function mountOf(camera: Camera, design: Design): Mount {
  return camera.zFt >= design.room.ceilingFt - 0.5 ? 'ceiling' : 'upright';
}

/** Source ids a Scene shows: its tiles plus the Views offered by every Mode that uses it. */
export function shownSourceIds(design: Design, sceneId: string): string[] {
  const ids: string[] = [];
  const add = (id: string) => {
    if (!ids.includes(id)) ids.push(id);
  };
  for (const t of design.scenes.find((s) => s.id === sceneId)?.tiles ?? []) add(t.sourceId);
  for (const m of design.modes) if (m.sceneId === sceneId) m.offeredSourceIds.forEach(add);
  return ids;
}

/** Scene ids where a Source is on screen or offered. */
export function scenesShowing(design: Design, sourceId: string): string[] {
  return design.scenes.filter((s) => shownSourceIds(design, s.id).includes(sourceId)).map((s) => s.id);
}

/** What a Scene is called on screen: the label of the Mode that uses it. */
export function sceneName(design: Design, sceneId: string): string {
  return design.modes.find((m) => m.sceneId === sceneId)?.label ?? sceneId;
}

export function framingsFor(camera: Camera, sceneId: string): Framing[] {
  return camera.framings.filter((f) => f.sceneId === sceneId);
}

/** The aim of a framing: the centre of its targets, or null if it frames nothing that exists. */
export function framingAim(design: Design, framing: Framing): PointFt | null {
  const pts = framing.targetIds
    .map((id) => design.room.targets.find((t) => t.id === id))
    .filter((t): t is Target => !!t);
  return pts.length ? aimPoint(pts) : null;
}

/** One camera View in one Scene, with everything resolved that the Checks need. */
export type CropView = {
  source: Source;
  camera: Camera;
  target: Target;
  sceneId: string;
  framing: Framing | null; // null if the camera holds no framing, or more than one, for this Scene
  framingCount: number;
  aim: PointFt | null;
  rect: PixelRect | null; // target rectangle plus CROP_MARGIN, in pixels of the framing
};

/** Every camera Source that resolves to a camera and a target, once per Scene that shows it. */
export function cropViews(design: Design): CropView[] {
  const out: CropView[] = [];
  for (const scene of design.scenes) {
    for (const id of shownSourceIds(design, scene.id)) {
      const source = design.sources.find((s) => s.id === id);
      if (!source || source.block !== 'camera') continue;
      const camera = design.cameras.find((c) => c.id === source.cameraId);
      const target = design.room.targets.find((t) => t.id === source.targetId);
      if (!camera || !target) continue;
      const fs = framingsFor(camera, scene.id);
      const framing = fs.length === 1 ? fs[0] : null;
      const aim = framing ? framingAim(design, framing) : null;
      const rect = framing && aim ? targetRectPx(camera, aim, framing.zoom, target, CROP_MARGIN) : null;
      out.push({ source, camera, target, sceneId: scene.id, framing, framingCount: fs.length, aim, rect });
    }
  }
  return out;
}

/** Highest zoom at which a target plus CROP_MARGIN still fits the frame on both axes. */
export function fitZoom(distance: number, target: Target): number {
  const h = zoomToFrame(distance, target.widthIn, CROP_MARGIN);
  const halfHFt = (target.heightIn * (1 + CROP_MARGIN)) / 12 / 2;
  const v = Math.tan((CR_N300.vfovWideDeg / 2) * RAD) / (halfHFt / distance);
  return Math.min(h, v);
}

/**
 * The zoom a camera uses when it frames one target on its own: wide enough for the target's
 * working area (16 in for a hand), never so tight that the target spills out. 0.1x steps, 1x to 20x.
 */
export function soloZoom(camera: PointFt, target: Target): number {
  const d = distanceFt(camera, target);
  const work = Math.max(target.widthIn, WORK_AREA_IN[target.kind] ?? 0);
  const fit = Math.floor(fitZoom(d, target) * 10) / 10; // never tighter than the target allows
  const z = Math.min(Math.round(zoomToFrame(d, work, CROP_MARGIN) * 10) / 10, fit);
  return Math.min(CR_N300.maxZoom, Math.max(CR_N300.minZoom, z));
}

/** "Probe hand" becomes "probe hand"; "CAD model" stays as it is. */
export function lowerFirst(label: string): string {
  return /^[A-Z][a-z]/.test(label) ? label[0].toLowerCase() + label.slice(1) : label;
}

export const round1 = (n: number) => Math.round(n * 10) / 10;

/** "Camera A" stays a name; "Bench camera" reads as "the bench camera". */
export function camName(camera: Camera): string {
  return /^camera\b/i.test(camera.label) ? camera.label : `the ${lowerFirst(camera.label)}`;
}

export const capital = (text: string) => (text ? text[0].toUpperCase() + text.slice(1) : text);

/**
 * True when a label's main noun is plural, so the verb agrees: "Hands at the bench", "Test charts".
 * The main noun is the last word before "of", "at", "on" or "from": "Shelf of unreleased parts" is singular.
 */
export function isPluralLabel(label: string): boolean {
  const head = label.split(/\s+(?:of|at|on|from|in)\s+/i)[0].trim().split(/\s+/);
  return /[^s]s$/i.test(head[head.length - 1] ?? '');
}
