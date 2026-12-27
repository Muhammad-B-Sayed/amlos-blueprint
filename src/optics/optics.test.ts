import { describe, it, expect } from 'vitest';
import {
  CR_N300,
  SENSOR_WIDTH_MM,
  hfovAtZoom,
  vfovAtZoom,
  frameWidthFt,
  frameHeightFt,
  cropPixels,
  zoomToFrame,
  distanceFt,
  panTiltDeg,
  homeBearingDeg,
  reach,
  projectPx,
  pointInFrame,
  boxInFrame,
  boxTouchesRect,
  targetPixels,
  letterPixels,
  targetRectPx,
  rectInsideFrame,
  viewCone,
  aimPoint,
  projectSegmentPx,
  projectPolygonPx,
  boxHullPx,
} from './index';

// The fixture room: 26 ft wide, 20 ft deep.
const room = { widthFt: 26, depthFt: 20 };
const camA = { xFt: 13, yFt: 20, zFt: 9 };
const camB = { xFt: 0, yFt: 8, zFt: 7 };
const bed = { xFt: 13, yFt: 8, zFt: 3 };
const board = { xFt: 13, yFt: 0, zFt: 5 };
const r1 = (n: number) => Math.round(n * 10) / 10;

describe('lens', () => {
  it('derives the sensor width from the wide end', () => {
    expect(SENSOR_WIDTH_MM).toBeCloseTo(4.73, 2);
  });

  it('gives the CR-N300 angles at 1x and close to the nominal ones at 20x', () => {
    expect(hfovAtZoom(1)).toBeCloseTo(65.6, 6);
    expect(vfovAtZoom(1)).toBeCloseTo(39.8, 6);
    expect(Math.abs(hfovAtZoom(20) - 3.6)).toBeLessThan(0.15);
    expect(Math.abs(vfovAtZoom(20) - 2.0)).toBeLessThan(0.1);
  });

  it('scales zoom with the tangent of the half angle, not the angle', () => {
    const t1 = Math.tan((hfovAtZoom(1) / 2) * (Math.PI / 180));
    const t4 = Math.tan((hfovAtZoom(4) / 2) * (Math.PI / 180));
    expect(t1 / t4).toBeCloseTo(4, 9);
    expect(hfovAtZoom(4)).not.toBeCloseTo(65.6 / 4, 1);
  });

  it('uses the spec constants', () => {
    expect(CR_N300.widthPx).toBe(3840);
    expect(CR_N300.heightPx).toBe(2160);
    expect(CR_N300.fps).toBe(30);
    expect([CR_N300.panMinDeg, CR_N300.panMaxDeg, CR_N300.tiltMinDeg, CR_N300.tiltMaxDeg]).toEqual([-170, 170, -30, 100]);
  });
});

describe('reference numbers from the spec', () => {
  it('measures the three distances', () => {
    expect(r1(distanceFt(camA, bed))).toBe(13.4);
    expect(r1(distanceFt(camB, bed))).toBe(13.6);
    expect(r1(distanceFt(camA, board))).toBe(20.4);
  });

  it('frames 17.3 ft wide at 13.4 ft and full wide', () => {
    expect(r1(frameWidthFt(distanceFt(camA, bed), hfovAtZoom(1)))).toBe(17.3);
  });

  it('gives a 10-inch hand 185 pixels from Camera A', () => {
    expect(Math.round(cropPixels(distanceFt(camA, bed), hfovAtZoom(1), 10))).toBe(185);
    expect(Math.round(targetPixels(camA, 1, { ...bed, widthIn: 10, heightIn: 6 }))).toBe(185);
  });

  it('gives 2-inch writing 24 pixels and 1.5-inch writing 18 at 20.4 ft', () => {
    expect(Math.round(letterPixels(camA, 1, board, 2))).toBe(24);
    expect(Math.round(letterPixels(camA, 1, board))).toBe(18);
  });

  it('needs zoom 12.0 for Camera B to frame 16 inches plus 10% at 13.6 ft', () => {
    expect(r1(zoomToFrame(distanceFt(camB, bed), 16))).toBe(12.0);
    expect(r1(zoomToFrame(distanceFt(camB, bed), 16, 0.1))).toBe(12.0);
  });

  it('round-trips zoomToFrame through frameWidthFt', () => {
    const d = distanceFt(camB, bed);
    const z = zoomToFrame(d, 16, 0.1);
    expect(frameWidthFt(d, hfovAtZoom(z)) * 12).toBeCloseTo(17.6, 6);
    expect(cropPixels(d, hfovAtZoom(z), 17.6)).toBeCloseTo(3840, 3);
  });

  it('gives the frame height from the vertical angle', () => {
    expect(frameHeightFt(10, vfovAtZoom(1))).toBeCloseTo(2 * 10 * Math.tan((39.8 / 2) * (Math.PI / 180)), 9);
  });
});

