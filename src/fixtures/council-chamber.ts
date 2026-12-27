// The council plenary chamber of Leipzig's New Town Hall, set up to stream a council meeting. The
// Design is the room's main rectangle (COUNCIL_CHAMBER.box): origin at the front-left floor corner
// (the north-west corner, by the big door), x across toward the east wall, y from the door wall
// toward the window wall, z up. Every position is read from src/ui/room3d/venue.ts, never copied,
// so the 3D drawing, the 360 photo spots and this Design agree. No plan of the room is published:
// the numbers were measured off the seven 360 photos and are good to about a foot.
//
// The story, opened as shipped: in Presentation, Camera A on the west wall holds the flat screen at
// the far end of the room, 68 ft away, at a 3.5x zoom. The screen itself is sharp enough, but the
// small print on a slide is about 10 pixels tall, so the legibility Check fails. Camera B, on the
// window wall much nearer the screen, sits idle in Presentation. The first fix, "Zoom Camera B on the
// flat screen", hands the screen to Camera B and every Check then passes.
import type { Design } from '../contract';
import type { PointFt } from '../optics';
import type { ReadyPanos } from '../ui/room3d/RoomScene';
import { COUNCIL_CHAMBER as ROOM } from '../ui/room3d/venue';

export const COUNCIL_CHAMBER_IDS = {
  camA: 'cam-a',
  camB: 'cam-b',
  sceneDebate: 'scene-debate',
  scenePresentation: 'scene-presentation',
  sceneRollCall: 'scene-roll-call',
  modeDebate: 'mode-debate',
  modePresentation: 'mode-presentation',
  modeRollCall: 'mode-roll-call',
  roleClerk: 'role-clerk',
  roleChair: 'role-chair',
  roleViewer: 'role-viewer',
  tgtChair: 'tgt-chair',
  tgtSpeaker: 'tgt-speaker',
  tgtScreen: 'tgt-screen',
  tgtTable: 'tgt-table',
  koVisitors: 'ko-visitors',
  srcChair: 'src-chair',
  srcSpeaker: 'src-speaker',
  srcScreen: 'src-screen',
  srcTable: 'src-table',
  srcSlides: 'src-slides',
  spotDoor: 'spot-by-the-door',
  spotMiddle: 'spot-window-wall-middle',
  spotEast: 'spot-window-wall-east',
  spotWest: 'spot-window-wall-west',
  spotVisitors: 'spot-by-the-visitor-chairs',
} as const;

const IDS = COUNCIL_CHAMBER_IDS;
const r2 = (n: number) => Math.round(n * 100) / 100;
const at = (p: PointFt) => ({ xFt: r2(p.xFt), yFt: r2(p.yFt), zFt: r2(p.zFt) });

/** Who made the photos, shown whenever one is on screen. */
export const COUNCIL_CHAMBER_CREDIT = '360 photos: Joachim Köhler, CC BY-SA 4.0, via Wikimedia Commons';

const PHOTOS = '/room3d/panos/leipzig';
/**
 * The 360 photos, one spot per photo, where the tripod stood. Positions and headings were solved
 * together from features matched across all seven photos, then scaled so that the desk tops are
 * 0.75 m high. Two photos are left out: south-middle-b was taken from the same spot as south-middle-a,
 * and west-side, taken the same day, has the ceiling lights on and an extra run of desks inside the loop.
 */
export const councilChamberPanos: ReadyPanos = {
  id: 'commons:leipzig-ratsplenarsaal',
  credit: COUNCIL_CHAMBER_CREDIT,
  spots: [
    { id: IDS.spotDoor, label: 'By the door', url: `${PHOTOS}/north-middle.jpg`, eye: { xFt: 32.23, yFt: 3.81, zFt: 4.7 }, headingDeg: 91.4 },
    {
      id: IDS.spotMiddle,
      label: 'Middle of the window wall',
      url: `${PHOTOS}/south-middle-a.jpg`,
      eye: { xFt: 31.55, yFt: 35.56, zFt: 4.63 },
      headingDeg: 271.48,
    },
    {
      id: IDS.spotEast,
      label: 'Window wall, toward the east end',
      url: `${PHOTOS}/south-east-corner.jpg`,
      eye: { xFt: 46.22, yFt: 34.26, zFt: 4.91 },
      headingDeg: 247.09,
    },
    {
      id: IDS.spotWest,
      label: 'Window wall, toward the west end',
      url: `${PHOTOS}/south-west-corner-a.jpg`,
      eye: { xFt: 21.66, yFt: 34.75, zFt: 4.79 },
      headingDeg: 288.48,
    },
    {
      id: IDS.spotVisitors,
      label: 'By the visitor chairs',
      url: `${PHOTOS}/south-west-corner-b.jpg`,
      eye: { xFt: 16.18, yFt: 32.34, zFt: 4.93 },
      headingDeg: 295.76,
    },
  ],
};

