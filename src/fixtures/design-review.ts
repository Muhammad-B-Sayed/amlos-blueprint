// The ready Design for a made-up pump maker, Quarlow Pumps, reviewing a new pump housing.
// Origin is the front-left corner of the room. x runs across (0 to 24 ft), y runs from
// the front wall toward the rear wall (0 to 18 ft), z is height above the floor.
// A physical mock-up on the review table sits beside its 3D model and the test charts.
// Engineers get Choose in Walkthrough and Arrange in Open review. The supplier is Locked,
// so they see only the Scene's tiles. A shelf of unreleased parts is a Keep-out area.
// Every number here is checked with src/optics in design-review.test.ts.
import type { Design } from '../contract';

export const DESIGN_REVIEW_IDS = {
  camA: 'cam-a',
  camB: 'cam-b',
  camC: 'cam-c',
  sceneWalkthrough: 'scene-walkthrough',
  sceneOpen: 'scene-open-review',
  modeWalkthrough: 'mode-walkthrough',
  modeOpen: 'mode-open-review',
  roleLead: 'role-review-lead',
  roleEngineer: 'role-engineer',
  roleSupplier: 'role-supplier',
  tgtMockup: 'tgt-mockup',
  tgtSeal: 'tgt-seal',
  tgtConnector: 'tgt-connector',
  tgtCharts: 'tgt-charts',
  koShelf: 'ko-shelf',
  srcMockup: 'src-mockup',
  srcSeal: 'src-seal',
  srcConnector: 'src-connector',
  srcModel: 'src-model-3d',
  srcCharts: 'src-test-charts',
} as const;

const IDS = DESIGN_REVIEW_IDS;