describe('pan, tilt and reach', () => {
  it('aims Camera A down at the bed with no pan from its resting direction', () => {
    const { pan, tilt } = panTiltDeg(camA, bed, homeBearingDeg(camA, room));
    expect(pan).toBeCloseTo(0, 6);
    expect(tilt).toBeCloseTo(-26.57, 2);
  });

  it('gives world bearing when no resting direction is passed', () => {
    expect(panTiltDeg(camB, bed).pan).toBeCloseTo(0, 6);
    expect(panTiltDeg(camA, bed).pan).toBeCloseTo(-90, 6);
  });

  it('accepts both fixture cameras and rejects out-of-range zoom and tilt', () => {
    expect(reach(camA, bed, 1, room).ok).toBe(true);
    expect(reach(camB, bed, 12, room).ok).toBe(true);
    expect(reach(camB, bed, 21, room).zoomOk).toBe(false);
    // From 9 ft high, a point on the floor 1 ft away is about 83 degrees down.
    expect(reach(camA, { xFt: 13, yFt: 19, zFt: 1 }, 1, room).tiltOk).toBe(false);
    expect(reach({ xFt: 13, yFt: 10, zFt: 10 }, bed, 1, room, 'ceiling').tiltOk).toBe(true);
  });

  it('flags a target behind a wall camera as out of pan range', () => {
    // Camera B rests facing the room centre; a point straight behind it is 180 degrees of pan.
    const r = reach(camB, { xFt: -13, yFt: 6, zFt: 7 }, 1, room);
    expect(Math.abs(r.pan)).toBeCloseTo(180, 6);
    expect(r.panOk).toBe(false);
  });
});

describe('left and right in the picture match the room plan', () => {
  // Plan: origin at the front-left corner, x to the right across the front wall, y toward the rear, z up.
  it('from Camera A on the rear wall, things to the right on the plan are on the right of the picture', () => {
    const doorCentre = { xFt: 21.7, yFt: 0.25, zFt: 3.5 }; // corridor door, x 20 to 23.4 on the front wall
    expect(projectPx(camA, bed, 1, doorCentre)!.x).toBeGreaterThan(1920);
    const boardLeft = projectPx(camA, bed, 1, { xFt: 9, yFt: 0, zFt: 5 })!; // whiteboard, 8 ft wide centred on x = 13
    const boardRight = projectPx(camA, bed, 1, { xFt: 17, yFt: 0, zFt: 5 })!;
    expect(boardLeft.x).toBeLessThan(boardRight.x);
  });

  it('keeps up as up: the ceiling is above the floor in the picture', () => {
    const floor = projectPx(camA, bed, 1, { xFt: 13, yFt: 2, zFt: 0 })!;
    const ceiling = projectPx(camA, bed, 1, { xFt: 13, yFt: 2, zFt: 10 })!;
    expect(ceiling.y).toBeLessThan(floor.y);
  });

  it('from Camera B on the left wall looking across the room, the front wall is on its left', () => {
    const levelAim = { xFt: 13, yFt: 8, zFt: 7 };
    const front = projectPx(camB, levelAim, 1, { xFt: 13, yFt: 1, zFt: 7 })!;
    const rear = projectPx(camB, levelAim, 1, { xFt: 13, yFt: 15, zFt: 7 })!;
    expect(front.x).toBeLessThan(1920);
    expect(rear.x).toBeGreaterThan(1920);
  });

  it('looking straight down keeps +x on the right and the front wall at the top, like the plan', () => {
    const overhead = { xFt: 13, yFt: 8, zFt: 10 };
    const below = { xFt: 13, yFt: 8, zFt: 0 };
    expect(projectPx(overhead, below, 1, { xFt: 14, yFt: 8, zFt: 0 })!.x).toBeGreaterThan(1920);
    expect(projectPx(overhead, below, 1, { xFt: 13, yFt: 7, zFt: 0 })!.y).toBeLessThan(1080);
  });
});

