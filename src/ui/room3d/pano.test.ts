import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../optics';
import {
  FOV_MAX_DEG,
  FOV_MIN_DEG,
  clampFov,
  dirToPanoUv,
  dirToPixel,
  headingTarget,
  nearestPhotoNote,
  nearestSpot,
  nudgeSpot,
  onSpot,
  panoUvToDir,
  photoBox,
  spotAhead,
  spotSource,
  tuneOn,
  wheelFov,
  wrapDeg,
} from './pano';

const spot = (id: string, xFt: number, yFt: number, headingDeg = 0) => ({ id, label: id, url: '', eye: { xFt, yFt, zFt: 5 }, headingDeg });

describe('heading to picture', () => {
  it('puts the heading in the middle column and the horizon in the middle row', () => {
    const uv = dirToPanoUv([Math.cos(Math.PI / 3), Math.sin(Math.PI / 3), 0], 60);
    expect(uv.u).toBeCloseTo(0.5, 9);
    expect(uv.v).toBeCloseTo(0.5, 9);
  });

  it('turning right (a larger plan angle) moves right in the picture', () => {
    // Heading +y (90). Facing +y, your right is -x (plan angle 180): three quarters across.
    expect(dirToPanoUv([-1, 0, 0], 90).u).toBeCloseTo(0.75, 9);
    // Your left is +x (plan angle 0): one quarter across.
    expect(dirToPanoUv([1, 0, 0], 90).u).toBeCloseTo(0.25, 9);
    // Behind you is the picture's edge.
    expect(dirToPanoUv([0, -1, 0], 90).u).toBeCloseTo(0, 9);
  });

  it('puts up at the top row and down at the bottom row', () => {
    expect(dirToPanoUv([0, 0, 1], 0).v).toBeCloseTo(0, 9);
    expect(dirToPanoUv([0, 0, -1], 0).v).toBeCloseTo(1, 9);
    expect(dirToPanoUv([1, 0, 1], 0).v).toBeCloseTo(0.25, 9);
  });

  it('a direction in the Design lands on the right column of a 6000 px picture, and back', () => {
    // The sample studio photo: heading 49.7. The front wall's normal (plan angle 270) is 139.7 degrees
    // left of the middle column: column 3000 - 139.7 / 360 * 6000 = 671.7.
    const px = dirToPixel([0, -1, 0], 49.7, 6000, 3000);
    expect(px.col).toBe(671);
    expect(px.row).toBe(1500);
    const back = panoUvToDir((px.col + 0.5) / 6000, (px.row + 0.5) / 3000, 49.7);
    expect(back[0]).toBeCloseTo(0, 2);
    expect(back[1]).toBeCloseTo(-1, 3);
    expect(back[2]).toBeCloseTo(0, 2);
  });

  it('round-trips any direction and any heading', () => {
    const dirs: Vec3[] = [
      [1, 2, 0.5],
      [-3, 0.2, -1],
      [0.1, -4, 2],
      [-1, -1, -0.3],
    ];
    for (const heading of [0, 49.7, 180, 271, -30, 725]) {
      for (const d of dirs) {
        const { u, v } = dirToPanoUv(d, heading);
        expect(u).toBeGreaterThanOrEqual(0);
        expect(u).toBeLessThan(1);
        const back = panoUvToDir(u, v, heading);
        const l = Math.hypot(...d);
        for (let k = 0; k < 3; k++) expect(back[k]).toBeCloseTo(d[k] / l, 9);
      }
    }
  });

  it('faces the middle column on arrival', () => {
    const t = headingTarget({ eye: { xFt: 2, yFt: 3, zFt: 4 }, headingDeg: 90 });
    expect(t.xFt).toBeCloseTo(2, 9);
    expect(t.yFt).toBeCloseTo(4, 9);
    expect(t.zFt).toBe(4);
  });

  it('wraps angles', () => {
    expect(wrapDeg(-90)).toBe(270);
    expect(wrapDeg(720)).toBe(0);
    expect(Object.is(wrapDeg(-360), 0)).toBe(true);
  });
});