const T = ROOM.table;
const [, northWest, northEast, southEast] = T.outline; // the loop's corners: north run, east end, south run
const SCREEN = ROOM.screens[1]; // the screen south of the east fireplace
const WEST_FIREPLACE = ROOM.fireplaces.find((f) => f.wall === 'left')!;
const [, , , win4, win5] = ROOM.windows.openings;
/** A camera's body sits this far off the wall it is mounted on. */
const OFF_WALL_FT = 0.4;
/** Head and shoulders of a seated adult. */
const SEATED_HEAD_FT = 4;
/** From the desk's centreline to the middle of a chair seat behind it. */
const SEAT_BACK_FT = T.topDepthFt / 2 + 1.25;
/** The picture on a flat screen, inside its frame. */
const PICTURE = 0.95;

/** Where things are, all from the venue numbers. Exported for the test. */
export const COUNCIL_CHAMBER_PLACES = {
  /** The chair of the meeting: the middle seat behind the east end of the table, facing west down the room. */
  chair: { xFt: northEast.xFt + SEAT_BACK_FT, yFt: (northEast.yFt + southEast.yFt) / 2, zFt: SEATED_HEAD_FT },
  /** A councillor speaking from the middle of the north run, facing south across the table. */
  speaker: { xFt: (northWest.xFt + northEast.xFt) / 2, yFt: northWest.yFt - SEAT_BACK_FT, zFt: SEATED_HEAD_FT },
  /**
   * Camera A: on the west wall above the panelling, half way between the door wall and the painting
   * over the west fireplace. It looks east down the length of the room.
   */
  camA: {
    xFt: OFF_WALL_FT,
    yFt: (WEST_FIREPLACE.centerYFt - WEST_FIREPLACE.paintingWidthFt / 2) / 2,
    zFt: ROOM.wainscotFt + 1.75,
  },
  /** Camera B: on the window wall, on the stone pier between the fourth and fifth windows, above the panelling. */
  camB: {
    xFt: (win4.centerXFt + win4.widthFt / 2 + win5.centerXFt - win5.widthFt / 2) / 2,
    yFt: ROOM.box.depthFt - OFF_WALL_FT,
    zFt: ROOM.wainscotFt + 1.25,
  },
} as const;

const P = COUNCIL_CHAMBER_PLACES;
/** Everything the table shot holds, seen end on from the west: the desks and the chairs either side. */
const TABLE_SHOT = { widthFt: southEast.yFt - northEast.yFt + T.topDepthFt + 4, heightFt: 5, zFt: 3.5 };

/** The visitor chairs at the west end, with room for people sitting in them and for the rows being moved a little. */
const rows = ROOM.visitorRows;
const VISITORS = {
  x0: Math.min(...rows.map((r) => Math.min(r.fromXFt, r.toXFt))) - 1.5,
  x1: Math.max(...rows.map((r) => Math.max(r.fromXFt, r.toXFt))) + 1.5,
  y0: Math.min(...rows.map((r) => Math.min(r.fromYFt, r.toYFt))) - 4,
  y1: Math.max(...rows.map((r) => Math.max(r.fromYFt, r.toYFt))) + 1.5,
};

