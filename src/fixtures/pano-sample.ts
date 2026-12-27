// A Design sized to the sample 360 photo in public/room3d/panos/poly-haven-studio.jpg: the Poly Haven
// studio, a home office with a long desk under the front windows, a folding side table by the right
// window, a double door in the rear wall and a glass door onto a patio in the left wall. Used by the
// 360 photos look. Not in FIXTURES; room.html opens it as an example.
// Origin is the front-left floor corner. x runs across (0 to ROOM.widthFt), y from the front wall
// (the desks) toward the rear wall (the double door), z is height above the floor.
// The room size and the spot were measured off the photo: the four corners' directions give the
// room's shape, and the desk (30 in high) and the doorway set the scale. The line-up helper
// (?panoTune=1) then settled the spot. Everything is within about half a foot, not surveyed.
import type { Design } from '../contract';
import type { ReadyPanos } from '../ui/room3d/RoomScene';

/** Who made the photo, shown whenever it is on screen. */
export const PANO_SAMPLE_CREDIT = {
  title: 'Poly Haven Studio',
  author: 'Greg Zaal',
  sourceUrl: 'https://polyhaven.com/a/poly_haven_studio',
  licence: 'CC0',
  line: 'Sample 360 photo: Poly Haven Studio by Greg Zaal, Poly Haven, CC0',
} as const;

/** The room box the Design uses, in feet, as read off the photo. */
export const PANO_SAMPLE_ROOM = { widthFt: 22.25, depthFt: 16.5, ceilingFt: 11 } as const;

export const PANO_SAMPLE_IDS = {
  camA: 'cam-a',
  camB: 'cam-b',
  scene: 'scene-studio-call',
  mode: 'mode-studio-call',
  roleHost: 'role-host',
  roleGuest: 'role-guest',
  tgtDesk: 'tgt-main-desk',
  tgtPerson: 'tgt-person',
  tgtSide: 'tgt-side-table',
  koDoor: 'ko-house-door',
  srcDesk: 'src-desk',
  srcPerson: 'src-person',
  srcSide: 'src-side-table',
  srcSlides: 'src-slides',
  spotMiddle: 'spot-middle',
} as const;

const IDS = PANO_SAMPLE_IDS;

/** The 360 photos for this room: one spot, where the photographer's tripod stood. */
export const panoSample: ReadyPanos = {
  id: 'sample:poly-haven-studio',
  credit: PANO_SAMPLE_CREDIT.line,
  spots: [
    {
      id: IDS.spotMiddle,
      label: 'Middle of the studio',
      url: '/room3d/panos/poly-haven-studio.jpg',
      eye: { xFt: 11, yFt: 9.75, zFt: 3.75 },
      headingDeg: 49.7,
    },
  ],
};

export const panoSampleDesign: Design = {
  id: 'design-pano-sample',
  version: 1,
  status: 'draft',
  template: 'design-review',
  brand: { name: 'Studio sample', logoAssetId: null, logoCorner: 'br' },
  room: {
    ...PANO_SAMPLE_ROOM,
    targets: [
      // The middle of the long desk under the front windows, below the two big monitors. 30 in high.
      { id: IDS.tgtDesk, label: 'Main desk', kind: 'object', xFt: 12, yFt: 1.4, zFt: 2.45, widthIn: 72, heightIn: 30 },
      // Someone in the chair at the main desk, head and shoulders.
      { id: IDS.tgtPerson, label: 'Person at the main desk', kind: 'person', xFt: 11.75, yFt: 4, zFt: 4, widthIn: 24, heightIn: 18 },
      // The white folding table by the right window, with the black chair in front of it.
      { id: IDS.tgtSide, label: 'Side table', kind: 'object', xFt: 20.25, yFt: 9, zFt: 2.4, widthIn: 24, heightIn: 40 },
    ],
    keepOut: [
      // The double door in the rear wall, open onto the rest of the house. No View may show it.
      { id: IDS.koDoor, label: 'Door to the house', xFt: 10.25, yFt: 15.75, widthFt: 4.75, depthFt: 0.75, heightFt: 8.25 },
    ],
  },
  cameras: [
    {
      // Rear wall, above the bookshelf right of the double door, looking down at the main desk.
      id: IDS.camA,
      label: 'Camera A',
      model: 'CR-N300',
      xFt: 20,
      yFt: 16.2,
      zFt: 8.75,
      framings: [{ sceneId: IDS.scene, targetIds: [IDS.tgtDesk, IDS.tgtPerson], zoom: 2.8 }],
    },
    {
      // Left wall, between the patio door and the front corner, looking across at the side table.
      id: IDS.camB,
      label: 'Camera B',
      model: 'CR-N300',
      xFt: 0.3,
      yFt: 4.5,
      zFt: 8.5,
      framings: [{ sceneId: IDS.scene, targetIds: [IDS.tgtSide], zoom: 4 }],
    },
  ],
  sources: [
    { id: IDS.srcDesk, label: 'Main desk', block: 'camera', kind: 'crop', cameraId: IDS.camA, targetId: IDS.tgtDesk, art: 'mockup' },
    { id: IDS.srcPerson, label: 'Person at the desk', block: 'camera', kind: 'crop', cameraId: IDS.camA, targetId: IDS.tgtPerson, art: 'lecturer' },
    { id: IDS.srcSide, label: 'Side table', block: 'camera', kind: 'crop', cameraId: IDS.camB, targetId: IDS.tgtSide, art: 'bench' },
    { id: IDS.srcSlides, label: 'Shared slides', block: 'hub', kind: 'media', assetId: 'asset-slides', art: 'slides' },
  ],
  scenes: [
    {
      id: IDS.scene,
      tiles: [
        { sourceId: IDS.srcPerson, pinned: true },
        { sourceId: IDS.srcDesk, pinned: true },
        { sourceId: IDS.srcSide, pinned: false },
        { sourceId: IDS.srcSlides, pinned: false },
      ],
    },
  ],
  roles: [
    { id: IDS.roleHost, label: 'Host', app: 'room-control' },
    { id: IDS.roleGuest, label: 'Remote guest', app: 'viewer' },
  ],
  modes: [
    {
      id: IDS.mode,
      label: 'Studio call',
      sceneId: IDS.scene,
      offeredSourceIds: [IDS.srcPerson, IDS.srcDesk, IDS.srcSide, IDS.srcSlides],
      permission: { [IDS.roleHost]: 'arrange', [IDS.roleGuest]: 'choose' },
    },
  ],
  notes: [
    'This Design is laid over a sample 360 photo of a real office. Positions come from the photo, not from a site visit.',
    'The double door in the rear wall leads to the rest of the house. It is a Keep-out area, so no View may show it.',
  ],
  assumptions: [
    'Room size and positions are read off one 360 photo to about half a foot. The integrator measures them before approval.',
    'The shared slides come from the host\'s laptop as a media Source (assumed).',
  ],
};