describe('spots', () => {
  const spots = [spot('a', 2, 2), spot('b', 10, 2), spot('c', 10, 12)];

  it('finds the nearest spot in plan', () => {
    expect(nearestSpot(spots, { xFt: 9, yFt: 4 })?.spot.id).toBe('b');
    expect(nearestSpot(spots, { xFt: 9, yFt: 4 })?.distanceFt).toBeCloseTo(Math.hypot(1, 2), 9);
    expect(nearestSpot(spots, { xFt: 9, yFt: 4 }, 'b')?.spot.id).toBe('a');
    expect(nearestSpot([], { xFt: 0, yFt: 0 })).toBeNull();
  });

  it('knows when the eye is on a spot', () => {
    expect(onSpot({ xFt: 2.1, yFt: 2, zFt: 5 }, spots[0])).toBe(true);
    expect(onSpot({ xFt: 2.5, yFt: 2, zFt: 5 }, spots[0])).toBe(false);
  });

  it('picks the spot ahead within 60 degrees, the nearest first', () => {
    expect(spotAhead(spots, 'a', [1, 0, 0])?.id).toBe('b');
    expect(spotAhead(spots, 'b', [0, 1, 0])?.id).toBe('c');
    expect(spotAhead(spots, 'b', [0, -1, 0])).toBeNull();
    // 50 degrees off b still counts, and b is nearer than c.
    expect(spotAhead(spots, 'a', [1, 1.2, 0])?.id).toBe('b');
    // 72 degrees off b does not; c is 20 degrees off.
    expect(spotAhead(spots, 'a', [1, 3, 0])?.id).toBe('c');
    expect(spotAhead(spots, 'nope', [1, 0, 0])).toBeNull();
  });

  it('writes the camera view note in plain words', () => {
    expect(nearestPhotoNote(6.2)).toBe('Nearest 360 photo, taken 6 ft from this camera. Framing is approximate.');
    expect(nearestPhotoNote(0.4)).toBe('Nearest 360 photo, taken less than 1 ft from this camera. Framing is approximate.');
  });

  it('grows the photo box around the room, spots and cameras', () => {
    const b = photoBox({ widthFt: 20, depthFt: 10, ceilingFt: 9 }, [{ xFt: 21, yFt: 5, zFt: 3 }], 1);
    expect(b.min).toEqual({ xFt: -1, yFt: -1, zFt: -1 });
    expect(b.max).toEqual({ xFt: 22, yFt: 11, zFt: 10 });
  });
});

describe('field of view', () => {
  it('clamps between 35 and 90 degrees', () => {
    expect(clampFov(20)).toBe(FOV_MIN_DEG);
    expect(clampFov(120)).toBe(FOV_MAX_DEG);
    expect(clampFov(62)).toBe(62);
    expect(clampFov(Number.NaN)).toBe(FOV_MAX_DEG);
  });

  it('zooms with the wheel and stays in range', () => {
    expect(wheelFov(62, -100)).toBeLessThan(62);
    expect(wheelFov(62, 100)).toBeGreaterThan(62);
    let f = 62;
    for (let i = 0; i < 50; i++) f = wheelFov(f, -100);
    expect(f).toBe(FOV_MIN_DEG);
  });
});

describe('line-up helper', () => {
  const s = spot('a', 10, 8, 49.7);

  it('nudges heading by half a degree and the eye by a quarter foot', () => {
    expect(nudgeSpot(s, ']')?.headingDeg).toBe(50.2);
    expect(nudgeSpot(s, '[')?.headingDeg).toBe(49.2);
    expect(nudgeSpot(s, 'd')?.eye.xFt).toBe(10.25);
    expect(nudgeSpot(s, 'A')?.eye.xFt).toBe(9.75);
    expect(nudgeSpot(s, 'w')?.eye.yFt).toBe(8.25);
    expect(nudgeSpot(s, 's')?.eye.yFt).toBe(7.75);
    expect(nudgeSpot(s, 'r')?.eye.zFt).toBe(5.25);
    expect(nudgeSpot(s, 'f')?.eye.zFt).toBe(4.75);
    expect(nudgeSpot(s, 'd', true)?.eye.xFt).toBe(11);
    expect(nudgeSpot(s, 'x')).toBeNull();
    expect(nudgeSpot({ ...s, headingDeg: 0.25 }, '[')?.headingDeg).toBe(359.75);
  });

  it('prints a line to paste', () => {
    expect(spotSource(s)).toBe('eye: { xFt: 10, yFt: 8, zFt: 5 }, headingDeg: 49.7,');
  });

  it('turns on only with ?panoTune=1', () => {
    expect(tuneOn('?panoTune=1')).toBe(true);
    expect(tuneOn('?x=2&panoTune=1')).toBe(true);
    expect(tuneOn('?panoTune=0')).toBe(false);
    expect(tuneOn('')).toBe(false);
  });
});
