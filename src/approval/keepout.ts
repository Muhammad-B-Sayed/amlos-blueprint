// Where a Keep-out area falls, worked out with src/optics: in a camera's own picture, and in a View's crop.
import type { Camera, Design, KeepOutArea } from '../contract';
import { cropViews, framingAim } from '../checks';
import type { CropView } from '../checks/views';
import { boxInFrame, boxTouchesRect, clampRectToFrame } from '../optics';

export type { CropView };

/** Every camera View once per Scene, or none if the Design is too broken to resolve. */
export function safeViews(d: Design): CropView[] {
  try {
    return cropViews(d);
  } catch {
    return [];
  }
}

/** True when a View's crop, inside its camera's framing, takes in part of the Keep-out area. */
export function viewShows(v: CropView, k: KeepOutArea): boolean {
  if (!v.framing || !v.aim || !v.rect || !(v.framing.zoom > 0)) return false;
  return boxTouchesRect(v.camera, v.aim, v.framing.zoom, k, clampRectToFrame(v.rect));
}

/** The Scenes where a Keep-out area is in a camera's own picture, and whether all or part of it is. */
export function inPicture(d: Design, cam: Camera, k: KeepOutArea): { sceneId: string; amount: 'all' | 'part' }[] {
  const out: { sceneId: string; amount: 'all' | 'part' }[] = [];
  for (const f of cam.framings) {
    const aim = framingAim(d, f);
    if (!aim || !(f.zoom > 0)) continue;
    const amount = boxInFrame(cam, aim, f.zoom, k);
    if (amount !== 'none') out.push({ sceneId: f.sceneId, amount });
  }
  return out;
}

/** Height of a standing adult. A Keep-out area lower than this holds seated people only. */
export const STANDING_FT = 6;

/**
 * Views from this camera that would show a person standing or walking in a Keep-out area,
 * though they leave the area itself out. Empty when the area is already standing height.
 */
export function standingViews(views: CropView[], cam: Camera, k: KeepOutArea): CropView[] {
  if (k.heightFt >= STANDING_FT) return [];
  const standing = { ...k, heightFt: STANDING_FT };
  return views.filter((v) => v.camera.id === cam.id && !viewShows(v, k) && viewShows(v, standing));
}
