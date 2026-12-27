import { describe, expect, it } from 'vitest';
import { scanApartmentCalibration } from '../../../fixtures/scan-apartment';
import { flipped, lift, lineUpFromCalibration, lineUpMatrix, pointToDesign, resize, shift, toDesign, toUpright, turn, uprightRows, type LineUp, type Upright } from './lineup';

const room = { widthFt: 20, depthFt: 16, ceilingFt: 9 };
const base: LineUp = { upright: 'y-up', yawDeg: 30, scale: 3.28084, offsetXFt: 4, offsetYFt: -2, floorHeight: 0.4 };

/** Applies a column-major 4x4 to a point. */
function apply(m: number[], p: [number, number, number]): [number, number, number] {
  return [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]) as [number, number, number];
}

describe('upright', () => {
  it('turns each choice so its up lands on three.js +y, never mirrored', () => {
    const up: Record<Upright, [number, number, number]> = { 'y-up': [0, 1, 0], 'y-down': [0, -1, 0], 'z-up': [0, 0, 1], 'z-down': [0, 0, -1] };
    for (const u of Object.keys(up) as Upright[]) {
      const [x, y, z] = toUpright(Float32Array.from(up[u]), u);
      expect([x, y, z].map((v) => Math.round(v))).toEqual([0, 1, 0]);
      const m = uprightRows(u);
      const det = m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
      expect(det).toBe(1);
    }
  });

  it('flips about the same axis', () => {
    expect(flipped('y-up')).toBe('y-down');
    expect(flipped('y-down')).toBe('y-up');
    expect(flipped('z-up')).toBe('z-down');
    expect(flipped('z-down')).toBe('z-up');
  });
});

describe('lineUpMatrix', () => {
  it('matches the sample scan calibration matrix', () => {
    const l = lineUpFromCalibration(scanApartmentCalibration);
    const m = lineUpMatrix(l);
    scanApartmentCalibration.matrix.forEach((v, i) => expect(m[i]).toBeCloseTo(v, 9));
  });

  it('puts a point where toDesign says, in three.js axes [x, z, y]', () => {
    for (const u of ['y-up', 'y-down', 'z-up', 'z-down'] as Upright[]) {
      const l = { ...base, upright: u };
      const r: [number, number, number] = [1.2, -0.7, 2.5];
      const d = pointToDesign(r, l);
      const t = apply(lineUpMatrix(l), r);
      expect(t[0]).toBeCloseTo(d.xFt, 4);
      expect(t[1]).toBeCloseTo(d.zFt, 4);
      expect(t[2]).toBeCloseTo(d.yFt, 4);
    }
  });

  it('keeps a turn proper (determinant of the 3x3 part is scale cubed)', () => {
    const m = lineUpMatrix(base);
    const a = [m[0], m[1], m[2]];
    const b = [m[4], m[5], m[6]];
    const c = [m[8], m[9], m[10]];
    const det = a[0] * (b[1] * c[2] - b[2] * c[1]) - b[0] * (a[1] * c[2] - a[2] * c[1]) + c[0] * (a[1] * b[2] - a[2] * b[1]);
    expect(det).toBeCloseTo(base.scale ** 3, 6);
  });
});

describe('nudges', () => {
  const centreOf = (l: LineUp) => {
    // The raw point that sits on the room centre stays there after a turn or a resize.
    const c = Math.cos((l.yawDeg * Math.PI) / 180);
    const s = Math.sin((l.yawDeg * Math.PI) / 180);
    const dx = (room.widthFt / 2 - l.offsetXFt) / l.scale;
    const dy = (room.depthFt / 2 - l.offsetYFt) / l.scale;
    return [c * dx + s * dy, l.floorHeight, -s * dx + c * dy] as [number, number, number];
  };

  it('turns and resizes about the room centre', () => {
    const r = centreOf(base);
    for (const next of [turn(base, 0.5, room), turn(base, 180, room), resize(base, 1.01, room), resize(base, 1 / 1.01, room)]) {
      const p = pointToDesign(r, next);
      expect(p.xFt).toBeCloseTo(room.widthFt / 2, 6);
      expect(p.yFt).toBeCloseTo(room.depthFt / 2, 6);
    }
  });

  it('turns by the asked amount and wraps to [0, 360)', () => {
    expect(turn(base, 0.5, room).yawDeg).toBeCloseTo(30.5, 9);
    expect(turn(base, -45, room).yawDeg).toBeCloseTo(345, 9);
    expect(turn(turn(base, 180, room), 180, room).yawDeg).toBeCloseTo(30, 9);
    expect(resize(base, 1.01, room).scale).toBeCloseTo(base.scale * 1.01, 9);
  });

  it('moves and lifts in feet', () => {
    const r: [number, number, number] = [0.3, 0.9, -1.1];
    const a = pointToDesign(r, base);
    const b = pointToDesign(r, shift(base, 0.25, -0.25));
    expect(b.xFt - a.xFt).toBeCloseTo(0.25, 5);
    expect(b.yFt - a.yFt).toBeCloseTo(-0.25, 5);
    const c = pointToDesign(r, lift(base, 0.1));
    expect(c.zFt - a.zFt).toBeCloseTo(0.1, 5);
  });

  it('maps many points in one pass, reusing a buffer', () => {
    const pts = new Float32Array([1, 2, 3, 4, 5, 6]);
    const out = new Float32Array(6);
    expect(toDesign(pts, base, out)).toBe(out);
    expect(pts[0]).toBe(1);
  });
});