describe('inside the frame', () => {
  it('puts the aim at the centre of the frame', () => {
    const p = projectPx(camA, bed, 1, bed)!;
    expect(p.x).toBeCloseTo(1920, 6);
    expect(p.y).toBeCloseTo(1080, 6);
  });

  it('puts a point right of the aim on the right side', () => {
    // Camera A looks toward -y (at the front wall), so its right is +x, as on the plan.
    const p = projectPx(camA, bed, 1, { xFt: 16, yFt: 8, zFt: 3 })!;
    expect(p.x).toBeGreaterThan(1920);
    expect(projectPx(camA, bed, 1, { xFt: 10, yFt: 8, zFt: 3 })!.x).toBeLessThan(1920);
    expect(projectPx(camA, bed, 1, { xFt: 13, yFt: 25, zFt: 9 })).toBeNull();
  });

  it('tests points at the frame edge at full wide and zoomed in', () => {
    const half = frameWidthFt(13, hfovAtZoom(1)) / 2;
    // Camera B looks along +x, so the frame width runs along y at the bed. Use a level aim.
    const levelAim = { xFt: 13, yFt: 8, zFt: 7 };
    expect(pointInFrame(camB, levelAim, 1, { xFt: 13, yFt: 8 + half * 0.98, zFt: 7 })).toBe(true);
    expect(pointInFrame(camB, levelAim, 1, { xFt: 13, yFt: 8 + half * 1.02, zFt: 7 })).toBe(false);
    expect(pointInFrame(camB, bed, 12, { xFt: 13, yFt: 9.5, zFt: 3 })).toBe(false);
    expect(pointInFrame(camB, bed, 12, { xFt: 13, yFt: 8.5, zFt: 3 })).toBe(true);
  });

  it('says whether a box is all, part or none in the frame', () => {
    expect(boxInFrame(camA, bed, 1, { xFt: 12, yFt: 7, zFt: 2, widthFt: 2, depthFt: 2, heightFt: 1 })).toBe('all');
    // The corridor door on the front wall, 20 to 23.4 ft, seen from Camera A at full wide aimed at the bed.
    const door = { xFt: 20, yFt: 0, widthFt: 3.4, depthFt: 0.5, heightFt: 7 };
    expect(boxInFrame(camA, bed, 1, door)).not.toBe('all');
    expect(boxInFrame(camB, bed, 12, door)).toBe('none');
    // A box straddling the camera plane still counts when its front part shows.
    expect(boxInFrame(camA, bed, 1, { xFt: 12, yFt: 10, zFt: 2, widthFt: 2, depthFt: 15, heightFt: 1 })).toBe('part');
  });

  it('tests a box against a crop rectangle', () => {
    const left = { left: 0, top: 0, right: 600, bottom: 2160 };
    const right = { left: 3240, top: 0, right: 3840, bottom: 2160 };
    // From Camera A looking toward the front wall, the door (high x) shows on the right of the frame.
    const door = { xFt: 20, yFt: 0, widthFt: 3.4, depthFt: 0.5, heightFt: 7 };
    const wide = { xFt: 13, yFt: 0, zFt: 4 };
    expect(boxTouchesRect(camA, wide, 1, door, right)).toBe(true);
    expect(boxTouchesRect(camA, wide, 1, door, left)).toBe(false);
  });

  it('places a target rectangle and tells if it fits the frame', () => {
    const hand = { ...bed, widthIn: 16, heightIn: 9 };
    const z = zoomToFrame(distanceFt(camB, bed), 16, 0.1);
    const rect = targetRectPx(camB, bed, z, hand, 0)!;
    expect(rect.right - rect.left).toBeCloseTo(3840 / 1.1, 0);
    expect(rectInsideFrame(rect)).toBe(true);
    expect(rectInsideFrame(targetRectPx(camB, bed, z, hand, 0.2)!)).toBe(false);
  });
});

