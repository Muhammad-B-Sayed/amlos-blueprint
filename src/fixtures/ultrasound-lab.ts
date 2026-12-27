// The first-draft Design for the made-up ultrasound skills lab, from spec.md.
// Origin is the front-left corner of the room. x runs across (0 to 26 ft), y runs from
// the front wall toward the rear wall (0 to 20 ft), z is height above the floor.
// In this draft the probe hand comes from Camera A, so the crop-sharpness Check fails.
import type { Design } from '../contract';

export const IDS = {
  camA: 'cam-a',
  camB: 'cam-b',
  sceneBriefing: 'scene-briefing',
  sceneScanning: 'scene-scanning',
  modeBriefing: 'mode-briefing',
  modeScanning: 'mode-scanning',
  roleTrainer: 'role-trainer',
  roleTrainee: 'role-trainee',
  tgtHand: 'tgt-hand',
  tgtBoard: 'tgt-board',
  tgtRoom: 'tgt-room',
  tgtTrainer: 'tgt-trainer',
  tgtConsole: 'tgt-console',
  tgtBed: 'tgt-bed',
  koDoor: 'ko-door',
  srcHand: 'src-probe-hand',
  srcScan: 'src-scan-image',
  srcRoom: 'src-room',
  srcBoard: 'src-whiteboard',
  srcSlides: 'src-slides',
  srcTrainer: 'src-trainer',
} as const;

