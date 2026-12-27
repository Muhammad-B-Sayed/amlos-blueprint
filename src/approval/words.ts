// Small helpers that turn Design data into plain words. Shared by the approval functions.
import type { Corner, Design, Permission, Role } from '../contract';

export const CORNER_WORDS: Record<Corner, string> = {
  tl: 'top left',
  tr: 'top right',
  bl: 'bottom left',
  br: 'bottom right',
};

/** "Probe hand" -> "the probe hand". Keeps acronyms and names like "CAD model" or "Camera A" readable. */
export function the(label: string): string {
  return `the ${lowerFirst(label)}`;
}

export function The(label: string): string {
  return `The ${lowerFirst(label)}`;
}

function lowerFirst(label: string): string {
  const first = label.split(/\s+/)[0] ?? '';
  // Only lowercase an ordinary capitalised word ("Probe"), not "CAD" or "3D".
  if (first.length > 1 && /^[A-Z][a-z]/.test(first)) return label[0].toLowerCase() + label.slice(1);
  return label;
}

/** A rough plural for a Role label: "Trainee" -> "trainees". */
export function plural(label: string): string {
  const low = lowerFirst(label);
  if (/s$/i.test(low)) return low;
  if (/[^aeiou]y$/i.test(low)) return low.slice(0, -1) + 'ies';
  return low + 's';
}

/**
 * True when a label reads as plural, so the verb can agree ("the slides come").
 * The main noun is the last word before "of", "at", "on", "from" or "in": "Shelf of unreleased parts" is singular.
 */
export function isPlural(label: string): boolean {
  const head = label.split(/\s+(?:of|at|on|from|in)\s+/i)[0].trim().split(/\s+/);
  return /[^s]s$/i.test(head[head.length - 1] ?? '');
}

/** "a", "a and b", "a, b and c". */
export function list(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** One decimal at most, no trailing ".0". */
export function num(n: number): string {
  return String(Math.round(n * 10) / 10);
}

export function feet(n: number): string {
  return `${num(n)} ft`;
}

/** Inches as feet and inches once they pass two feet, to match Canon's handout. */
export function length(inches: number): string {
  if (inches < 24) return `${num(inches)} in`;
  let ft = Math.floor(inches / 12);
  let rest = Math.round(inches - ft * 12);
  if (rest === 12) {
    ft += 1;
    rest = 0;
  }
  return rest ? `${ft} ft ${rest} in` : `${ft} ft`;
}

export function zoom(z: number): string {
  return `${num(z)}x`;
}

export function sourceName(d: Design, id: string): string {
  const s = d.sources.find((x) => x.id === id);
  return s ? the(s.label) : 'a missing Source';
}

/** "Camera A" stays a name; "Bench camera" reads as "the bench camera" mid-sentence. */
export function camLabel(label: string): string {
  return /^camera\b/i.test(label) ? label : the(label);
}

export function cameraName(d: Design, id: string | undefined): string {
  const label = d.cameras.find((c) => c.id === id)?.label;
  return label ? camLabel(label) : 'no camera';
}

export function targetName(d: Design, id: string): string {
  const t = d.room.targets.find((x) => x.id === id);
  return t ? the(t.label) : 'a missing target';
}

/** A Scene is named by the Mode that uses it. A Scene no Mode uses is named by its place in the list. */
export function sceneName(d: Design, sceneId: string): string {
  const mode = d.modes.find((m) => m.sceneId === sceneId);
  if (mode) return mode.label;
  const i = d.scenes.findIndex((s) => s.id === sceneId);
  return i >= 0 ? `Scene ${i + 1}` : 'a missing Scene';
}

/**
 * How a Role is named in a sentence. One person runs the room control app, so that Role is
 * singular ("the trainer"); a viewer Role is a group ("trainees").
 */
export function roleName(r: Role): string {
  return r.app === 'room-control' ? the(r.label) : plural(r.label);
}

/** Several Roles in one phrase, and whether the verb after it is plural. */
export function roleGroup(roles: Role[]): { text: string; many: boolean } {
  return { text: list(roles.map(roleName)), many: roles.length > 1 || roles.some((r) => r.app !== 'room-control') };
}

/** "the trainer" -> "The trainer". */
export function capital(text: string): string {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

export function permissionOf(mode: { permission: Record<string, Permission> }, roleId: string): Permission {
  return mode.permission[roleId] ?? 'locked';
}

export function ordinal(n: number): string {
  const words = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];
  return words[n - 1] ?? `${n}th`;
}

/** Label for a Viewer's screen, from the Design's first viewer Role: "Student's screen". */
export function viewerScreenLabel(d: Design): string {
  const label = d.roles.find((r) => r.app === 'viewer')?.label.trim();
  return `${label || 'Viewer'}'s screen`;
}
