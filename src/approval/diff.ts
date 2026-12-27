// What changed between the approved Design and the current one, as short plain sentences
// a non-technical reviewer can read. Version, status and id are ignored.
import type { Camera, Design, DiffDesigns, Framing, KeepOutArea, Mode, Permission, Source, Target } from '../contract';
import { TEMPLATE_LABELS } from '../fixtures';
import {
  CORNER_WORDS,
  The,
  cameraName,
  feet,
  isPlural,
  length,
  list,
  num,
  ordinal,
  permissionOf,
  plural,
  roleName,
  sceneName,
  sourceName,
  targetName,
  the,
  zoom,
} from './words';

const KIND_WORDS: Record<Source['kind'], string> = {
  crop: 'a camera view',
  board: 'a corrected board',
  device: 'a device feed',
  media: 'a media file',
};

export const diffDesigns: DiffDesigns = (a, b) => {
  // Framing changes a moved Source already explains, keyed "cameraId|sceneId|targetId" or "cameraId|sceneId|zoom".
  const explained = new Set<string>();
  const lines = [
    ...diffTemplate(a, b),
    ...diffRoom(a, b),
    ...diffKeepOut(a, b),
    ...diffCameras(a, b),
    ...diffSources(a, b, explained),
    ...diffFramings(a, b, explained),
    ...diffScenes(a, b),
    ...diffModes(a, b),
    ...diffRoles(a, b),
    ...diffBrand(a, b),
    ...diffTexts(a.notes, b.notes, 'note'),
    ...diffTexts(a.assumptions, b.assumptions, 'assumption'),
  ];
  return lines;
};

function byId<T extends { id: string }>(items: T[], id: string): T | undefined {
  return items.find((x) => x.id === id);
}

function verb(label: string, singular: string, pluralForm: string): string {
  return isPlural(label) ? pluralForm : singular;
}

function diffTemplate(a: Design, b: Design): string[] {
  if (a.template === b.template) return [];
  return [`The template changed from ${TEMPLATE_LABELS[a.template]} to ${TEMPLATE_LABELS[b.template]}.`];
}

function diffRoom(a: Design, b: Design): string[] {
  const lines: string[] = [];
  const dims = [
    ['wide', a.room.widthFt, b.room.widthFt],
    ['deep', a.room.depthFt, b.room.depthFt],
  ] as const;
  for (const [word, was, now] of dims) {
    if (was !== now) lines.push(`The room is now ${feet(now)} ${word} (was ${feet(was)}).`);
  }
  if (a.room.ceilingFt !== b.room.ceilingFt) {
    lines.push(`The ceiling is now ${feet(b.room.ceilingFt)} high (was ${feet(a.room.ceilingFt)}).`);
  }

  for (const t of b.room.targets) {
    const old = byId(a.room.targets, t.id);
    if (!old) {
      lines.push(`${The(t.label)} ${verb(t.label, 'was', 'were')} added to the room plan, ${place(t.xFt, t.yFt)}.`);
      continue;
    }
    lines.push(...diffTarget(old, t));
  }
  for (const t of a.room.targets) {
    if (!byId(b.room.targets, t.id)) lines.push(`${The(t.label)} ${verb(t.label, 'was', 'were')} taken off the room plan.`);
  }
  return lines;
}

function place(xFt: number, yFt: number): string {
  return `${feet(xFt)} from the left wall and ${feet(yFt)} from the front wall`;
}

function diffTarget(old: Target, t: Target): string[] {
  const lines: string[] = [];
  const name = The(t.label);
  if (old.label !== t.label) lines.push(`${The(old.label)} on the room plan is now called ${the(t.label)}.`);
  if (old.xFt !== t.xFt || old.yFt !== t.yFt) lines.push(`${name} moved to ${place(t.xFt, t.yFt)}.`);
  if (old.zFt !== t.zFt) lines.push(`${name} is now ${feet(t.zFt)} off the floor (was ${feet(old.zFt)}).`);
  if (old.widthIn !== t.widthIn || old.heightIn !== t.heightIn) {
    lines.push(
      `${name} area is now ${length(t.widthIn)} wide and ${length(t.heightIn)} high (was ${length(old.widthIn)} by ${length(old.heightIn)}).`,
    );
  }
  if (old.textHeightIn !== t.textHeightIn && t.textHeightIn !== undefined) {
    lines.push(`Writing on ${the(t.label)} is now taken as ${length(t.textHeightIn)} high.`);
  }
  return lines;
}

