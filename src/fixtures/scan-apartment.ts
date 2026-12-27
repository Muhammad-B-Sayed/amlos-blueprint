// A Design that matches the sample scan in public/room3d/scans/apartment.sog: the living and
// dining room of a captured apartment, used here by a made-up interiors studio, Calder Row
// Interiors, for hybrid design reviews with remote clients and a remote contractor.
// Origin is the front-left floor corner of the room. x runs across (0 to 19.4 ft), y runs from
// the front wall toward the rear wall (0 to 24.4 ft), z is height above the floor.
// Front wall: white, three framed prints, a counter-height table at its left end.
// Rear wall: stone, the wall screen on the left, a doorway to the right of it.
// Left wall: the arched doorway to the bedrooms; in front of it the room opens to the kitchen.
// Right wall: a glass wall onto the patio.
// Every position below was measured on the scan through scanApartmentCalibration.
// In this draft the arch to the bedroom hall shows in the Room View, so the keep-out Check fails.
// The fix "Trim the room View short of the arch" clears it and every Check then passes.
import type { Design } from '../contract';

/** Where the sample scan lives and who made it. Shown wherever the scan is. */
export const SCAN_APARTMENT_CREDIT = {
  url: '/room3d/scans/apartment.sog',
  title: 'SA3D_R&D_XP47',
  author: 'Stephane Agullo',
  authorUrl: 'https://sa3d.fr',
  sourceUrl: 'https://superspl.at/view?id=cdcec084',
  licence: 'CC-BY-4.0',
  label: 'Sample scan',
} as const;

// ---------- calibration ----------
//
// Raw scan coordinates (as SplatMesh reads them) to the app's three.js space, in feet, where the
// Design point (x, y, z) sits at three.js [x, z, y]. Applied in this order:
//   1. turn the scan upright: rotate pi about x (the file stores y down),
//   2. yaw about the vertical (three.js y) so the walls run along the axes,
//   3. move the front-left floor corner to the origin (originScan, in scan units, after steps 1 and 2),
//   4. scale scan units (metres) to feet.
// So app = ftPerUnit * (Ry(yaw) * Rx(pi) * raw - originScan).

const YAW_DEG = -0.855;
const FT_PER_UNIT = 3.28084;
const ORIGIN_SCAN: [number, number, number] = [-11.36, 0, 0.47];

