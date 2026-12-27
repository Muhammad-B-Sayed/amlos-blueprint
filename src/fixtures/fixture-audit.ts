// Test helper for the fixture tests: works out every camera number in a Design with src/optics,
// the same way the Checks in plan.md describe them. Used only by *.test.ts files beside it.
import { CROP_MARGIN, type Design } from '../contract';
import {
  aimPoint,
  boxTouchesRect,
  clampRectToFrame,
  distanceFt,
  letterPixels,
  reach,
  rectInsideFrame,
  targetPixels,
  targetRectPx,
} from '../optics';

export type CropAudit = {
  modeId: string;
  sourceId: string;
  cameraId: string;
  inFraming: boolean; // the target is one of the camera's framing targets for this Scene
  insideFrame: boolean; // the crop (target plus CROP_MARGIN) sits inside the full frame
  pixels: number; // across the target's width
  letterPx: number | null; // boards only, default 1.5 in writing
  distanceFt: number;
  keepOutHits: string[]; // Keep-out ids that show in the crop
};

export type ReachAudit = { cameraId: string; sceneId: string; pan: number; tilt: number; zoom: number; ok: boolean };

export function auditDesign(design: Design): { crops: CropAudit[]; reaches: ReachAudit[] } {
  const target = (id: string) => {
    const t = design.room.targets.find((x) => x.id === id);
    if (!t) throw new Error(`no target ${id}`);
    return t;
  };
  const crops: CropAudit[] = [];
  for (const mode of design.modes) {
    const scene = design.scenes.find((s) => s.id === mode.sceneId);
    if (!scene) throw new Error(`no scene ${mode.sceneId}`);
    const used = new Set([...scene.tiles.map((t) => t.sourceId), ...mode.offeredSourceIds]);
    for (const sourceId of used) {
      const src = design.sources.find((s) => s.id === sourceId);
      if (!src) throw new Error(`no source ${sourceId}`);
      if (src.block !== 'camera' || !src.cameraId || !src.targetId) continue;
      const cam = design.cameras.find((c) => c.id === src.cameraId);
      if (!cam) throw new Error(`no camera ${src.cameraId}`);
      const framing = cam.framings.find((f) => f.sceneId === scene.id);
      if (!framing) throw new Error(`${cam.id} has no framing for ${scene.id}`);
      const tgt = target(src.targetId);
      const aim = aimPoint(framing.targetIds.map(target));
      const rect = targetRectPx(cam, aim, framing.zoom, tgt, CROP_MARGIN);
      const clipped = rect ? clampRectToFrame(rect) : null;
      crops.push({
        modeId: mode.id,
        sourceId,
        cameraId: cam.id,
        inFraming: framing.targetIds.includes(tgt.id),
        insideFrame: rect !== null && rectInsideFrame(rect),
        pixels: targetPixels(cam, framing.zoom, tgt),
        letterPx: tgt.kind === 'board' ? letterPixels(cam, framing.zoom, tgt, tgt.textHeightIn ?? 1.5) : null,
        distanceFt: distanceFt(cam, tgt),
        keepOutHits: clipped
          ? design.room.keepOut.filter((k) => boxTouchesRect(cam, aim, framing.zoom, k, clipped)).map((k) => k.id)
          : [],
      });
    }
  }
  const reaches: ReachAudit[] = [];
  for (const cam of design.cameras) {
    for (const f of cam.framings) {
      if (f.targetIds.length === 0) continue;
      const r = reach(cam, aimPoint(f.targetIds.map(target)), f.zoom, design.room);
      reaches.push({ cameraId: cam.id, sceneId: f.sceneId, pan: r.pan, tilt: r.tilt, zoom: f.zoom, ok: r.ok });
    }
  }
  return { crops, reaches };
}

/** Shape rules every ready Design keeps: one framing per camera per Scene, at most four tiles, ids resolve. */
export function shapeProblems(design: Design): string[] {
  const out: string[] = [];
  const sceneIds = design.scenes.map((s) => s.id);
  const sourceIds = new Set(design.sources.map((s) => s.id));
  const targetIds = new Set(design.room.targets.map((t) => t.id));
  for (const cam of design.cameras) {
    for (const id of sceneIds) {
      const n = cam.framings.filter((f) => f.sceneId === id).length;
      if (n !== 1) out.push(`${cam.id} has ${n} framings for ${id}`);
    }
    for (const f of cam.framings) for (const t of f.targetIds) if (!targetIds.has(t)) out.push(`${cam.id} frames missing ${t}`);
  }
  for (const s of design.scenes) {
    if (s.tiles.length > 4) out.push(`${s.id} has ${s.tiles.length} tiles`);
    for (const t of s.tiles) if (!sourceIds.has(t.sourceId)) out.push(`${s.id} uses missing ${t.sourceId}`);
  }
  for (const src of design.sources) {
    if (src.cameraId && !design.cameras.some((c) => c.id === src.cameraId)) out.push(`${src.id} uses missing ${src.cameraId}`);
    if (src.targetId && !targetIds.has(src.targetId)) out.push(`${src.id} uses missing ${src.targetId}`);
  }
  const viewerRoles = design.roles.map((r) => r.id);
  for (const m of design.modes) {
    if (!sceneIds.includes(m.sceneId)) out.push(`${m.id} uses missing ${m.sceneId}`);
    for (const id of m.offeredSourceIds) if (!sourceIds.has(id)) out.push(`${m.id} offers missing ${id}`);
    for (const r of viewerRoles) if (!m.permission[r]) out.push(`${m.id} has no permission for ${r}`);
  }
  return out;
}