export const designReview: Design = {
  id: 'design-design-review',
  version: 1,
  status: 'draft',
  template: 'design-review',
  brand: { name: 'Quarlow Pumps', logoAssetId: null, logoCorner: 'br' },
  room: {
    widthFt: 24,
    depthFt: 18,
    ceilingFt: 10,
    targets: [
      // The pump housing mock-up on the review table, centred across, 10 ft from the front wall.
      { id: IDS.tgtMockup, label: 'Pump mock-up', kind: 'object', xFt: 12, yFt: 10, zFt: 3.8, widthIn: 30, heightIn: 24 },
      // Two details on the mock-up's front face, the seal on the left and the connector on the right.
      { id: IDS.tgtSeal, label: 'Seal', kind: 'object', xFt: 11.4, yFt: 9, zFt: 4, widthIn: 10, heightIn: 6 },
      { id: IDS.tgtConnector, label: 'Connector', kind: 'object', xFt: 12.6, yFt: 9, zFt: 3.6, widthIn: 10, heightIn: 6 },
      // Printed test charts pinned to a board on the left wall. Width runs along the wall.
      // No textHeightIn, so the default writing height of 1.5 in applies.
      { id: IDS.tgtCharts, label: 'Test charts', kind: 'board', xFt: 0, yFt: 8, zFt: 5, widthIn: 72, heightIn: 36 },
    ],
    keepOut: [
      // Shelf of unreleased parts on the right wall, toward the rear.
      { id: IDS.koShelf, label: 'Shelf of unreleased parts', xFt: 22.5, yFt: 11, widthFt: 1.5, depthFt: 6, heightFt: 7 },
    ],
  },
  cameras: [
    {
      // Rear wall, centred, looking down at the whole mock-up.
      id: IDS.camA,
      label: 'Camera A',
      model: 'CR-N300',
      xFt: 12,
      yFt: 18,
      zFt: 7.5,
      framings: [
        { sceneId: IDS.sceneWalkthrough, targetIds: [IDS.tgtMockup], zoom: 1.75 },
        { sceneId: IDS.sceneOpen, targetIds: [IDS.tgtMockup], zoom: 1.75 },
      ],
    },
    {
      // Front wall, centred, facing the mock-up's front face. One framing holds both close-ups.
      id: IDS.camB,
      label: 'Camera B',
      model: 'CR-N300',
      xFt: 12,
      yFt: 0,
      zFt: 6,
      framings: [
        { sceneId: IDS.sceneWalkthrough, targetIds: [IDS.tgtSeal, IDS.tgtConnector], zoom: 4.5 },
        { sceneId: IDS.sceneOpen, targetIds: [IDS.tgtSeal, IDS.tgtConnector], zoom: 4.5 },
      ],
    },
    {
      // Right wall, toward the front, looking across the room at the chart board.
      id: IDS.camC,
      label: 'Camera C',
      model: 'CR-N300',
      xFt: 24,
      yFt: 4,
      zFt: 7.5,
      framings: [
        { sceneId: IDS.sceneWalkthrough, targetIds: [IDS.tgtCharts], zoom: 3 },
        { sceneId: IDS.sceneOpen, targetIds: [IDS.tgtCharts], zoom: 3 },
      ],
    },
  ],
  sources: [
    { id: IDS.srcMockup, label: 'Pump mock-up', block: 'camera', kind: 'crop', cameraId: IDS.camA, targetId: IDS.tgtMockup, art: 'mockup' },
    { id: IDS.srcSeal, label: 'Seal close-up', block: 'camera', kind: 'crop', cameraId: IDS.camB, targetId: IDS.tgtSeal, art: 'mockup' },
    { id: IDS.srcConnector, label: 'Connector close-up', block: 'camera', kind: 'crop', cameraId: IDS.camB, targetId: IDS.tgtConnector, art: 'mockup' },
    { id: IDS.srcModel, label: '3D model', block: 'hub', kind: 'media', assetId: 'asset-model-3d', art: 'model-3d' },
    { id: IDS.srcCharts, label: 'Test charts', block: 'camera', kind: 'board', cameraId: IDS.camC, targetId: IDS.tgtCharts, art: 'chart' },
  ],
  scenes: [
    {
      id: IDS.sceneWalkthrough,
      tiles: [
        { sourceId: IDS.srcMockup, pinned: true },
        { sourceId: IDS.srcModel, pinned: true },
        { sourceId: IDS.srcCharts, pinned: false },
        { sourceId: IDS.srcSeal, pinned: false },
      ],
    },
    {
      id: IDS.sceneOpen,
      tiles: [
        { sourceId: IDS.srcMockup, pinned: false },
        { sourceId: IDS.srcModel, pinned: false },
        { sourceId: IDS.srcSeal, pinned: false },
        { sourceId: IDS.srcConnector, pinned: false },
      ],
    },
  ],
  roles: [
    { id: IDS.roleLead, label: 'Review lead', app: 'room-control' },
    { id: IDS.roleEngineer, label: 'Engineer', app: 'viewer' },
    { id: IDS.roleSupplier, label: 'Supplier', app: 'viewer' },
  ],
  modes: [
    {
      id: IDS.modeWalkthrough,
      label: 'Walkthrough',
      sceneId: IDS.sceneWalkthrough,
      offeredSourceIds: [IDS.srcCharts, IDS.srcSeal, IDS.srcConnector],
      permission: { [IDS.roleEngineer]: 'choose', [IDS.roleSupplier]: 'locked', [IDS.roleLead]: 'choose' },
    },
    {
      id: IDS.modeOpen,
      label: 'Open review',
      sceneId: IDS.sceneOpen,
      offeredSourceIds: [IDS.srcMockup, IDS.srcModel, IDS.srcSeal, IDS.srcConnector, IDS.srcCharts],
      permission: { [IDS.roleEngineer]: 'arrange', [IDS.roleSupplier]: 'locked', [IDS.roleLead]: 'arrange' },
    },
  ],
  notes: [
    'The shelf of unreleased parts is a Keep-out area. No View shows it.',
    'The supplier is Locked in both Modes, so they see only the Scene tiles and never pick other Views.',
    'Close-ups assume the mock-up stays where it is on the table. Moving it means reframing Camera B.',
  ],
  assumptions: [
    'The 3D model is shared to the meeting as a media Source from a design workstation (assumed).',
    'The room control app can ask a camera to refocus (assumed).',
    'This Design records nothing. Recording later would need an SDK control to start and stop it (assumed).',
    'Room size, camera heights and the table position come from the template. The integrator measures them before approval.',
    'Test chart text is modelled at 1.5 inches tall. Smaller printed labels (under about 0.7 inches) drop below the 20-pixel legibility line, so the integrator checks a real chart on Camera C on site.',
  ],
};
