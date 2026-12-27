// One privacy row per camera and per Source: what it sees, who can watch, whether it records.
// A camera row says what is in the camera's own picture. Keep-out areas are named only where the
// optics put them in that picture, and the row says separately whether any View shows them.
import type { ArtKey, Camera, Design, KeepOutArea, Mode, PrivacyRow, PrivacyRows, Source, Target } from '../contract';
import { inPicture, safeViews, standingViews, viewShows, type CropView } from './keepout';
import { The, camLabel, capital, isPlural, list, num, permissionOf, roleName, sceneName, the, targetName } from './words';

// Said once per camera, where the video starts. The approval screen also says it above the table.
const ON_NETWORK = 'Its video stays on your own network.';

export const privacyRows: PrivacyRows = (d) => {
  const views = safeViews(d);
  return [
    ...d.cameras.map((cam): PrivacyRow => {
      // Modes that frame the same targets share one phrase: "the blackboard in Lecture and Lab".
      const byTargets = new Map<string, string[]>();
      for (const f of cam.framings) {
        const what = f.targetIds.length ? list(f.targetIds.map((t) => targetName(d, t))) : 'nothing';
        byTargets.set(what, [...(byTargets.get(what) ?? []), sceneName(d, f.sceneId)]);
      }
      const parts = [...byTargets].map(([what, scenes]) => `${what} in ${list(scenes)}`);
      let sees = parts.length ? capital(parts.join('; ')) + '.' : 'Nothing. It has no framing yet.';
      for (const k of d.room.keepOut) sees += keepOutNote(d, cam, k, views);
      sees += cameraPersonNote(d, cam);
      const fed = d.sources.filter((s) => s.cameraId === cam.id);
      const watchers = fed.length
        ? `Nobody sees the whole picture. Viewers see only its Sources: ${list(fed.map((s) => the(s.label)))}. ${ON_NETWORK}`
        : `Nobody. No Source uses it. ${ON_NETWORK}`;
      return { subjectId: cam.id, label: cam.label, sees, watchers, records: false };
    }),
    ...d.sources.map((s): PrivacyRow => ({
      subjectId: s.id,
      label: s.label,
      sees: seesOf(d, s, views) + personNote(d, s),
      watchers: watchersOf(d, s.id),
      records: false, // a Design has no recording setting, so nothing records
    })),
  ];
};

/**
 * " The corridor door is in its picture in Scanning. No View shows it."
 * Empty when the camera's picture never takes in the area.
 */
function keepOutNote(d: Design, cam: Camera, k: KeepOutArea, views: CropView[]): string {
  const where = inPicture(d, cam, k);
  if (where.length === 0) return '';
  return keepOutShown(d, cam, k, views, where) + standingNote(d, cam, k, views);
}

/**
 * " The student seating is taken as 4.5 ft high, the height of seated people. People who stand or walk
 * through it may appear in the blackboard View in Lecture." Empty when no View from this camera
 * would show a standing person there.
 */
function standingNote(d: Design, cam: Camera, k: KeepOutArea, views: CropView[]): string {
  const shown = standingViews(views, cam, k);
  if (shown.length === 0) return '';
  // One phrase per Source: "the blackboard View in Lecture and Lab".
  const bySource = new Map<string, string[]>();
  for (const v of shown) {
    const scenes = bySource.get(v.source.label) ?? [];
    const scene = sceneName(d, v.sceneId);
    if (!scenes.includes(scene)) scenes.push(scene);
    bySource.set(v.source.label, scenes);
  }
  const names = [...bySource].map(([label, scenes]) => `${the(label)} View in ${list(scenes)}`);
  const verb = isPlural(k.label) ? 'are' : 'is';
  return ` ${The(k.label)} ${verb} taken as ${num(k.heightFt)} ft high, the height of seated people. People who stand or walk through it may appear in ${list(names)}.`;
}

function keepOutShown(d: Design, cam: Camera, k: KeepOutArea, views: CropView[], where: ReturnType<typeof inPicture>): string {
  const many = isPlural(k.label);
  const part = where.every((w) => w.amount === 'part');
  const scenes = list(where.map((w) => sceneName(d, w.sceneId)));
  const first = part
    ? `Part of ${the(k.label)} is in its picture in ${scenes}.`
    : `${The(k.label)} ${many ? 'are' : 'is'} in its picture in ${scenes}.`;
  const shown = views.filter((v) => v.camera.id === cam.id && viewShows(v, k));
  // Only this camera's Views are looked at here, so the sentence says so.
  if (shown.length === 0) return ` ${first} No View from this camera shows ${many ? 'them' : 'it'}.`;
  const names = [...new Set(shown.map((v) => `${the(v.source.label)} View in ${sceneName(d, v.sceneId)}`))];
  return ` ${first} ${many ? 'They show' : 'It shows'} in ${list(names)}, which fails its Check.`;
}

/**
 * Who shows in a picture. Video of a person is personal information.
 * person: a person is the target. hands: a person's hands. room: whoever is in the room.
 * presenter: the board picture shows the person at the board see-through in front of it.
 */
type PersonShown = { kind: 'person' | 'hands' | 'room' | 'presenter'; phrase: string };

const PERSON_ART = new Set<ArtKey>(['trainer', 'lecturer']);
const HAND_ART = new Set<ArtKey>(['probe-hand', 'bench-hands']);
const BOARD_ART = new Set<ArtKey>(['whiteboard', 'blackboard']); // drawn with a see-through presenter

function targetPerson(t: Target): PersonShown | null {
  if (t.kind === 'person') return { kind: 'person', phrase: the(t.label) };
  if (t.kind === 'hand') return { kind: 'hands', phrase: the(t.label) };
  if (t.kind === 'room') return { kind: 'room', phrase: 'people in the room' };
  return null;
}

