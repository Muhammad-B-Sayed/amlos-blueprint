// Convocation Hall, University of Toronto, set up to record and stream a lecture. The Design is the
// box around the round hall (CONVOCATION_HALL.box): origin at the front-left floor corner, x across,
// y from the stage end toward the rear, z up. Every position is read from src/ui/room3d/venue.ts
// (the hall's centre, stage, screen and balconies), never copied, so the 3D drawing and this
// Design agree. Plan sizes come from published plans; balcony and screen heights are estimates.
//
// The story, opened as shipped: Camera A, on the first balcony rail on the hall's axis, holds the
// whole stage and the lecturer in one wide framing from about 75 ft, so the lecturer close-up is
// far too few pixels and the crop-sharpness Check fails. Camera B, on the right-hand gallery, only
// covers the aisle microphone in Questions and sits idle during the lecture. The first fix,
// "Zoom Camera B on the lecturer", hands the close-up to Camera B and every Check then passes.
import type { ReadyPanos } from '../ui/room3d/RoomScene';
import type { Design } from '../contract';
import type { PointFt } from '../optics';
import { CONVOCATION_HALL as HALL, hallPoint } from '../ui/room3d/venue';

export const CONVOCATION_HALL_IDS = {
  camA: 'cam-a',
  camB: 'cam-b',
  sceneLecture: 'scene-lecture',
  sceneSlides: 'scene-slides',
  sceneQuestions: 'scene-questions',
  modeLecture: 'mode-lecture',
  modeSlides: 'mode-slides',
  modeQuestions: 'mode-questions',
  roleLecturer: 'role-lecturer',
  roleProducer: 'role-producer',
  roleViewer: 'role-viewer',
  tgtLecturer: 'tgt-lecturer',
  tgtScreen: 'tgt-main-screen',
  tgtStage: 'tgt-stage',
  tgtMic: 'tgt-aisle-mic',
  koFrontRows: 'ko-front-rows',
  srcLecturer: 'src-lecturer',
  srcScreen: 'src-main-screen',
  srcStage: 'src-stage',
  srcMic: 'src-aisle-mic',
  srcSlides: 'src-slides',
} as const;

const IDS = CONVOCATION_HALL_IDS;
const r2 = (n: number) => Math.round(n * 100) / 100;
const at = (p: PointFt) => ({ xFt: r2(p.xFt), yFt: r2(p.yFt), zFt: r2(p.zFt) });

const STAGE = HALL.stage;
const AXIS = HALL.stageDeg; // plan angle from the centre toward the stage
const REAR = (AXIS + 180) % 360; // toward the rear of the hall, on the axis
/** Head and shoulders of a standing adult, above whatever they stand on (the same as the classroom lecturer). */
const STANDING_HEAD_FT = 5.4;

/** Plan point on the stage side of the centre, `back` ft behind the lip on the axis and `side` ft to the audience's left (negative x). */
function onStage(back: number, side: number, zFt: number): PointFt {
  const p = hallPoint(STAGE.lipFromCentreFt + back, AXIS, zFt);
  return { ...p, xFt: p.xFt - side };
}

/** A camera clamped on a balcony's front rail: on the rail line, a little above the rail top. */
function onRail(balconyId: 'first' | 'second', angleDeg: number): PointFt {
  const b = HALL.balconies.find((x) => x.id === balconyId)!;
  return hallPoint(b.frontRadiusFt, angleDeg, b.deckFrontFt + b.railFt + CAMERA_ABOVE_RAIL_FT);
}
/** How far the camera's centre sits above the rail top (its clamp and body). */
export const CAMERA_ABOVE_RAIL_FT = 0.5;

/** Where things stand, all from the venue numbers. Exported for the test and the Walk spots. */
export const CONVOCATION_HALL_PLACES = {
  /** The lectern: 4 ft behind the stage lip, 9 ft to the audience's left of the axis, clear of the organ console. */
  lectern: onStage(4, 9, STAGE.platformFt),
  /** The aisle microphone for questions, on the axis 12 ft behind the hall's centre. */
  aisleMic: hallPoint(12, REAR, 0),
  /** Camera A: first balcony front rail, on the axis, facing the stage. */
  camA: onRail('first', REAR),
  /** Camera B: first balcony front rail, the middle of the right-hand side bay (plan angle 0), for the cross shot. */
  camB: onRail('first', 0),
} as const;

