// Plain helpers for the room control app. No React, so the test can call them on any Design.
import type { Camera, Design, Mode, Permission, Role, Source } from '../../contract';

export const ZOOM_STEP = 0.5;
export const ZOOM_MIN = 1;
export const ZOOM_MAX = 20;

/** "Probe hand" becomes "probe hand" inside a sentence. Leaves labels like "CNC bench" alone. */
function inSentence(label: string): string {
  if (label.length > 1 && label[1] === label[1].toUpperCase() && /[A-Z]/.test(label[1])) return label;
  return label.charAt(0).toLowerCase() + label.slice(1);
}

/** Joins words as "a", "a and b", "a, b and c". */
export function listWords(words: string[]): string {
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/** Simple plural for a Role label, such as Trainee to Trainees. */
export function plural(label: string): string {
  if (/s$/i.test(label)) return label;
  if (/[^aeiou]y$/i.test(label)) return `${label.slice(0, -1)}ies`;
  return `${label}s`;
}

export function framingFor(camera: Camera, mode: Mode | undefined) {
  if (!mode) return undefined;
  return camera.framings.find((f) => f.sceneId === mode.sceneId);
}

/** What the camera frames in this Mode, in words. */
export function framingWords(design: Design, camera: Camera, mode: Mode | undefined): string {
  const framing = framingFor(camera, mode);
  const labels = (framing?.targetIds ?? [])
    .map((id) => design.room.targets.find((t) => t.id === id)?.label)
    .filter((l): l is string => Boolean(l))
    .map(inSentence);
  if (labels.length === 0) return 'Not used in this Mode';
  return `Frames the ${listWords(labels)}`;
}

/** The Sources from this camera that are on screen or offered in this Mode. */
export function viewsFed(design: Design, camera: Camera, mode: Mode | undefined): Source[] {
  if (!mode) return [];
  const scene = design.scenes.find((s) => s.id === mode.sceneId);
  const ids = new Set([...(scene?.tiles.map((t) => t.sourceId) ?? []), ...mode.offeredSourceIds]);
  return design.sources.filter((s) => s.cameraId === camera.id && ids.has(s.id));
}

/**
 * A small still for the camera row: a Source it feeds in this Mode. None when it feeds nothing here,
 * so the row never shows a View that nobody sees in this Mode.
 */
export function stillSource(design: Design, camera: Camera, mode: Mode | undefined): Source | undefined {
  return viewsFed(design, camera, mode)[0];
}

/** Zoom nudge is safe only when the camera frames one target in this Mode. */
export function canNudge(camera: Camera, mode: Mode | undefined): boolean {
  return (framingFor(camera, mode)?.targetIds.length ?? 0) === 1;
}

/** Why the zoom is fixed, or null when it can be nudged. */
export function zoomFixedReason(design: Design, camera: Camera, mode: Mode | undefined): string | null {
  if (canNudge(camera, mode)) return null;
  const targets = framingFor(camera, mode)?.targetIds.length ?? 0;
  if (targets === 0) return 'Not used in this Mode, so its zoom is fixed here.';
  const views = viewsFed(design, camera, mode).length;
  return `Feeds ${views > 1 ? `${views} Views` : 'several targets'} from one framing, so its zoom is fixed here.`;
}

const PERMISSION_WORDS: Record<Permission, string> = {
  locked: "can't change their screen",
  choose: 'can choose which Views fill the free tiles',
  arrange: 'can arrange their own tiles',
};

/** One sentence per viewer Role, such as "Trainees can arrange their own tiles". */
export function permissionLines(design: Design, mode: Mode | undefined): { role: Role; permission: Permission; text: string }[] {
  if (!mode) return [];
  return design.roles
    .filter((r) => r.app === 'viewer')
    .map((role) => {
      const permission = mode.permission[role.id] ?? 'locked';
      return { role, permission, text: `${plural(role.label)} ${PERMISSION_WORDS[permission]}` };
    });
}

/** A short line under a Mode button, such as "4 tiles, 2 pinned". */
export function modeSummary(design: Design, mode: Mode): string {
  const scene = design.scenes.find((s) => s.id === mode.sceneId);
  const tiles = scene?.tiles.length ?? 0;
  const pinned = scene?.tiles.filter((t) => t.pinned).length ?? 0;
  return `${tiles} ${tiles === 1 ? 'tile' : 'tiles'}${pinned ? `, ${pinned} pinned` : ''}`;
}

/** "Refocused just now", "Refocused 4 min ago", or null if never. */
export function refocusedWords(at: number | null | undefined, now: number): string | null {
  if (!at) return null;
  const mins = Math.floor(Math.max(0, now - at) / 60000);
  if (mins < 1) return 'Refocused just now';
  if (mins < 60) return `Refocused ${mins} min ago`;
  return `Refocused ${Math.floor(mins / 60)} h ago`;
}

export function zoomText(z: number | null): string {
  return z === null ? 'no zoom' : `${z.toFixed(1)}x`;
}