/** From the Source's target and its art key. A device or a file is not a picture of its target. */
function sourcePerson(d: Design, s: Source): PersonShown | null {
  const t = d.room.targets.find((x) => x.id === s.targetId);
  const byTarget = t && (s.kind === 'crop' || s.kind === 'board') ? targetPerson(t) : null;
  if (byTarget) return byTarget;
  const name = the(t?.label ?? s.label);
  if (PERSON_ART.has(s.art)) return { kind: 'person', phrase: name };
  if (HAND_ART.has(s.art)) return { kind: 'hands', phrase: name };
  if (s.art === 'room') return { kind: 'room', phrase: 'people in the room' };
  if (BOARD_ART.has(s.art)) return { kind: 'presenter', phrase: `the person at ${name}` };
  return null;
}

/** " It films the trainer, so its video is personal information." Empty when no person shows. */
function cameraPersonNote(d: Design, cam: Camera): string {
  const framed = new Set(cam.framings.flatMap((f) => f.targetIds));
  const found: PersonShown[] = [
    ...d.room.targets.filter((t) => framed.has(t.id)).map(targetPerson),
    ...d.sources.filter((s) => s.cameraId === cam.id).map((s) => sourcePerson(d, s)),
  ].filter((p): p is PersonShown => p !== null);
  const phrases = [...new Set(found.map((p) => p.phrase))];
  if (phrases.length === 0) return '';
  const sure = found.some((p) => p.kind === 'person' || p.kind === 'hands');
  return ` It films ${list(phrases)}, so ${sure ? 'its video is' : 'treat its video as'} personal information.`;
}

const PERSON_NOTE: Record<PersonShown['kind'], string> = {
  person: ' This is video of a person, so it is personal information.',
  hands: " It shows a person's hands, so it is personal information.",
  room: ' People in the room show in it, so treat it as personal information.',
  presenter: ' The presenter is drawn see-through in front of the board and can still be recognised, so treat it as personal information.',
};

/** Video of a person is personal information. Say so on the rows where a person shows. */
function personNote(d: Design, s: Source): string {
  const p = sourcePerson(d, s);
  return p ? PERSON_NOTE[p.kind] : '';
}

/** Keep-out areas in the camera's picture that this room-wide View is trimmed to leave out. */
function trimmedOut(d: Design, s: Source, views: CropView[]): KeepOutArea[] {
  const cam = d.cameras.find((c) => c.id === s.cameraId);
  const kind = d.room.targets.find((t) => t.id === s.targetId)?.kind;
  if (!cam || kind !== 'room') return [];
  const mine = views.filter((v) => v.source.id === s.id);
  return d.room.keepOut.filter((k) => {
    const scenes = new Set(inPicture(d, cam, k).map((w) => w.sceneId));
    return mine.some((v) => scenes.has(v.sceneId)) && !mine.some((v) => viewShows(v, k));
  });
}

function seesOf(d: Design, s: Source, views: CropView[]): string {
  const target = s.targetId ? targetName(d, s.targetId) : null;
  switch (s.kind) {
    case 'crop': {
      const trimmed = trimmedOut(d, s, views);
      const trim = trimmed.length ? `, trimmed to leave out ${list(trimmed.map((k) => the(k.label)))}` : '';
      return `${capital(target ?? the(s.label))}, cut from ${cameraOf(d, s)}'s picture${trim}.`;
    }
    case 'board':
      return `${capital(target ?? the(s.label))}, from ${cameraOf(d, s)}, corrected for angle.`;
    case 'device':
      return `The video output of ${target ?? the(s.label)}. No camera picture of the room.`;
    case 'media':
      return `A file: ${the(s.label)}. No camera picture.`;
  }
}

function cameraOf(d: Design, s: Source): string {
  const label = d.cameras.find((c) => c.id === s.cameraId)?.label;
  return label ? camLabel(label) : 'a camera not chosen yet';
}

/**
 * The Modes in which each Role can have this Source on screen, keyed by Role id. A viewer Role sees
 * the Scene's tiles, plus the offered Views unless it is Locked. A room control Role sees the Scene's
 * tiles and the offered Views whatever its Permission level, since its camera thumbnails come from them.
 */
export function watcherModes(d: Design, sourceId: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const role of d.roles) {
    const modes = d.modes.filter((m: Mode) => {
      const scene = d.scenes.find((sc) => sc.id === m.sceneId);
      if (scene?.tiles.some((t) => t.sourceId === sourceId)) return true;
      if (!m.offeredSourceIds.includes(sourceId)) return false;
      return role.app === 'room-control' || permissionOf(m, role.id) !== 'locked';
    });
    if (modes.length) out.set(role.id, modes.map((m) => m.id));
  }
  return out;
}

/** Who can have this Source on screen, and in which Modes. */
function watchersOf(d: Design, sourceId: string): string {
  const byRole = watcherModes(d, sourceId);
  if (byRole.size === 0) return 'Nobody. It is on no screen.';
  const modeLabel = (id: string) => d.modes.find((m) => m.id === id)?.label ?? id;

  // Roles that see it in the same Modes share one clause.
  const groups = new Map<string, string[]>();
  for (const role of d.roles) {
    const modes = byRole.get(role.id);
    if (!modes) continue;
    const key = list(modes.map(modeLabel));
    groups.set(key, [...(groups.get(key) ?? []), roleName(role)]);
  }
  const clauses = [...groups].map(([modes, roles]) => `${list(roles)} in ${modes}`);
  // Clauses already contain "and", so join them with commas: "a in X, and b in Y".
  const joined = clauses.length > 1 ? `${clauses.slice(0, -1).join(', ')}, and ${clauses[clauses.length - 1]}` : clauses[0];
  return `${capital(joined)}.`;
}
