// The ready Design for the made-up Thornvale University chemistry lecture room.
// Origin is the front-left corner of the room. x runs across (0 to 30 ft), y runs from
// the front wall toward the rear wall (0 to 24 ft), z is height above the floor.
// Two Modes. Lecture is one fixed Scene, Locked for students. Lab adds a bench camera
// that supplies three crops from one framing, and students Choose among four Views.
// Every number here is checked with src/optics in classroom.test.ts.
import type { Design } from '../contract';

export const CLASSROOM_IDS = {
  camA: 'cam-a',
  camB: 'cam-b',
  camBench: 'cam-bench',
  sceneLecture: 'scene-lecture',
  sceneLab: 'scene-lab',
  modeLecture: 'mode-lecture',
  modeLab: 'mode-lab',
  roleLecturer: 'role-lecturer',
  roleStudent: 'role-student',
  tgtLecturer: 'tgt-lecturer',
  tgtBoard: 'tgt-blackboard',
  tgtBench: 'tgt-bench',
  tgtHands: 'tgt-bench-hands',
  tgtMeter: 'tgt-ph-meter',
  koSeating: 'ko-seating',
  srcLecturer: 'src-lecturer',
  srcBoard: 'src-blackboard',
  srcSlides: 'src-slides',
  srcBench: 'src-bench',
  srcHands: 'src-bench-hands',
  srcMeter: 'src-ph-meter',
} as const;

const IDS = CLASSROOM_IDS;