function diffKeepOut(a: Design, b: Design): string[] {
  const lines: string[] = [];
  for (const k of b.room.keepOut) {
    const old = byId(a.room.keepOut, k.id);
    if (!old) {
      lines.push(`${The(k.label)} ${verb(k.label, 'is', 'are')} now a Keep-out area, ${span(k)}.`);
      continue;
    }
    const changes: string[] = [];
    if (old.xFt !== k.xFt || old.widthFt !== k.widthFt) {
      changes.push(`now runs ${num(k.xFt)} to ${num(k.xFt + k.widthFt)} ft from the left wall (was ${num(old.xFt)} to ${num(old.xFt + old.widthFt)} ft)`);
    }
    if (old.yFt !== k.yFt || old.depthFt !== k.depthFt) {
      changes.push(`now runs ${num(k.yFt)} to ${num(k.yFt + k.depthFt)} ft from the front wall (was ${num(old.yFt)} to ${num(old.yFt + old.depthFt)} ft)`);
    }
    if (old.heightFt !== k.heightFt) changes.push(`is now ${feet(k.heightFt)} high (was ${feet(old.heightFt)})`);
    if (old.label !== k.label) changes.push(`is now called ${the(k.label)}`);
    if (changes.length) lines.push(`The Keep-out area at ${the(old.label)} ${list(changes)}.`);
  }
  for (const k of a.room.keepOut) {
    if (!byId(b.room.keepOut, k.id)) {
      lines.push(`${The(k.label)} ${verb(k.label, 'is', 'are')} no longer a Keep-out area, so it may appear in Views.`);
    }
  }
  return lines;
}

function span(k: KeepOutArea): string {
  return `${num(k.xFt)} to ${num(k.xFt + k.widthFt)} ft from the left wall`;
}

function diffCameras(a: Design, b: Design): string[] {
  const lines: string[] = [];
  for (const cam of b.cameras) {
    const old = byId(a.cameras, cam.id);
    if (!old) {
      lines.push(`${cam.label} was added, ${place(cam.xFt, cam.yFt)}, ${feet(cam.zFt)} high.`);
      continue;
    }
    if (old.label !== cam.label) lines.push(`${old.label} is now called ${cam.label}.`);
    if (old.xFt !== cam.xFt || old.yFt !== cam.yFt || old.zFt !== cam.zFt) {
      lines.push(`${cam.label} moved to ${place(cam.xFt, cam.yFt)}, ${feet(cam.zFt)} high.`);
    }
  }
  for (const cam of a.cameras) if (!byId(b.cameras, cam.id)) lines.push(`${cam.label} was removed.`);
  return lines;
}

/** Scenes where a Source can be on screen: as a tile, or offered as a View in the Scene's Mode. */
function scenesShowing(d: Design, sourceId: string): string[] {
  const ids = new Set<string>();
  for (const s of d.scenes) if (s.tiles.some((t) => t.sourceId === sourceId)) ids.add(s.id);
  for (const m of d.modes) if (m.offeredSourceIds.includes(sourceId)) ids.add(m.sceneId);
  return [...ids];
}

function framingFor(cam: Camera | undefined, sceneId: string): Framing | undefined {
  return cam?.framings.find((f) => f.sceneId === sceneId);
}

