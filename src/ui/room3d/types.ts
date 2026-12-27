// Plain data the 3D room is drawn from. Everything is in feet, in Design axes
// (x across, y toward the rear wall, z up). coords.ts turns it into three.js axes.
// No three.js import here: model.ts builds these in node, and tests check them there.
import type { CheckResult, Framing } from '../../contract';
import type { BoxFt, CameraBasis, Mount, PixelRect, PlanPointFt, PointFt, Vec3 } from '../../optics';

export type Status = 'pass' | 'warn' | 'fail';
export type Wall = 'front' | 'rear' | 'left' | 'right';
/** Sizes in feet along x (across), y (deep) and z (up). */
export type SizeFt = { xFt: number; yFt: number; zFt: number };

/** One piece of a solid. Boxes are axis-aligned; cylinders stand upright. `role` names the piece ('top', 'leg', 'head', ...). */
export type Part =
  | { shape: 'box'; role: string; center: PointFt; size: SizeFt }
  | { shape: 'cylinder'; role: string; center: PointFt; radiusFt: number; heightFt: number }
  | { shape: 'sphere'; role: string; center: PointFt; radiusFt: number };

/**
 * board: a slab on its nearest wall. table: a top on legs (a bed is a table with a mattress).
 * cart: a screen on a cart. box: anything else, on a stand if it floats. person: a grey mannequin.
 * hand: a small block with a probe. keep-out: the Keep-out area's box.
 */
export type SolidKind = 'board' | 'table' | 'cart' | 'box' | 'person' | 'hand' | 'keep-out';

export type Solid = {
  id: string; // the target id or the Keep-out area id
  label: string;
  kind: SolidKind;
  from: 'target' | 'keep-out';
  parts: Part[];
  bounds: BoxFt & { zFt: number }; // around every part; zFt is the lowest point
  wall?: Wall; // boards only: the wall it hangs on
  /** Keep-out only: 'fail' when it shows in a crop of this Scene (the keep-out Check's own test), else 'pass'. */
  status?: Status;
};

export type WallFace = { id: Wall; label: string; a: PlanPointFt; b: PlanPointFt; normal: Vec3 /* into the room */ };

export type RoomShell = { widthFt: number; depthFt: number; ceilingFt: number; walls: WallFace[]; center: PointFt };

/** Four points in frame order: top-left, top-right, bottom-right, bottom-left (as the camera sees them). */
export type Quad = [PointFt, PointFt, PointFt, PointFt];

export type Frustum = { nearFt: number; farFt: number; near: Quad; far: Quad };

/** A View's crop in one Scene: the Checks' own rectangle, unprojected at the target's depth. */
export type CropWindow = {
  id: string; // `${cameraId}:${sourceId}`
  sourceId: string;
  cameraId: string;
  targetId: string;
  label: string; // the Source's label
  rectPx: PixelRect; // CropView.rect, as the Checks measured it (may run past the frame)
  visiblePx: PixelRect; // rectPx clamped to the frame
  clipped: boolean; // rectPx runs past the frame edge
  depthFt: number; // the target's depth along the camera's forward axis
  corners: Quad; // visiblePx unprojected at depthFt
  status: Status; // worst of this Scene's crop-sharpness, legibility and keep-out results for the Source
  checks: CheckResult[]; // those results
  pixels: number | null; // crop-sharpness pixels across the target
  needed: number | null;
  showsKeepOut: string[]; // Keep-out area ids that touch this crop
  text: string; // "Probe hand, 185 px, needs 960"
};

export type CameraPose = {
  id: string;
  label: string;
  position: PointFt;
  framing: Framing | null; // this Scene's framing, when the camera holds exactly one
  aim: PointFt | null; // framingAim, null when it frames nothing here
  lookAt: PointFt; // aim, or a point level toward the room centre when there is no aim
  zoom: number; // framing zoom, 1 with no framing
  mount: Mount;
  basis: CameraBasis; // from optics.cameraBasis(position, lookAt)
  hfovDeg: number;
  vfovDeg: number;
  aspect: number; // tan(hfov/2) / tan(vfov/2), about 1.780. Use it for the letterbox, not 16/9.
  status: Status | 'idle'; // worst of this Scene's results for the camera and its Views; idle when it frames nothing
  frustum: Frustum | null; // null with no aim
  crops: CropWindow[];
  checks: CheckResult[]; // this Scene's results about the camera itself (reach, one-framing)
};

export type LabelKind = 'camera' | 'target' | 'keep-out' | 'crop';
export type RoomLabel = { id: string; kind: LabelKind; subjectId: string; anchor: PointFt; text: string; lines: string[]; status: Status | 'idle' };

export type SpotKind = 'door' | 'camera' | 'target' | 'room';
/** A named place to stand in Walk. `eye` is at standing height; a walk layer may change the height. */
export type WalkSpot = { id: string; label: string; kind: SpotKind; eye: PointFt; lookAt: PointFt; subjectId?: string };

export type RoomModel = {
  sceneId: string;
  sceneLabel: string; // the Mode's label, such as "Scanning"
  shell: RoomShell;
  solids: Solid[]; // targets first (in Design order, no solid for a 'room' target), then Keep-out areas
  cameras: CameraPose[];
  crops: CropWindow[]; // every camera's crops, flattened
  labels: RoomLabel[];
  spots: WalkSpot[];
  sceneChecks: CheckResult[]; // the Checks for this Scene alone, with this Scene's numbers
};

/** Eye heights for Walk, in feet. */
export const EYE_FT = { sitting: 4, standing: 5.4 } as const;
/** Drag snaps to this many feet. */
export const SNAP_FT = 0.25;

/** Status colours, the same as the app's theme (--green, --amber, --red, --grey). */
export const STATUS_COLOR: Record<Status | 'idle', number> = { pass: 0x27c468, warn: 0xf2b01e, fail: 0xd32f2f, idle: 0x878b93 };