export const councilChamber: Design = {
  id: 'design-council-chamber',
  version: 1,
  status: 'draft',
  template: 'design-review',
  brand: { name: 'Council meeting stream', logoAssetId: null, logoCorner: 'tl' },
  room: {
    widthFt: ROOM.box.widthFt,
    depthFt: ROOM.box.depthFt,
    ceilingFt: ROOM.box.ceilingFt,
    targets: [
      // The chair of the meeting at the head of the table, head and shoulders.
      { id: IDS.tgtChair, label: 'Chair of the meeting', kind: 'person', ...at(P.chair), widthIn: 24, heightIn: 20 },
      // A councillor speaking from a desk half way down the north side, head and shoulders.
      { id: IDS.tgtSpeaker, label: 'Speaker', kind: 'person', ...at(P.speaker), widthIn: 24, heightIn: 20 },
      // The picture on the flat screen south of the east fireplace. Small print on a slide is about 3/4 inch tall on it.
      {
        id: IDS.tgtScreen,
        label: 'Flat screen',
        kind: 'board',
        ...at({ xFt: SCREEN.xFt, yFt: SCREEN.yFt, zFt: SCREEN.centreFt }),
        widthIn: Math.round(SCREEN.widthFt * 12 * PICTURE),
        heightIn: Math.round(SCREEN.heightFt * 12 * PICTURE),
        textHeightIn: 0.75,
      },
      // The whole council table, seen end on from the west wall.
      {
        id: IDS.tgtTable,
        label: 'Council table',
        kind: 'room',
        ...at({ xFt: (northWest.xFt + northEast.xFt) / 2, yFt: (northEast.yFt + southEast.yFt) / 2, zFt: TABLE_SHOT.zFt }),
        widthIn: TABLE_SHOT.widthFt * 12,
        heightIn: TABLE_SHOT.heightFt * 12,
      },
    ],
    keepOut: [
      // The public sits in rows at the west end. No View may show them.
      {
        id: IDS.koVisitors,
        label: 'Visitor chairs',
        xFt: VISITORS.x0,
        yFt: VISITORS.y0,
        widthFt: VISITORS.x1 - VISITORS.x0,
        depthFt: VISITORS.y1 - VISITORS.y0,
        heightFt: 4.5,
      },
    ],
  },
  cameras: [
    {
      // West wall, above the panelling, looking east down the room.
      id: IDS.camA,
      label: 'Camera A',
      model: 'CR-N300',
      ...at(P.camA),
      framings: [
        { sceneId: IDS.sceneDebate, targetIds: [IDS.tgtChair], zoom: 11 },
        { sceneId: IDS.scenePresentation, targetIds: [IDS.tgtScreen], zoom: 3.5 },
        { sceneId: IDS.sceneRollCall, targetIds: [IDS.tgtTable], zoom: 1.7 },
      ],
    },
    {
      // Window wall, on the pier between the fourth and fifth windows, looking north across the table.
      id: IDS.camB,
      label: 'Camera B',
      model: 'CR-N300',
      ...at(P.camB),
      framings: [
        { sceneId: IDS.sceneDebate, targetIds: [IDS.tgtSpeaker], zoom: 7 },
        { sceneId: IDS.scenePresentation, targetIds: [], zoom: 1 },
        { sceneId: IDS.sceneRollCall, targetIds: [], zoom: 1 },
      ],
    },
  ],
  sources: [
    { id: IDS.srcSpeaker, label: 'Speaker', block: 'camera', kind: 'crop', cameraId: IDS.camB, targetId: IDS.tgtSpeaker, art: 'lecturer' },
    { id: IDS.srcChair, label: 'Chair of the meeting', block: 'camera', kind: 'crop', cameraId: IDS.camA, targetId: IDS.tgtChair, art: 'trainer' },
    { id: IDS.srcScreen, label: 'Flat screen', block: 'camera', kind: 'board', cameraId: IDS.camA, targetId: IDS.tgtScreen, art: 'slides' },
    { id: IDS.srcTable, label: 'Council table', block: 'camera', kind: 'crop', cameraId: IDS.camA, targetId: IDS.tgtTable, art: 'room' },
    { id: IDS.srcSlides, label: 'Slides', block: 'hub', kind: 'media', assetId: 'asset-slides', art: 'slides' },
  ],
  scenes: [
    {
      id: IDS.sceneDebate,
      tiles: [
        { sourceId: IDS.srcSpeaker, pinned: true },
        { sourceId: IDS.srcChair, pinned: false },
      ],
    },
    {
      id: IDS.scenePresentation,
      tiles: [
        { sourceId: IDS.srcSlides, pinned: true },
        { sourceId: IDS.srcScreen, pinned: false },
      ],
    },
    {
      id: IDS.sceneRollCall,
      tiles: [{ sourceId: IDS.srcTable, pinned: true }],
    },
  ],
  roles: [
    { id: IDS.roleClerk, label: 'Clerk', app: 'room-control' },
    { id: IDS.roleChair, label: 'Chair of the meeting', app: 'room-control' },
    { id: IDS.roleViewer, label: 'Viewer', app: 'viewer' },
  ],
  modes: [
    {
      id: IDS.modeDebate,
      label: 'Debate',
      sceneId: IDS.sceneDebate,
      offeredSourceIds: [],
      permission: { [IDS.roleClerk]: 'arrange', [IDS.roleChair]: 'locked', [IDS.roleViewer]: 'locked' },
    },
    {
      id: IDS.modePresentation,
      label: 'Presentation',
      sceneId: IDS.scenePresentation,
      offeredSourceIds: [IDS.srcSlides, IDS.srcScreen],
      permission: { [IDS.roleClerk]: 'arrange', [IDS.roleChair]: 'locked', [IDS.roleViewer]: 'choose' },
    },
    {
      id: IDS.modeRollCall,
      label: 'Roll call',
      sceneId: IDS.sceneRollCall,
      offeredSourceIds: [],
      permission: { [IDS.roleClerk]: 'arrange', [IDS.roleChair]: 'locked', [IDS.roleViewer]: 'locked' },
    },
  ],
  notes: [
    'The visitor chairs at the west end are a Keep-out area. No View shows the public.',
    'The speaker View covers one desk half way down the north side. Councillors speak from their own seats.',
    'The flat screen View is for slides shown in the room. The slides also reach the stream directly as a media Source.',
  ],
  assumptions: [
    'Room size and positions are measured off 360 photos of the room to about a foot, not surveyed. The integrator measures them before approval.',
    'The smallest print on a slide is taken as 3/4 inch tall on the flat screen.',
    'The slides reach the stream as a media Source from the presentation computer (assumed).',
  ],
};
