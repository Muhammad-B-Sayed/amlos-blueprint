// A venue is a real building drawn in place of the plain box in the Model look. It is display only:
// the Design stays a box (the venue's bounding box, in feet) and the Checks never read this file.
// The fixture places cameras and targets from these numbers, and the hall drawing is built to them,
// so the two agree. No three.js import here: it runs in node.
//
// Convocation Hall, University of Toronto (Darling and Pearson, 1907). Sources: the university's
// dimensioned stage drawing and seating plans, and the City of Toronto heritage report's scaled floor
// plans. Plan sizes are measured off those. Heights of the balconies, arches and ceiling are NOT
// published: they are estimates from photographs, and the screen says so.
import type { PointFt } from '../../optics';

export type VenueId = 'convocation-hall' | 'council-chamber';

export type Venue = {
  id: VenueId;
  label: string;
  /** Plain line shown whenever the venue is on screen. */
  note: string;
};

const M = 3.28084; // feet in a metre

export const CONVOCATION_HALL = {
  id: 'convocation-hall',
  label: 'Convocation Hall',
  note: 'Drawn from published plans of Convocation Hall. Balcony and ceiling heights are estimates.',

  /** The Design's room: the box around the widest level of the hall. */
  box: { widthFt: 128, depthFt: 128, ceilingFt: 68 },
  /** Centre of the round hall on the floor. */
  center: { xFt: 64, yFt: 64 },
  /**
   * Plan angles run from +x toward +y, in degrees. The stage and the organ are at the FRONT of the
   * Design (toward y = 0), so the hall's axis points at 270 and the audience faces it.
   */
  stageDeg: 270,
  /** Eight equal bays. The organ bay is centred on stageDeg; the other seven hold the galleries. */
  bays: 8,
  bayDeg: 45,

  /** Main-floor bowl, wall to wall: 28 to 30 m on the scaled plan. */
  bowlRadiusFt: 47.5,

  stage: {
    chordFt: 17.84 * M, // across its two outer tips
    rearBayFt: 9.04 * M,
    depthFt: 9.5 * M, // rear wall to the front lip, on the centreline
    /** Estimate: how far the front lip is from the hall's centre, on the axis. The tips of the chord sit on the bowl wall. */
    lipFromCentreFt: 26,
    platformFt: 2.5,
    frontStepsFt: [0.625, 1.25, 1.875],
    tiersFt: [38, 46, 54, 62, 70, 78].map((inches) => inches / 12), // behind the main platform
    tierDepthFt: 3,
    console: { widthFt: 6.25, depthFt: 6, frontFromLipFt: 11.5 }, // the fixed organ console, on the axis
  },

  /** Lecture layout: one screen above the stage under the organ pipes, two smaller ones at first-balcony level. */
  screens: {
    /** fromCentreFt: how far the screen's face is from the hall's centre, on the axis (an estimate). */
    main: { widthFt: 24, heightFt: 13.5, bottomFt: 17, fromCentreFt: 50 },
    side: { widthFt: 11, heightFt: 6 },
  },

  /** Seven bays each. Plan sizes from the scaled plans; every height here is an estimate. */
  balconies: [
    { id: 'first', frontRadiusFt: 44.3, rearRadiusFt: 62, deckFrontFt: 17, deckRearFt: 24, railFt: 3, rows: 6, front: 'curved' },
    { id: 'second', frontRadiusFt: 45, rearRadiusFt: 60, deckFrontFt: 30, deckRearFt: 38, railFt: 3, rows: 6, front: 'faceted' },
  ],

  /** Estimates: where the eight ribs spring from the piers, and the round coloured-glass laylight they meet. */
  ceiling: { springFt: 46, crownFt: 68, laylightRadiusFt: 15 },

  /** Seats on the university's charts, by section. 1,725 in all. */
  seats: {
    main: { centre: 241, tiers: 519 }, // blocks A, B and C on the flat floor; D, E and F on the raised tiers around them
    first: { G: 72, H: 75, I: 75, K: 74, L: 75, M: 75, N: 72 },
    second: { O: 37, P: 75, Q: 75, R: 75, S: 74, T: 74, U: 37 },
  },
} as const;

/**
 * The council plenary chamber (Ratsplenarsaal) of Leipzig's New Town Hall, 1905. No plan of the room is
 * published: every number here is measured off seven 360 photos of the room (Joachim Köhler, CC BY-SA 4.0,
 * Wikimedia Commons), with a door leaf taken as 6 ft 11 in. The screen says so.
 *
 * The Design's FRONT wall (y = 0) is the north wall with the big door; the rear wall (y = depth) is the
 * south wall with the windows; x = 0 is the west wall. Plan angles run from +x toward +y, in degrees.
 * The drawn room and the 360 photo spots are both placed from these numbers, so they agree.
 */