function diffSources(a: Design, b: Design, explained: Set<string>): string[] {
  const lines: string[] = [];
  for (const s of b.sources) {
    const old = byId(a.sources, s.id);
    const name = The(s.label);
    if (!old) {
      const from = s.cameraId ? ` from ${cameraName(b, s.cameraId)}` : '';
      lines.push(`${name} ${verb(s.label, 'was', 'were')} added as a Source, ${KIND_WORDS[s.kind]}${from}.`);
      continue;
    }
    if (old.label !== s.label) lines.push(`${The(old.label)} Source is now called ${the(s.label)}.`);
    if (old.kind !== s.kind) lines.push(`${name} ${verb(s.label, 'is', 'are')} now ${KIND_WORDS[s.kind]} (was ${KIND_WORDS[old.kind]}).`);

    if (old.cameraId !== s.cameraId) {
      if (!s.cameraId) {
        lines.push(`${name} no longer ${verb(s.label, 'comes', 'come')} from ${cameraName(a, old.cameraId)}.`);
      } else {
        const newCam = byId(b.cameras, s.cameraId);
        const oldCam = byId(a.cameras, old.cameraId ?? '');
        const zooms = new Set<number>();
        for (const sceneId of scenesShowing(b, s.id)) {
          const f = framingFor(newCam, sceneId);
          if (!f || !s.targetId || !f.targetIds.includes(s.targetId)) continue;
          zooms.add(f.zoom);
          explained.add(`${s.cameraId}|${sceneId}|${s.targetId}`);
          explained.add(`${s.cameraId}|${sceneId}|zoom`);
          if (oldCam && s.targetId) explained.add(`${oldCam.id}|${sceneId}|${s.targetId}`);
        }
        const zoomed = zooms.size === 1 ? `, zoomed to ${zoom([...zooms][0])}` : '';
        const was = old.cameraId ? ` (was ${cameraName(a, old.cameraId)})` : '';
        lines.push(`${name} now ${verb(s.label, 'comes', 'come')} from ${cameraName(b, s.cameraId)}${zoomed}${was}.`);
      }
    }
    if (old.targetId !== s.targetId && s.targetId) {
      lines.push(`${name} now ${verb(s.label, 'shows', 'show')} ${targetName(b, s.targetId)}${old.targetId ? ` instead of ${targetName(a, old.targetId)}` : ''}.`);
    }
    if (old.assetId !== s.assetId && s.kind === 'media') lines.push(`${name} now ${verb(s.label, 'uses', 'use')} a different file.`);
  }
  for (const s of a.sources) {
    if (!byId(b.sources, s.id)) lines.push(`${The(s.label)} ${verb(s.label, 'was', 'were')} removed as a Source.`);
  }
  return lines;
}

function diffFramings(a: Design, b: Design, explained: Set<string>): string[] {
  const lines: string[] = [];
  for (const cam of b.cameras) {
    const oldCam = byId(a.cameras, cam.id);
    if (!oldCam) continue; // a new camera is described by the camera and Source lines
    for (const f of cam.framings) {
      const of = framingFor(oldCam, f.sceneId);
      const where = sceneName(b, f.sceneId);
      const was = of?.targetIds ?? [];
      const added = f.targetIds.filter((t) => !was.includes(t) && !explained.has(`${cam.id}|${f.sceneId}|${t}`));
      const dropped = was.filter((t) => !f.targetIds.includes(t) && !explained.has(`${cam.id}|${f.sceneId}|${t}`));
      if (added.length) {
        const also = was.length ? 'also ' : '';
        lines.push(`In ${where}, ${cam.label} now ${also}frames ${list(added.map((t) => targetName(b, t)))}.`);
      }
      if (dropped.length) {
        lines.push(
          f.targetIds.length === 0
            ? `In ${where}, ${cam.label} is no longer used.`
            : `In ${where}, ${cam.label} no longer frames ${list(dropped.map((t) => targetName(a, t)))}.`,
        );
      }
      if (of && of.zoom !== f.zoom && !explained.has(`${cam.id}|${f.sceneId}|zoom`)) {
        lines.push(`In ${where}, ${cam.label} now zooms to ${zoom(f.zoom)} (was ${zoom(of.zoom)}).`);
      }
    }
  }
  return lines;
}

function diffScenes(a: Design, b: Design): string[] {
  const lines: string[] = [];
  for (const scene of b.scenes) {
    const old = byId(a.scenes, scene.id);
    const where = sceneName(b, scene.id);
    if (!old) {
      const shown = list(scene.tiles.map((t) => sourceName(b, t.sourceId)));
      lines.push(`A new screen for ${where} was added${shown ? `, showing ${shown}` : ''}.`);
      continue;
    }
    scene.tiles.forEach((t, i) => {
      const ot = old.tiles[i];
      const n = ordinal(i + 1);
      if (!ot) {
        lines.push(`${where} has a new ${n} tile showing ${sourceName(b, t.sourceId)}${t.pinned ? ', pinned' : ''}.`);
        return;
      }
      if (ot.sourceId !== t.sourceId) {
        const pin = ot.pinned !== t.pinned ? (t.pinned ? ', and it is now pinned' : ', and it is no longer pinned') : '';
        lines.push(`The ${n} tile in ${where} now shows ${sourceName(b, t.sourceId)} instead of ${sourceName(a, ot.sourceId)}${pin}.`);
      } else if (ot.pinned !== t.pinned) {
        const tile = `${capitalise(sourceName(b, t.sourceId))} tile in ${where}`;
        lines.push(
          t.pinned
            ? `${tile} is now pinned, so ${viewerWords(b)} cannot move or swap it.`
            : `${tile} is no longer pinned.`,
        );
      }
    });
    for (let i = scene.tiles.length; i < old.tiles.length; i++) {
      lines.push(`The ${ordinal(i + 1)} tile in ${where}, ${sourceName(a, old.tiles[i].sourceId)}, was removed.`);
    }
  }
  for (const scene of a.scenes) {
    if (!byId(b.scenes, scene.id)) lines.push(`The screen for ${sceneName(a, scene.id)} was removed.`);
  }
  return lines;
}