export const classroom: Design = {
  id: 'design-classroom',
  version: 1,
  status: 'draft',
  template: 'classroom',
  brand: { name: 'Thornvale University', logoAssetId: null, logoCorner: 'tl' },
  room: {
    widthFt: 30,
    depthFt: 24,
    ceilingFt: 11,
    targets: [
      // The lecturer at the lecture desk, front left, head and shoulders. 13.6 ft from Camera B.
      { id: IDS.tgtLecturer, label: 'Lecturer', kind: 'person', xFt: 9, yFt: 4, zFt: 5.4, widthIn: 24, heightIn: 20 },
      // Blackboard, 12 ft wide, centred on the front wall. 24.3 ft from Camera A.
      // No textHeightIn, so the default writing height of 1.5 in applies.
      { id: IDS.tgtBoard, label: 'Blackboard', kind: 'board', xFt: 15, yFt: 0, zFt: 5.5, widthIn: 144, heightIn: 48 },
      // Demo bench top, front right. The bench camera sees it side on, so width runs along y.
      { id: IDS.tgtBench, label: 'Demo bench', kind: 'object', xFt: 21, yFt: 5, zFt: 3.2, widthIn: 40, heightIn: 20 },
      // The lecturer's hands at the bench, toward the front end of it.
      { id: IDS.tgtHands, label: 'Hands at the bench', kind: 'hand', xFt: 21, yFt: 4.2, zFt: 3.3, widthIn: 16, heightIn: 10 },
      // The pH meter display, toward the rear end of the bench.
      { id: IDS.tgtMeter, label: 'pH meter', kind: 'object', xFt: 21, yFt: 6, zFt: 3.5, widthIn: 14, heightIn: 10 },
    ],
    keepOut: [
      // Student seating, from 10 ft back to the rear wall. Seated heads stay under 4.5 ft.
      { id: IDS.koSeating, label: 'Student seating', xFt: 3, yFt: 10, widthFt: 24, depthFt: 13, heightFt: 4.5 },
    ],
  },
  cameras: [
    {
      // Rear wall, centred, high enough to see over the students' heads.
      id: IDS.camA,
      label: 'Camera A',
      model: 'CR-N300',
      xFt: 15,
      yFt: 24,
      zFt: 9.5,
      framings: [
        { sceneId: IDS.sceneLecture, targetIds: [IDS.tgtBoard], zoom: 2 },
        { sceneId: IDS.sceneLab, targetIds: [IDS.tgtBoard], zoom: 2 },
      ],
    },
    {
      // Left wall, beside the front row, facing the lecture desk.
      id: IDS.camB,
      label: 'Camera B',
      model: 'CR-N300',
      xFt: 0,
      yFt: 14,
      zFt: 7.5,
      framings: [
        { sceneId: IDS.sceneLecture, targetIds: [IDS.tgtLecturer], zoom: 4 },
        { sceneId: IDS.sceneLab, targetIds: [IDS.tgtLecturer], zoom: 4 },
      ],
    },
    {
      // Right wall, level with the bench. One framing covers the bench, the hands and the meter.
      id: IDS.camBench,
      label: 'Bench camera',
      model: 'CR-N300',
      xFt: 30,
      yFt: 5,
      zFt: 7,
      framings: [
        { sceneId: IDS.sceneLecture, targetIds: [IDS.tgtBench, IDS.tgtHands, IDS.tgtMeter], zoom: 3 },
        { sceneId: IDS.sceneLab, targetIds: [IDS.tgtBench, IDS.tgtHands, IDS.tgtMeter], zoom: 3 },
      ],
    },
  ],
  sources: [
    { id: IDS.srcLecturer, label: 'Lecturer', block: 'camera', kind: 'crop', cameraId: IDS.camB, targetId: IDS.tgtLecturer, art: 'lecturer' },
    { id: IDS.srcBoard, label: 'Blackboard', block: 'camera', kind: 'board', cameraId: IDS.camA, targetId: IDS.tgtBoard, art: 'blackboard' },
    { id: IDS.srcSlides, label: 'Slides', block: 'hub', kind: 'media', assetId: 'asset-slides', art: 'slides' },
    { id: IDS.srcBench, label: 'Demo bench', block: 'camera', kind: 'crop', cameraId: IDS.camBench, targetId: IDS.tgtBench, art: 'bench' },
    { id: IDS.srcHands, label: 'Hands at the bench', block: 'camera', kind: 'crop', cameraId: IDS.camBench, targetId: IDS.tgtHands, art: 'bench-hands' },
    { id: IDS.srcMeter, label: 'pH meter', block: 'camera', kind: 'crop', cameraId: IDS.camBench, targetId: IDS.tgtMeter, art: 'instrument' },
  ],
  scenes: [
    {
      id: IDS.sceneLecture,
      tiles: [
        { sourceId: IDS.srcLecturer, pinned: false },
        { sourceId: IDS.srcBoard, pinned: false },
        { sourceId: IDS.srcSlides, pinned: false },
      ],
    },
    {
      id: IDS.sceneLab,
      tiles: [
        { sourceId: IDS.srcHands, pinned: true },
        { sourceId: IDS.srcMeter, pinned: false },
        { sourceId: IDS.srcBench, pinned: false },
        { sourceId: IDS.srcSlides, pinned: false },
      ],
    },
  ],
  roles: [
    { id: IDS.roleLecturer, label: 'Lecturer', app: 'room-control' },
    { id: IDS.roleStudent, label: 'Student', app: 'viewer' },
  ],
  modes: [
    {
      id: IDS.modeLecture,
      label: 'Lecture',
      sceneId: IDS.sceneLecture,
      offeredSourceIds: [],
      permission: { [IDS.roleStudent]: 'locked', [IDS.roleLecturer]: 'locked' },
    },
    {
      id: IDS.modeLab,
      label: 'Lab',
      sceneId: IDS.sceneLab,
      offeredSourceIds: [IDS.srcMeter, IDS.srcBench, IDS.srcSlides, IDS.srcLecturer],
      permission: { [IDS.roleStudent]: 'choose', [IDS.roleLecturer]: 'choose' },
    },
  ],
  notes: [
    'Student seating is a Keep-out area. No View shows seated students.',
    'The lecturer View assumes the lecturer stays at the lecture desk. Walking away leaves the frame.',
  ],
  assumptions: [
    'The room control app can ask a camera to refocus (assumed).',
    'This Design records nothing. Recording later would need an SDK control to start and stop it (assumed).',
    'Room size, camera heights, the bench position and the desk position come from the template. The integrator measures them before approval.',
    'Chalk writing is taken as 1.5 inches tall. Smaller writing may not read well.',
  ],
};