describe('plan helpers', () => {
  it('draws a view cone with the half angle around the aim', () => {
    const c = viewCone(camB, bed, 1);
    expect(c.bearingDeg).toBeCloseTo(0, 6);
    expect(c.halfAngleDeg).toBeCloseTo(32.8, 6);
    expect(c.left.xFt).toBeCloseTo(13, 6);
    expect(c.left.yFt).toBeCloseTo(8 - 13 * Math.tan(32.8 * (Math.PI / 180)), 6);
    expect(c.right.yFt).toBeGreaterThan(8);
  });

  it('averages several targets into one aim', () => {
    expect(aimPoint([bed, board])).toEqual({ xFt: 13, yFt: 4, zFt: 4 });
  });
});

describe('3D projection helpers for camera view', () => {
  it('projects segments in front, clips straddling ones, and drops ones behind the camera', () => {
    const inFront = projectSegmentPx(camA, bed, 1, { xFt: 0, yFt: 0, zFt: 0 }, { xFt: 26, yFt: 0, zFt: 0 });
    expect(inFront).not.toBeNull();
    expect(inFront![0].x).toBeLessThan(inFront![1].x); // +x is on Camera A's right

    const behind = projectSegmentPx(camA, bed, 1, { xFt: 0, yFt: 25, zFt: 9 }, { xFt: 26, yFt: 25, zFt: 9 });
    expect(behind).toBeNull();

    // Straddling the camera near plane: front-left ceiling corner to rear-left ceiling corner.
    const straddle = projectSegmentPx(camA, bed, 1, { xFt: 0, yFt: 0, zFt: 10 }, { xFt: 0, yFt: 25, zFt: 10 });
    expect(straddle).not.toBeNull();
    expect(Number.isFinite(straddle![1].x)).toBe(true);
    expect(Number.isFinite(straddle![1].y)).toBe(true);
  });

  it('projects a 3D polygon and clips vertices behind the camera', () => {
    const floor = [
      { xFt: 0, yFt: 0, zFt: 0 },
      { xFt: 26, yFt: 0, zFt: 0 },
      { xFt: 26, yFt: 20, zFt: 0 },
      { xFt: 0, yFt: 20, zFt: 0 },
    ];
    const poly = projectPolygonPx(camA, bed, 1, floor);
    expect(poly.length).toBeGreaterThanOrEqual(4);

    // A polygon wholly behind Camera A returns empty.
    const behind = [
      { xFt: 0, yFt: 25, zFt: 9 },
      { xFt: 26, yFt: 25, zFt: 9 },
      { xFt: 26, yFt: 28, zFt: 10 },
      { xFt: 0, yFt: 28, zFt: 10 },
    ];
    expect(projectPolygonPx(camA, bed, 1, behind)).toEqual([]);
  });

  it('returns the convex hull of a 3D box in pixels', () => {
    const door = { xFt: 20, yFt: 0, widthFt: 3.4, depthFt: 0.5, heightFt: 7 };
    const hull = boxHullPx(camA, { xFt: 13, yFt: 0, zFt: 4 }, 1, door);
    expect(hull.length).toBeGreaterThanOrEqual(4);
    expect(hull.every((p) => p.x > 1920)).toBe(true); // high x sits on the right of Camera A
    expect(boxHullPx(camA, bed, 1, { xFt: 10, yFt: 25, zFt: 9, widthFt: 2, depthFt: 2, heightFt: 2 })).toEqual([]);
  });
});