const P = CONVOCATION_HALL_PLACES;
const SCREEN = HALL.screens.main;
const screenCentre = hallPoint(SCREEN.fromCentreFt, AXIS, SCREEN.bottomFt + SCREEN.heightFt / 2);
/**
 * The stage wide shot: 44 ft across the platform, centred 6 ft behind the lip, from knee height
 * (2 ft above the platform) up 10 ft. Starting at the knees keeps the front rows' heads out of it.
 */
const STAGE_SHOT = { widthFt: 44, heightFt: 10, back: 6, fromFt: 2 };
const stageCentre = onStage(STAGE_SHOT.back, 0, STAGE.platformFt + STAGE_SHOT.fromFt + STAGE_SHOT.heightFt / 2);

/** Front rows of the main floor: from 6 ft past the stage lip, 12 ft deep, 48 ft across, up to seated head height. */
const FRONT_ROWS = { gapFt: 6, depthFt: 12, widthFt: 48, heightFt: 4.5 };
const frontRowsStart = hallPoint(STAGE.lipFromCentreFt - FRONT_ROWS.gapFt, AXIS);

export const convocationHall: Design = {
  id: 'design-convocation-hall',
  version: 1,
  status: 'draft',
  template: 'classroom',
  brand: { name: 'Public lecture series', logoAssetId: null, logoCorner: 'tl' },
  room: {
    widthFt: HALL.box.widthFt,
    depthFt: HALL.box.depthFt,
    ceilingFt: HALL.box.ceilingFt,
    targets: [
      // The lecturer at the lectern on the stage platform, head and shoulders.
      { id: IDS.tgtLecturer, label: 'Lecturer', kind: 'person', ...at({ ...P.lectern, zFt: STAGE.platformFt + STANDING_HEAD_FT }), widthIn: 24, heightIn: 20 },
      // The main screen above the stage, under the organ pipes, at its real centre. Small slide text is about 6 in tall on a screen this size.
      { id: IDS.tgtScreen, label: 'Main screen', kind: 'board', ...at(screenCentre), widthIn: SCREEN.widthFt * 12, heightIn: SCREEN.heightFt * 12, textHeightIn: 6 },
      // The whole stage, for the wide shot.
      { id: IDS.tgtStage, label: 'Stage', kind: 'room', ...at(stageCentre), widthIn: STAGE_SHOT.widthFt * 12, heightIn: STAGE_SHOT.heightFt * 12 },
      // Whoever asks a question at the aisle microphone, head and shoulders.
      { id: IDS.tgtMic, label: 'Aisle microphone', kind: 'person', ...at({ ...P.aisleMic, zFt: STANDING_HEAD_FT }), widthIn: 24, heightIn: 20 },
    ],
    keepOut: [
      // The front rows of the audience. Faces there must not appear in any View.
      {
        id: IDS.koFrontRows,
        label: 'Front rows',
        xFt: r2(frontRowsStart.xFt - FRONT_ROWS.widthFt / 2),
        yFt: r2(frontRowsStart.yFt),
        widthFt: FRONT_ROWS.widthFt,
        depthFt: FRONT_ROWS.depthFt,
        heightFt: FRONT_ROWS.heightFt,
      },
    ],
  },
  cameras: [
    {
      // First balcony front rail, on the hall's axis, facing the stage about 75 ft away.
      id: IDS.camA,
      label: 'Camera A',
      model: 'CR-N300',
      ...at(P.camA),
      framings: [
        { sceneId: IDS.sceneLecture, targetIds: [IDS.tgtStage, IDS.tgtLecturer], zoom: 1.5 },
        { sceneId: IDS.sceneSlides, targetIds: [IDS.tgtScreen, IDS.tgtLecturer], zoom: 1.9 },
        { sceneId: IDS.sceneQuestions, targetIds: [IDS.tgtStage], zoom: 1.8 },
      ],
    },
    {
      // First balcony front rail, middle of the right-hand side bay, looking across at the lectern.
      id: IDS.camB,
      label: 'Camera B',
      model: 'CR-N300',
      ...at(P.camB),
      framings: [
        { sceneId: IDS.sceneLecture, targetIds: [], zoom: 1 },
        { sceneId: IDS.sceneSlides, targetIds: [], zoom: 1 },
        { sceneId: IDS.sceneQuestions, targetIds: [IDS.tgtMic], zoom: 15 },
      ],
    },
  ],
  sources: [
    { id: IDS.srcLecturer, label: 'Lecturer', block: 'camera', kind: 'crop', cameraId: IDS.camA, targetId: IDS.tgtLecturer, art: 'lecturer' },
    { id: IDS.srcStage, label: 'Stage', block: 'camera', kind: 'crop', cameraId: IDS.camA, targetId: IDS.tgtStage, art: 'room' },
    { id: IDS.srcScreen, label: 'Main screen', block: 'camera', kind: 'board', cameraId: IDS.camA, targetId: IDS.tgtScreen, art: 'slides' },
    { id: IDS.srcMic, label: 'Aisle microphone', block: 'camera', kind: 'crop', cameraId: IDS.camB, targetId: IDS.tgtMic, art: 'trainer' },
    { id: IDS.srcSlides, label: 'Slides', block: 'hub', kind: 'media', assetId: 'asset-slides', art: 'slides' },
  ],
  scenes: [
    {
      id: IDS.sceneLecture,
      tiles: [
        { sourceId: IDS.srcLecturer, pinned: true },
        { sourceId: IDS.srcStage, pinned: false },
        { sourceId: IDS.srcSlides, pinned: false },
      ],
    },
    {
      id: IDS.sceneSlides,
      tiles: [
        { sourceId: IDS.srcSlides, pinned: true },
        { sourceId: IDS.srcLecturer, pinned: false },
        { sourceId: IDS.srcScreen, pinned: false },
      ],
    },
    {
      id: IDS.sceneQuestions,
      tiles: [
        { sourceId: IDS.srcMic, pinned: true },
        { sourceId: IDS.srcStage, pinned: false },
        { sourceId: IDS.srcSlides, pinned: false },
      ],
    },
  ],
  roles: [
    { id: IDS.roleLecturer, label: 'Lecturer', app: 'room-control' },
    { id: IDS.roleProducer, label: 'Producer', app: 'room-control' },
    { id: IDS.roleViewer, label: 'Viewer', app: 'viewer' },
  ],
  modes: [
    {
      id: IDS.modeLecture,
      label: 'Lecture',
      sceneId: IDS.sceneLecture,
      offeredSourceIds: [],
      permission: { [IDS.roleLecturer]: 'locked', [IDS.roleProducer]: 'arrange', [IDS.roleViewer]: 'locked' },
    },
    {
      id: IDS.modeSlides,
      label: 'Slides',
      sceneId: IDS.sceneSlides,
      offeredSourceIds: [IDS.srcSlides, IDS.srcScreen, IDS.srcLecturer],
      permission: { [IDS.roleLecturer]: 'locked', [IDS.roleProducer]: 'arrange', [IDS.roleViewer]: 'choose' },
    },
    {
      id: IDS.modeQuestions,
      label: 'Questions',
      sceneId: IDS.sceneQuestions,
      offeredSourceIds: [],
      permission: { [IDS.roleLecturer]: 'locked', [IDS.roleProducer]: 'arrange', [IDS.roleViewer]: 'locked' },
    },
  ],
  notes: [
    'The front rows of the audience are a Keep-out area. No View shows their faces.',
    'Questions are taken at the aisle microphone only. Someone asking from a seat is not on camera.',
    'The lecturer View assumes the lecturer stays at the lectern. Walking across the stage leaves the frame.',
  ],
  assumptions: [
    'The slides reach the stream as a media Source from the lectern computer (assumed).',
    'This Design records nothing. Recording the lecture would need an SDK control to start and stop it (assumed).',
    'Positions come from published plans of the hall. Balcony heights and the screen height are estimates. The integrator measures them before approval.',
    'The smallest slide text is taken as 6 inches tall on the main screen (about 20 point on a slide this size).',
  ],
};

// These illustrations are independent of the measured Design and never feed the Checks.
export const hallPanoramas: ReadyPanos = {
  id: 'hall-illustrations',
  generated: true,
  credit: 'AI reconstruction from public references. Room details are approximate.',
  spots: [
    { id: 'aisle', label: 'Centre aisle', url: '/room3d/panos/hall/aisle.png', eye: hallPoint(10, REAR, 5.4), headingDeg: AXIS },
    { id: 'stage', label: 'On stage', url: '/room3d/panos/hall/stage.png', eye: onStage(3, 0, STAGE.platformFt + 5.4), headingDeg: REAR },
  ],
};
