// The steps a Design needs, in Canon's words from the builder's briefing, tagged by AMLOS block.
// Camera makes the Sources, Hub holds the meeting and media, Edge serves the apps and layouts.
// No addresses or endpoint names: each step says what the block does, not how it is called.
import type { ArtKey, DescribeOperations, Design, Operation, Source } from '../contract';
import { inPicture, safeViews, viewShows } from './keepout';
import {
  CORNER_WORDS,
  camLabel,
  cameraName,
  list,
  permissionOf,
  plural,
  roleGroup,
  sceneName,
  sourceName,
  targetName,
  the,
  zoom,
} from './words';

const PRESENTER_ART = new Set<ArtKey>(['whiteboard', 'blackboard']);

export const describeOperations: DescribeOperations = (d) => {
  const ops: Operation[] = [];
  const add = (id: string, block: Operation['block'], text: string, assumed = false) =>
    ops.push({ id, block, text, assumed });

  const operators = d.roles.filter((r) => r.app === 'room-control');
  const viewers = d.roles.filter((r) => r.app === 'viewer');

  // Camera block.
  for (const cam of d.cameras) {
    add(`op-camera-${cam.id}`, 'camera', `Camera: add ${camLabel(cam.label)}, a Canon ${cam.model} PTZ camera, as an input via NDI`);
  }
  for (const cam of d.cameras) {
    for (const f of cam.framings) {
      if (f.targetIds.length === 0) continue;
      const targets = list(f.targetIds.map((t) => targetName(d, t)));
      add(
        `op-framing-${cam.id}-${f.sceneId}`,
        'camera',
        `Camera: for ${sceneName(d, f.sceneId)}, aim ${camLabel(cam.label)} (PTZ) at ${targets}, zoomed to ${zoom(f.zoom)}`,
      );
    }
  }
  for (const s of d.sources) {
    const op = sourceOperation(d, s);
    add(`op-source-${s.id}`, op.block, op.text, op.assumed);
    // A whiteboard or blackboard Source draws the person at the board see-through, so the writing reads through them.
    if (s.kind === 'board' && PRESENTER_ART.has(s.art)) {
      add(`op-see-through-${s.id}`, 'camera', `Camera: show the presenter see-through in front of ${the(s.label)}, so viewers can read the board through them`);
    }
  }
  // Only camera Sources are crops, so only they can be trimmed. One step per camera whose own
  // picture takes in a Keep-out area, naming the Sources cut from it. Nothing here says the SDK enforces it.
  const views = safeViews(d);
  for (const ko of d.room.keepOut) {
    for (const cam of d.cameras) {
      const where = inPicture(d, cam, ko);
      const scenes = new Set(where.map((w) => w.sceneId));
      const mine = views.filter((v) => v.camera.id === cam.id && scenes.has(v.sceneId));
      const cut = d.sources.filter((s) => mine.some((v) => v.source.id === s.id));
      if (cut.length === 0) continue;
      const shown = [...new Set(mine.filter((v) => viewShows(v, ko)).map((v) => the(v.source.label)))];
      const area = the(ko.label);
      const keeps = shown.length
        ? `This Design's crop does not yet keep ${area} out of ${list(shown)}, so its Keep-out Check fails`
        : `This Design's choice of crop keeps it out of each View`;
      add(
        `op-keepout-${ko.id}-${cam.id}`,
        'camera',
        `Camera: cut ${list(cut.map((s) => the(s.label)))} from ${camLabel(cam.label)}'s picture, which takes in ${where.every((w) => w.amount === 'part') ? 'part of ' : ''}${area} in ${list([...scenes].map((id) => sceneName(d, id)))}. ${keeps}`,
      );
    }
  }
  if (operators.length > 0 && d.modes.length > 1) {
    add(
      'op-switch-scenes',
      'camera',
      `Camera: switch Scenes, moving each camera to its framing, when ${list(operators.map((r) => the(r.label)))} changes Mode`,
    );
  }
  if (operators.length > 0 && d.cameras.length > 0) {
    add('op-refocus', 'camera', 'Camera: refocus a camera when the room control app asks', true);
    add('op-zoom-nudge', 'camera', "Camera: nudge a camera's zoom from the room control app (PTZ)");
  }

  // Hub block.
  add('op-hub-meeting', 'hub', `Hub: create a meeting for ${d.brand.name}`);
  add('op-hub-serve', 'hub', "Hub: receive the room's video and content and serve them to the web apps, on your own network");

  // Edge block.
  for (const r of operators) add(`op-app-${r.id}`, 'edge', `Edge: add the room control app for ${the(r.label)}`);
  for (const r of viewers) add(`op-app-${r.id}`, 'edge', `Edge: add the viewer app for ${plural(r.label)}`);
  if (d.roles.length > 0) add('op-edge-url', 'edge', 'Edge: serve the right app when someone opens the meeting URL');
  for (const scene of d.scenes) {
    const pinned = scene.tiles.filter((t) => t.pinned).map((t) => sourceName(d, t.sourceId));
    const free = scene.tiles.filter((t) => !t.pinned).map((t) => sourceName(d, t.sourceId));
    const parts: string[] = [];
    if (pinned.length && free.length) parts.push(`${list(pinned)} pinned`, `${list(free)} free to change`);
    else if (pinned.length) parts.push(`${list(pinned)}, all pinned`);
    else if (free.length) parts.push(`${list(free)}, none pinned`);
    const tiles = scene.tiles.length === 1 ? '1 tile' : `${scene.tiles.length} tiles`;
    add(
      `op-scene-${scene.id}`,
      'edge',
      `Edge: lay out the ${sceneName(d, scene.id)} screen as ${tiles}${parts.length ? `: ${parts.join('; ')}` : ''}`,
    );
  }
  for (const m of d.modes) {
    const views = m.offeredSourceIds.map((id) => sourceName(d, id));
    const clauses: string[] = [];
    for (const level of ['locked', 'choose', 'arrange'] as const) {
      const roles = d.roles.filter((r) => permissionOf(m, r.id) === level);
      if (roles.length === 0) continue;
      const { text: who, many } = roleGroup(roles);
      if (level === 'locked' || views.length === 0) clauses.push(`${who} ${many ? 'see' : 'sees'} the fixed Scene only`);
      else if (level === 'choose') clauses.push(`${who} can choose ${list(views)}`);
      else clauses.push(`${who} can choose and arrange ${list(views)}`);
    }
    add(`op-mode-${m.id}`, 'edge', `Edge: offer the ${m.label} Mode, where ${clauses.join(', and ')}`);
  }
  if (d.brand.logoAssetId) {
    add('op-logo', 'edge', `Edge: show the ${d.brand.name} logo in the ${CORNER_WORDS[d.brand.logoCorner]} corner`);
  }

  return ops;
};

function sourceOperation(d: Design, s: Source): { block: Operation['block']; text: string; assumed: boolean } {
  const name = the(s.label);
  const cam = s.cameraId ? cameraName(d, s.cameraId) : null;
  switch (s.kind) {
    case 'crop':
      return {
        block: s.block,
        text: cam ? `Camera: turn ${cam} into a Source for ${name}` : `Camera: turn a camera into a Source for ${name} (no camera chosen yet)`,
        assumed: false,
      };
    case 'board':
      return {
        block: s.block,
        text: `Camera: create a board Source for ${name}${cam ? ` from ${cam}` : ''}, distortion-corrected`,
        assumed: false,
      };
    case 'device': {
      // Canon lists third-party cameras via UVC. Only the capture device counting as one is assumed.
      const from = s.targetId ? ` from ${targetName(d, s.targetId)}` : '';
      return s.block === 'camera'
        ? { block: 'camera', text: `Camera: add ${name}${from} as a third-party camera via UVC, through a capture device`, assumed: true }
        : { block: 'hub', text: `Hub: receive ${name}${from} through a UVC capture device`, assumed: true };
    }
    case 'media':
      return { block: 'hub', text: `Hub: add ${name} to the meeting as a media asset`, assumed: false };
  }
}