export const COUNCIL_CHAMBER = {
  id: 'council-chamber',
  label: 'Council chamber, Leipzig New Town Hall',
  note: 'Drawn from 360 photos of the council chamber in Leipzig. Sizes are estimates measured off the photos.',

  /** The Design's room: the main rectangle, wall to wall, without the window bays. */
  box: { widthFt: 63.75, depthFt: 38, ceilingFt: 27 },
  /** Dark wood panelling up to this height; patterned wall covering above it. */
  wainscotFt: 8.25,
  /** The coffered ceiling curves down to the walls over this height. */
  coveFt: 2.5,

  /** The stone door surround on the front (north) wall. */
  door: { centerXFt: 32.25, widthFt: 6.5, heightFt: 11.5, surroundWidthFt: 10.5, surroundTopFt: 18 },
  /** Windows on the rear (south) wall, each one opening. */
  windows: {
    sillFt: 4.5,
    headFt: 22.5,
    openings: [
      { centerXFt: 7, widthFt: 9.25 },
      { centerXFt: 19.5, widthFt: 9 },
      { centerXFt: 31.5, widthFt: 9 },
      { centerXFt: 43.25, widthFt: 8.75 },
      { centerXFt: 54.75, widthFt: 8.5 },
    ],
  },
  /** One stone fireplace on each end wall, a large painting above it. */
  fireplaces: [
    { wall: 'left', centerYFt: 18.5, widthFt: 12.75, heightFt: 10.25, paintingBottomFt: 11.25, paintingTopFt: 22.25, paintingWidthFt: 15.5 },
    { wall: 'right', centerYFt: 19.5, widthFt: 12.5, heightFt: 10.25, paintingBottomFt: 11.25, paintingTopFt: 20.75, paintingWidthFt: 15.5 },
  ],
  /** Glazed bookcases against the front wall, either side of the door. */
  cabinets: [
    { centerXFt: 13.5, widthFt: 8.5, depthFt: 1.75, heightFt: 9.5 },
    { centerXFt: 51.25, widthFt: 8.75, depthFt: 1.75, heightFt: 9.5 },
  ],

  /**
   * The council table: straight runs of desks joined into one long loop, chairs on the outside. `outline`
   * is the centreline of the desk top, in order, closed if `closed` is true. Desk tops are `topDepthFt` deep.
   */
  table: {
    topFt: 2.5,
    topDepthFt: 2.5,
    closed: false,
    outline: [
      { xFt: 20.5, yFt: 16 },
      { xFt: 20.5, yFt: 11 },
      { xFt: 50.5, yFt: 11 },
      { xFt: 50.5, yFt: 25 },
      { xFt: 20.5, yFt: 25 },
      { xFt: 20.5, yFt: 20 },
    ],
    chairSpacingFt: 2.5,
  },
  /** Rows of visitor chairs on the floor, each row a straight line of chairs facing `faceDeg`. */
  visitorRows: [
    { fromXFt: 10.5, fromYFt: 13, toXFt: 10.5, toYFt: 33.5, faceDeg: 0, chairs: 9 },
    { fromXFt: 7.5, fromYFt: 13, toXFt: 7.5, toYFt: 33.5, faceDeg: 0, chairs: 9 },
    { fromXFt: 4.5, fromYFt: 13, toXFt: 4.5, toYFt: 33.5, faceDeg: 0, chairs: 9 },
  ],
  /** Round chandeliers hanging from the ceiling. bottomFt is the height of the lowest point. */
  chandeliers: [
    { xFt: 16.25, yFt: 19.5, diameterFt: 8, bottomFt: 10 },
    { xFt: 47.75, yFt: 19.5, diameterFt: 8, bottomFt: 10 },
  ],
  /** The flat screens on rolling stands. faceDeg: the plan angle the screen faces. */
  screens: [
    { xFt: 62.75, yFt: 8.75, widthFt: 7.9, heightFt: 4.5, centreFt: 5.9, faceDeg: 180 },
    { xFt: 62.75, yFt: 30, widthFt: 7.9, heightFt: 4.5, centreFt: 5.9, faceDeg: 180 },
  ],
} as const;

export const VENUES: Record<VenueId, Venue> = {
  'convocation-hall': { id: CONVOCATION_HALL.id, label: CONVOCATION_HALL.label, note: CONVOCATION_HALL.note },
  'council-chamber': { id: COUNCIL_CHAMBER.id, label: COUNCIL_CHAMBER.label, note: COUNCIL_CHAMBER.note },
};

/** A point in the hall from a radius, a plan angle and a height. */
export function hallPoint(radiusFt: number, angleDeg: number, zFt = 0): PointFt {
  const a = (angleDeg * Math.PI) / 180;
  const c = CONVOCATION_HALL.center;
  return { xFt: c.xFt + radiusFt * Math.cos(a), yFt: c.yFt + radiusFt * Math.sin(a), zFt };
}

/** The bay a plan angle falls in: 0 is the organ bay, then counting toward +angle. */
export function bayOf(angleDeg: number): number {
  const d = (((angleDeg - CONVOCATION_HALL.stageDeg + CONVOCATION_HALL.bayDeg / 2) % 360) + 360) % 360;
  return Math.floor(d / CONVOCATION_HALL.bayDeg);
}