function viewerWords(d: Design): string {
  const viewers = d.roles.filter((r) => r.app === 'viewer');
  return viewers.length ? list(viewers.map((r) => plural(r.label))) : 'viewers';
}

function diffModes(a: Design, b: Design): string[] {
  const lines: string[] = [];
  for (const m of b.modes) {
    const old = byId(a.modes, m.id);
    if (!old) {
      lines.push(`A new Mode, ${m.label}, was added.`);
      continue;
    }
    if (old.label !== m.label) lines.push(`The ${old.label} Mode is now called ${m.label}.`);
    if (old.sceneId !== m.sceneId) lines.push(`${m.label} now uses a different screen layout.`);

    const added = m.offeredSourceIds.filter((id) => !old.offeredSourceIds.includes(id));
    const dropped = old.offeredSourceIds.filter((id) => !m.offeredSourceIds.includes(id));
    if (added.length) {
      const views = added.length === 1 ? 'a View' : 'Views';
      lines.push(`${m.label} now offers ${list(added.map((id) => sourceName(b, id)))} as ${views}.`);
    }
    if (dropped.length) {
      lines.push(`${m.label} no longer offers ${list(dropped.map((id) => sourceName(a, id)))}.`);
    }

    const roleIds = new Set([...Object.keys(old.permission), ...Object.keys(m.permission)]);
    for (const roleId of roleIds) {
      const was = permissionOf(old, roleId);
      const now = permissionOf(m, roleId);
      if (was === now) continue;
      const role = byId(b.roles, roleId) ?? byId(a.roles, roleId);
      const who = role ? roleName(role) : 'viewers';
      lines.push(permissionLine(capitalise(who), m, was, now));
    }
  }
  for (const m of a.modes) if (!byId(b.modes, m.id)) lines.push(`The ${m.label} Mode was removed.`);
  return lines;
}

function permissionLine(who: string, m: Mode, was: Permission, now: Permission): string {
  const where = m.label;
  if (now === 'locked') return `${who} can no longer change their screen in ${where}.`;
  if (now === 'choose') {
    return was === 'arrange'
      ? `${who} can now choose Views in ${where}, not arrange them.`
      : `${who} can now choose Views in ${where}.`;
  }
  return was === 'choose'
    ? `${who} can now arrange Views in ${where}, as well as choose them.`
    : `${who} can now choose and arrange Views in ${where}.`;
}

function capitalise(text: string): string {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

function diffRoles(a: Design, b: Design): string[] {
  const lines: string[] = [];
  const appWords = { 'room-control': 'the room control app', viewer: 'the viewer app' } as const;
  for (const r of b.roles) {
    const old = byId(a.roles, r.id);
    if (!old) lines.push(`A new Role, ${r.label}, was added. It uses ${appWords[r.app]}.`);
    else {
      if (old.label !== r.label) lines.push(`The ${old.label} Role is now called ${r.label}.`);
      if (old.app !== r.app) lines.push(`The ${r.label} Role now uses ${appWords[r.app]}.`);
    }
  }
  for (const r of a.roles) if (!byId(b.roles, r.id)) lines.push(`The ${r.label} Role was removed.`);
  return lines;
}

function diffBrand(a: Design, b: Design): string[] {
  const lines: string[] = [];
  if (a.brand.name !== b.brand.name) lines.push(`The customer name on screen is now ${b.brand.name}.`);
  if (a.brand.logoAssetId !== b.brand.logoAssetId) {
    if (!a.brand.logoAssetId) lines.push('A logo was added.');
    else if (!b.brand.logoAssetId) lines.push('The logo was removed.');
    else lines.push('The logo picture changed.');
  }
  if (a.brand.logoCorner !== b.brand.logoCorner) {
    lines.push(`The logo moved from the ${CORNER_WORDS[a.brand.logoCorner]} to the ${CORNER_WORDS[b.brand.logoCorner]} corner.`);
  }
  return lines;
}

function diffTexts(was: string[], now: string[], word: 'note' | 'assumption'): string[] {
  return [
    ...now.filter((t) => !was.includes(t)).map((t) => `New ${word}: "${t}"`),
    ...was.filter((t) => !now.includes(t)).map((t) => `Removed ${word}: "${t}"`),
  ];
}