/** Column-major 4x4 (three.js Matrix4.fromArray order) for the steps above. */
export function calibrationMatrix(yawDeg: number, ftPerUnit: number, originScan: [number, number, number]): number[] {
  const a = (yawDeg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const k = ftPerUnit;
  const [ox, oy, oz] = originScan;
  // Rows of k * Ry(a) * Rx(pi), then the translation -k * originScan.
  const rows = [
    [k * c, 0, -k * s, -k * ox],
    [0, -k, 0, -k * oy],
    [-k * s, 0, -k * c, -k * oz],
    [0, 0, 0, 1],
  ];
  const out: number[] = [];
  for (let col = 0; col < 4; col++) for (let row = 0; row < 4; row++) out.push(rows[row][col] + 0); // + 0 turns -0 into 0
  return out;
}

export const scanApartmentCalibration = {
  scanUrl: SCAN_APARTMENT_CREDIT.url,
  /** Step 1: rotation about x, radians. */
  flipXRad: Math.PI,
  /** Step 2: yaw about the vertical (three.js y), degrees, after the flip. */
  yawDeg: YAW_DEG,
  /** Step 3: the front-left floor corner in the upright, yawed scan, scan units. */
  originScan: ORIGIN_SCAN,
  /** Step 4: the scan is in metres. */
  ftPerUnit: FT_PER_UNIT,
  /** The same four steps as one matrix: raw scan coordinates to three.js feet. */
  matrix: calibrationMatrix(YAW_DEG, FT_PER_UNIT, ORIGIN_SCAN),
  /** The room box the Design uses, in feet. */
  room: { widthFt: 19.4, depthFt: 24.4, ceilingFt: 10.7 },
  /** How the scale was settled: real heights read off the scan, in scan units. */
  scaleReferences: [
    { what: 'Kitchen counter top', measured: 0.91, expectedIn: 36 },
    { what: 'Dining table top', measured: 0.76, expectedIn: 30 },
    { what: 'Doorway in the rear wall, height', measured: 2.1, expectedIn: 82 },
  ],
} as const;

// ---------- the Design ----------

export const SCAN_APARTMENT_IDS = {
  camA: 'cam-a',
  camB: 'cam-b',
  sceneWalkthrough: 'scene-walkthrough',
  sceneScreen: 'scene-screen-review',
  modeWalkthrough: 'mode-walkthrough',
  modeScreen: 'mode-screen-review',
  roleLead: 'role-lead-designer',
  roleClient: 'role-client',
  roleContractor: 'role-contractor',
  tgtTable: 'tgt-table',
  tgtPresenter: 'tgt-presenter',
  tgtScreen: 'tgt-screen',
  tgtRoom: 'tgt-room',
  koArch: 'ko-arch',
  srcTable: 'src-table',
  srcPresenter: 'src-presenter',
  srcScreen: 'src-wall-screen',
  srcRoom: 'src-room',
  srcDrawings: 'src-drawings',
} as const;

const IDS = SCAN_APARTMENT_IDS;

export const scanApartment: Design = {
  id: 'design-scan-apartment',
  version: 1,
  status: 'draft',
  template: 'design-review',
  brand: { name: 'Calder Row Interiors', logoAssetId: null, logoCorner: 'br' },
  room: {
    widthFt: 19.4,
    depthFt: 24.4,
    ceilingFt: 10.7,
    targets: [
      // The middle of the long dining table, where samples are laid out. The table top is
      // 37 in wide, 2.5 ft high, and runs from 0.7 to 10.6 ft from the front wall at x 9.4 to 12.4.
      { id: IDS.tgtTable, label: 'Table top', kind: 'object', xFt: 10.9, yFt: 5.7, zFt: 2.5, widthIn: 37, heightIn: 24 },
      // The presenter, head and shoulders, in the middle chair on the table's left side.
      { id: IDS.tgtPresenter, label: 'Presenter', kind: 'person', xFt: 8.5, yFt: 5.7, zFt: 4, widthIn: 24, heightIn: 18 },
      // The wall screen on the rear wall, a 55-inch class screen, 47 x 26 in, centre 3.6 ft up.
      // Drawing labels on it are about 1 inch tall.
      { id: IDS.tgtScreen, label: 'Wall screen', kind: 'board', xFt: 5.9, yFt: 24.3, zFt: 3.6, widthIn: 47, heightIn: 26, textHeightIn: 1 },
      // The Room View, drawn across the living area toward the rear wall.
      { id: IDS.tgtRoom, label: 'Room', kind: 'room', xFt: 8, yFt: 16, zFt: 4.5, widthIn: 216, heightIn: 96 },
    ],
    keepOut: [
      // The arched doorway in the left wall, to a hall with wardrobes. 3.7 ft wide, 7.9 ft to the crown.
      { id: IDS.koArch, label: 'Arch to the bedroom hall', xFt: 0, yFt: 10.6, widthFt: 0.8, depthFt: 3.7, heightFt: 7.9 },
    ],
  },
  cameras: [
    {
      // Front wall, right end, between the last print and the glass wall, looking into the room.
      id: IDS.camA,
      label: 'Camera A',
      model: 'CR-N300',
      xFt: 17.5,
      yFt: 0.3,
      zFt: 8,
      framings: [
        { sceneId: IDS.sceneWalkthrough, targetIds: [IDS.tgtRoom], zoom: 1.2 },
        { sceneId: IDS.sceneScreen, targetIds: [IDS.tgtScreen], zoom: 6 },
      ],
    },
    {
      // Rear wall, stone, right of the doorway, looking down the table toward the front wall.
      id: IDS.camB,
      label: 'Camera B',
      model: 'CR-N300',
      xFt: 16.5,
      yFt: 24.1,
      zFt: 8,
      framings: [
        { sceneId: IDS.sceneWalkthrough, targetIds: [IDS.tgtTable, IDS.tgtPresenter], zoom: 3.4 },
        { sceneId: IDS.sceneScreen, targetIds: [IDS.tgtTable, IDS.tgtPresenter], zoom: 3.4 },
      ],
    },
  ],
  sources: [
    { id: IDS.srcRoom, label: 'Room', block: 'camera', kind: 'crop', cameraId: IDS.camA, targetId: IDS.tgtRoom, art: 'room' },
    { id: IDS.srcScreen, label: 'Wall screen', block: 'camera', kind: 'board', cameraId: IDS.camA, targetId: IDS.tgtScreen, art: 'slides' },
    { id: IDS.srcTable, label: 'Table top', block: 'camera', kind: 'crop', cameraId: IDS.camB, targetId: IDS.tgtTable, art: 'mockup' },
    { id: IDS.srcPresenter, label: 'Presenter', block: 'camera', kind: 'crop', cameraId: IDS.camB, targetId: IDS.tgtPresenter, art: 'trainer' },
    { id: IDS.srcDrawings, label: 'Drawing set', block: 'hub', kind: 'media', assetId: 'asset-drawings', art: 'chart' },
  ],
  scenes: [
    {
      id: IDS.sceneWalkthrough,
      tiles: [
        { sourceId: IDS.srcRoom, pinned: true },
        { sourceId: IDS.srcTable, pinned: true },
        { sourceId: IDS.srcPresenter, pinned: false },
        { sourceId: IDS.srcDrawings, pinned: false },
      ],
    },
    {
      id: IDS.sceneScreen,
      tiles: [
        { sourceId: IDS.srcScreen, pinned: true },
        { sourceId: IDS.srcTable, pinned: false },
        { sourceId: IDS.srcPresenter, pinned: false },
        { sourceId: IDS.srcDrawings, pinned: false },
      ],
    },
  ],
  roles: [
    { id: IDS.roleLead, label: 'Lead designer', app: 'room-control' },
    { id: IDS.roleClient, label: 'Client', app: 'viewer' },
    { id: IDS.roleContractor, label: 'Contractor', app: 'viewer' },
  ],
  modes: [
    {
      id: IDS.modeWalkthrough,
      label: 'Walkthrough',
      sceneId: IDS.sceneWalkthrough,
      offeredSourceIds: [IDS.srcTable, IDS.srcPresenter, IDS.srcDrawings],
      permission: { [IDS.roleLead]: 'choose', [IDS.roleClient]: 'choose', [IDS.roleContractor]: 'locked' },
    },
    {
      id: IDS.modeScreen,
      label: 'Screen review',
      sceneId: IDS.sceneScreen,
      offeredSourceIds: [IDS.srcScreen, IDS.srcTable, IDS.srcPresenter, IDS.srcDrawings],
      permission: { [IDS.roleLead]: 'arrange', [IDS.roleClient]: 'arrange', [IDS.roleContractor]: 'choose' },
    },
  ],
  notes: [
    'This Design is laid over a sample scan of a real apartment. Positions come from the scan, not from a site visit.',
    'The arch to the bedroom hall is a Keep-out area. No View may show it.',
    'The doorway in the rear wall is left visible. Mark it Keep-out too if it leads to private rooms.',
    'The contractor is Locked in Walkthrough and sees only the Scene tiles.',
    'Close-ups assume the samples stay in the middle of the table. Moving them means reframing Camera B.',
  ],
  assumptions: [
    'The drawing set is shared to the meeting as a media Source from the lead designer\'s laptop (assumed).',
    'The room control app can ask a camera to refocus (assumed).',
    'This Design records nothing. Recording later would need an SDK control to start and stop it (assumed).',
    'Room size and positions are read off the sample scan to about 2 inches. The integrator measures them before approval.',
    'Drawing labels on the wall screen are modelled at 1 inch tall. Smaller labels need Camera A zoomed further in.',
  ],
};
