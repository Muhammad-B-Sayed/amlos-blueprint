import type { Design } from '../contract';

export function clone<T>(value: T): T {
  return structuredClone(value);
}

export function sameDesign(a: Design, b: Design): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function sourceLabel(d: Design, id: string): string {
  return d.sources.find((s) => s.id === id)?.label ?? id;
}

export function cameraLabel(d: Design, id: string | undefined): string {
  return d.cameras.find((c) => c.id === id)?.label ?? 'a hub input';
}

export function sceneLabel(d: Design, sceneId: string): string {
  return d.modes.find((m) => m.sceneId === sceneId)?.label ?? sceneId;
}