export const ultrasoundLab: Design = {
  id: 'design-ultrasound-lab',
  version: 1,
  status: 'draft',
  template: 'hands-on-training',
  brand: { name: 'Halden Vale Ultrasound', logoAssetId: null, logoCorner: 'tr' },
  room: {
    widthFt: 26,
    depthFt: 20,
    ceilingFt: 10,
    targets: [
      // Probe hand on the practice model, on the bed top. 13.4 ft from Camera A, 13.6 ft from Camera B.
      { id: IDS.tgtHand, label: 'Probe hand', kind: 'hand', xFt: 13, yFt: 8, zFt: 3, widthIn: 10, heightIn: 8 },
      // Whiteboard, 8 ft wide, centred on the front wall. 20.4 ft from Camera A.
      // No textHeightIn, so the default writing height of 1.5 in applies.
      { id: IDS.tgtBoard, label: 'Whiteboard', kind: 'board', xFt: 13, yFt: 0, zFt: 5, widthIn: 96, heightIn: 48 },
      // The Room View, drawn on the front wall plane. 17 ft wide, so with the crop margin it runs
      // from 0.65 to 19.35 ft and stops short of the door at 20 ft.
      { id: IDS.tgtRoom, label: 'Room', kind: 'room', xFt: 10, yFt: 0, zFt: 4.5, widthIn: 204, heightIn: 108 },
      // The trainer, head and shoulders, standing beside the bed on the console side.
      // Small enough to fit Camera B's 6x framing, which is 42 in wide and 24 in tall there.
      { id: IDS.tgtTrainer, label: 'Trainer', kind: 'person', xFt: 16.2, yFt: 8.8, zFt: 5.5, widthIn: 24, heightIn: 18 },
      // Ultrasound console beside the bed on the trainer's side.
      { id: IDS.tgtConsole, label: 'Console', kind: 'object', xFt: 18.2, yFt: 5.3, zFt: 4, widthIn: 24, heightIn: 22 },
      // Bed, centred 13 ft across and 8 ft from the front wall, top surface 3 ft high.
      { id: IDS.tgtBed, label: 'Bed', kind: 'object', xFt: 13, yFt: 8, zFt: 3, widthIn: 36, heightIn: 78 },
    ],
    keepOut: [
      // Corridor door on the front wall, 20 to 23.4 ft from the left.
      { id: IDS.koDoor, label: 'Corridor door', xFt: 20, yFt: 0, widthFt: 3.4, depthFt: 0.5, heightFt: 7 },
    ],
  },
  cameras: [
    {
      id: IDS.camA,
      label: 'Camera A',
      model: 'CR-N300',
      xFt: 13,
      yFt: 20,
      zFt: 9,
      framings: [
        { sceneId: IDS.sceneBriefing, targetIds: [IDS.tgtBoard], zoom: 2.9 },
        { sceneId: IDS.sceneScanning, targetIds: [IDS.tgtHand, IDS.tgtRoom, IDS.tgtBoard], zoom: 1 },
      ],
    },
    {
      id: IDS.camB,
      label: 'Camera B',
      model: 'CR-N300',
      xFt: 0,
      yFt: 8,
      zFt: 7,
      framings: [
        { sceneId: IDS.sceneBriefing, targetIds: [IDS.tgtTrainer], zoom: 6 },
        { sceneId: IDS.sceneScanning, targetIds: [], zoom: 1 },
      ],
    },
  ],
  sources: [
    { id: IDS.srcHand, label: 'Probe hand', block: 'camera', kind: 'crop', cameraId: IDS.camA, targetId: IDS.tgtHand, art: 'probe-hand' },
    { id: IDS.srcScan, label: 'Scan image', block: 'hub', kind: 'device', targetId: IDS.tgtConsole, art: 'scan' },
    { id: IDS.srcRoom, label: 'Room', block: 'camera', kind: 'crop', cameraId: IDS.camA, targetId: IDS.tgtRoom, art: 'room' },
    { id: IDS.srcBoard, label: 'Whiteboard', block: 'camera', kind: 'board', cameraId: IDS.camA, targetId: IDS.tgtBoard, art: 'whiteboard' },
    { id: IDS.srcSlides, label: 'Slides', block: 'hub', kind: 'media', assetId: 'asset-slides', art: 'slides' },
    { id: IDS.srcTrainer, label: 'Trainer', block: 'camera', kind: 'crop', cameraId: IDS.camB, targetId: IDS.tgtTrainer, art: 'trainer' },
  ],
  scenes: [
    {
      id: IDS.sceneBriefing,
      tiles: [
        { sourceId: IDS.srcTrainer, pinned: false },
        { sourceId: IDS.srcBoard, pinned: false },
        { sourceId: IDS.srcSlides, pinned: false },
      ],
    },
    {
      id: IDS.sceneScanning,
      tiles: [
        { sourceId: IDS.srcHand, pinned: true },
        { sourceId: IDS.srcScan, pinned: true },
        { sourceId: IDS.srcRoom, pinned: false },
        { sourceId: IDS.srcBoard, pinned: false },
      ],
    },
  ],
  roles: [
    { id: IDS.roleTrainer, label: 'Trainer', app: 'room-control' },
    { id: IDS.roleTrainee, label: 'Trainee', app: 'viewer' },
  ],
  modes: [
    {
      id: IDS.modeBriefing,
      label: 'Briefing',
      sceneId: IDS.sceneBriefing,
      offeredSourceIds: [],
      permission: { [IDS.roleTrainee]: 'locked', [IDS.roleTrainer]: 'locked' },
    },
    {
      id: IDS.modeScanning,
      label: 'Scanning',
      sceneId: IDS.sceneScanning,
      offeredSourceIds: [IDS.srcRoom, IDS.srcBoard, IDS.srcSlides],
      permission: { [IDS.roleTrainee]: 'arrange', [IDS.roleTrainer]: 'arrange' },
    },
  ],
  notes: ['This Design covers the practice model only. Scanning a person needs your privacy officer first.'],
  assumptions: [
    "The console's video joins through a UVC capture device. Canon's briefing lists third-party cameras via UVC. A capture device counting as one is assumed.",
    'The room control app can ask a camera to refocus (assumed).',
    'This Design records nothing. Recording later would need an SDK control to start and stop it (assumed).',
    'Camera heights and the exact positions of the bed, trainer and console are template estimates. The integrator measures them before approval.',
  ],
};
