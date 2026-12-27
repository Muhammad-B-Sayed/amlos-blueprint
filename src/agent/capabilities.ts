// The fixed list of AMLOS SDK capabilities the model may use, taken from Canon's builder
// briefing (slides 16 and 19). The model sees this list and nothing else about the SDK.
// Plain code then rejects any Source that is not on it, and checks that every id resolves.
import type { Design, Source } from '../contract';

export type Capability = {
  id: string;
  block: 'camera' | 'hub' | 'edge';
  text: string; // Canon's words
  assumed: boolean; // true when the step guesses at the SDK
  /** The Source shape this capability makes, if it makes one. */
  source?: { block: Source['block']; kind: Source['kind'] };
};

export const CAPABILITIES: Capability[] = [
  { id: 'camera-crop', block: 'camera', text: 'Camera: make many streams from one camera, each a crop of its framing (a crop Source)', assumed: false, source: { block: 'camera', kind: 'crop' } },
  { id: 'camera-board', block: 'camera', text: 'Camera: add a whiteboard, blackboard or corkboard Source, distortion-corrected (a board Source)', assumed: false, source: { block: 'camera', kind: 'board' } },
  { id: 'camera-ptz', block: 'camera', text: 'Camera: spotlight a person or area with pan, tilt and zoom (CR-N300, 1x to 20x, one framing per Scene)', assumed: false },
  { id: 'camera-see-through', block: 'camera', text: 'Camera: see-through presenter at the board', assumed: false },
  { id: 'camera-scenes', block: 'camera', text: 'Camera: build Scene layouts and switch Scenes', assumed: false },
  { id: 'hub-media', block: 'hub', text: 'Hub: share media such as slides, documents, a 3D model or simulation results (a media Source)', assumed: false, source: { block: 'hub', kind: 'media' } },
  { id: 'hub-device', block: 'hub', text: "Hub: take a device's video output as a Source, through a UVC capture device (assumed)", assumed: true, source: { block: 'hub', kind: 'device' } },
  { id: 'hub-meeting', block: 'hub', text: 'Hub: create a meeting and deliver its video inside the customer network', assumed: false },
  { id: 'edge-apps', block: 'edge', text: 'Edge: serve one app per Role, such as a room control app and a viewer app', assumed: false },
  { id: 'edge-views', block: 'edge', text: 'Edge: let Viewers pick Views and layouts, within a Permission level per Role and Mode', assumed: false },
  { id: 'camera-refocus', block: 'camera', text: 'Camera: refocus from the room control app (assumed)', assumed: true },
];

/** The list as plain lines, the form the model reads. */
export function capabilityLines(): string[] {
  return CAPABILITIES.map((c) => `- ${c.text}`);
}

function sourceAllowed(s: Source): boolean {
  return CAPABILITIES.some((c) => c.source?.block === s.block && c.source.kind === s.kind);
}

/**
 * Plain-code problems with a Design the model wrote: Sources that no capability makes,
 * and ids that point at nothing. Empty means the Design is safe to show.
 */
export function designErrors(d: Design): string[] {
  const errors: string[] = [];
  const sources = new Set(d.sources.map((s) => s.id));
  const cameras = new Set(d.cameras.map((c) => c.id));
  const targets = new Set(d.room.targets.map((t) => t.id));
  const scenes = new Set(d.scenes.map((s) => s.id));
  const roles = new Set(d.roles.map((r) => r.id));

  for (const s of d.sources) {
    if (!sourceAllowed(s)) errors.push(`Source ${s.id} is a ${s.block} ${s.kind}, which no capability makes.`);
    if (s.block === 'camera' && (!s.cameraId || !cameras.has(s.cameraId))) errors.push(`Source ${s.id} needs a cameraId that exists.`);
    if (s.block === 'camera' && (!s.targetId || !targets.has(s.targetId))) errors.push(`Source ${s.id} needs a targetId that exists.`);
    if (s.block === 'hub' && s.targetId && !targets.has(s.targetId)) errors.push(`Source ${s.id} points at target ${s.targetId}, which does not exist.`);
  }
  for (const c of d.cameras) {
    for (const f of c.framings) {
      if (!scenes.has(f.sceneId)) errors.push(`${c.label} has a framing for Scene ${f.sceneId}, which does not exist.`);
      for (const t of f.targetIds) if (!targets.has(t)) errors.push(`${c.label} frames target ${t}, which does not exist.`);
    }
    for (const sc of d.scenes) {
      if (c.framings.filter((f) => f.sceneId === sc.id).length > 1) errors.push(`${c.label} has more than one framing for Scene ${sc.id}.`);
    }
  }
  for (const sc of d.scenes) {
    if (sc.tiles.length > 4) errors.push(`Scene ${sc.id} has ${sc.tiles.length} tiles. The most is four.`);
    for (const t of sc.tiles) if (!sources.has(t.sourceId)) errors.push(`Scene ${sc.id} uses Source ${t.sourceId}, which does not exist.`);
  }
  if (d.modes.length === 0) errors.push('The Design has no Mode.');
  for (const m of d.modes) {
    if (!scenes.has(m.sceneId)) errors.push(`Mode ${m.label} uses Scene ${m.sceneId}, which does not exist.`);
    for (const id of m.offeredSourceIds) if (!sources.has(id)) errors.push(`Mode ${m.label} offers Source ${id}, which does not exist.`);
    for (const r of Object.keys(m.permission)) if (!roles.has(r)) errors.push(`Mode ${m.label} sets a Permission level for Role ${r}, which does not exist.`);
  }
  return errors;
}

/** Remove Sources no capability makes, and every reference to them. */
export function dropUnsupported(d: Design): Design {
  const bad = new Set(d.sources.filter((s) => !sourceAllowed(s)).map((s) => s.id));
  if (bad.size === 0) return d;
  const next = structuredClone(d);
  next.sources = next.sources.filter((s) => !bad.has(s.id));
  for (const sc of next.scenes) sc.tiles = sc.tiles.filter((t) => !bad.has(t.sourceId));
  for (const m of next.modes) m.offeredSourceIds = m.offeredSourceIds.filter((id) => !bad.has(id));
  return next;
}
