// Stand-in approval logic. Task B4 builds the real one in src/approval/.
import type { DescribeOperations, Design, DiffDesigns, Operation, PrivacyRows } from '../contract';
import { cameraLabel, sceneLabel, sourceLabel } from './util';

const CORNER_WORDS = { tl: 'top left', tr: 'top right', bl: 'bottom left', br: 'bottom right' } as const;

export const diffDesigns: DiffDesigns = (a, b) => {
  const lines: string[] = [];
  if (a.brand.logoCorner !== b.brand.logoCorner) {
    lines.push(`The logo moved from the ${CORNER_WORDS[a.brand.logoCorner]} to the ${CORNER_WORDS[b.brand.logoCorner]} corner.`);
  }
  for (const cam of b.cameras) if (!a.cameras.some((c) => c.id === cam.id)) lines.push(`${cam.label} was added.`);
  for (const cam of a.cameras) if (!b.cameras.some((c) => c.id === cam.id)) lines.push(`${cam.label} was removed.`);
  for (const src of b.sources) {
    const old = a.sources.find((s) => s.id === src.id);
    if (!old) lines.push(`${src.label} was added as a Source.`);
    else if (old.cameraId !== src.cameraId) {
      lines.push(`${src.label} now comes from ${cameraLabel(b, src.cameraId)} instead of ${cameraLabel(a, old.cameraId)}.`);
    }
  }
  for (const cam of b.cameras) {
    const old = a.cameras.find((c) => c.id === cam.id);
    if (!old) continue;
    for (const f of cam.framings) {
      const of = old.framings.find((x) => x.sceneId === f.sceneId);
      if (of && of.zoom !== f.zoom) lines.push(`${cam.label} zoom in ${sceneLabel(b, f.sceneId)} changed from ${of.zoom}x to ${f.zoom}x.`);
    }
  }
  for (const scene of b.scenes) {
    const old = a.scenes.find((s) => s.id === scene.id);
    if (!old) continue;
    scene.tiles.forEach((t, i) => {
      const ot = old.tiles[i];
      if (ot && ot.sourceId !== t.sourceId) {
        lines.push(`Tile ${i + 1} in ${sceneLabel(b, scene.id)} now shows ${sourceLabel(b, t.sourceId)} instead of ${sourceLabel(a, ot.sourceId)}.`);
      }
    });
  }
  return lines;
};

export const describeOperations: DescribeOperations = (d) => {
  const ops: Operation[] = [];
  for (const cam of d.cameras) ops.push({ id: `op-${cam.id}`, block: 'camera', text: `Camera: add ${cam.label} (${cam.model})`, assumed: false });
  for (const s of d.sources) {
    const text =
      s.kind === 'board' ? `Camera: create a board Source for ${s.label}`
      : s.kind === 'crop' ? `Camera: create a crop Source for ${s.label}`
      : s.kind === 'device' ? `Hub: add the device output ${s.label} as a Source`
      : `Hub: add the media Source ${s.label}`;
    ops.push({ id: `op-${s.id}`, block: s.block, text, assumed: s.kind === 'device' });
  }
  for (const m of d.modes) ops.push({ id: `op-${m.id}`, block: 'edge', text: `Edge: offer Mode ${m.label} in the viewer app`, assumed: false });
  return ops;
};

function watchersOf(d: Design, sourceId: string): string {
  const roles = d.roles.filter((r) => r.app === 'viewer').map((r) => r.label.toLowerCase() + 's');
  const shown = d.scenes.some((s) => s.tiles.some((t) => t.sourceId === sourceId)) || d.modes.some((m) => m.offeredSourceIds.includes(sourceId));
  return shown ? ['Trainer', ...roles].join(' and ') : 'Nobody';
}

export const privacyRows: PrivacyRows = (d) => [
  ...d.cameras.map((c) => ({ subjectId: c.id, label: c.label, sees: 'Its framings in each Scene', watchers: 'Through its Sources only', records: false })),
  ...d.sources.map((s) => ({
    subjectId: s.id,
    label: s.label,
    sees: s.targetId ? (d.room.targets.find((t) => t.id === s.targetId)?.label ?? s.label) : s.label,
    watchers: watchersOf(d, s.id),
    records: false,
  })),
];
