import { describe, expect, it } from 'vitest';
import { DesignSchema } from '../contract';
import { runChecks } from '../checks';
import { proposeFixes } from '../fixes';
import { shapeProblems } from './fixture-audit';
import { SCAN_APARTMENT_IDS as IDS, calibrationMatrix, scanApartment, scanApartmentCalibration as CAL } from './scan-apartment';

/** Raw scan coordinates (as the file stores them) to Design feet, through the calibration matrix. */
function rawToDesign([x, y, z]: [number, number, number]) {
  const m = CAL.matrix; // column-major
  const t = [0, 1, 2].map((r) => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]);
  return { xFt: t[0], yFt: t[2], zFt: t[1] }; // three.js [x, z, y] back to Design
}

describe('sample scan Design', () => {
  it('parses against the schema and keeps its shape rules', () => {
    expect(DesignSchema.parse(scanApartment)).toEqual(scanApartment);
    expect(scanApartment.template).toBe('design-review');
    expect(shapeProblems(scanApartment)).toEqual([]);
  });

  it('gives the intended Check results: all pass but the arch showing in the room View', () => {
    const got = runChecks(scanApartment).map((r) => `${r.status} ${r.checkId} ${r.subjectId}`);
    expect(got).toEqual([
      'pass references design-scan-apartment',
      'pass reach cam-a',
      'pass reach cam-b',
      'pass one-framing cam-a',
      'pass one-framing cam-b',
      'pass crop-sharpness src-room',
      'pass crop-sharpness src-table',
      'pass crop-sharpness src-presenter',
      'pass crop-sharpness src-wall-screen',
      'pass legibility src-wall-screen',
      'fail keep-out src-room',
      'pass keep-out src-table',
      'pass keep-out src-presenter',
      'pass keep-out src-wall-screen',
    ]);
  });

  it('gives the known numbers', () => {
    const r = runChecks(scanApartment);
    const n = (checkId: string, subjectId: string) => r.find((x) => x.checkId === checkId && x.subjectId === subjectId)!.numbers.pixels;
    expect(n('crop-sharpness', IDS.srcRoom)).toBe(3445);
    expect(n('crop-sharpness', IDS.srcTable)).toBe(1561);
    expect(n('crop-sharpness', IDS.srcPresenter)).toBe(990);
    expect(n('crop-sharpness', IDS.srcScreen)).toBe(2591);
    expect(n('legibility', IDS.srcScreen)).toBe(55);
  });

  it('trimming the room View clears the failure and leaves every Check passing', () => {
    const failed = runChecks(scanApartment).find((x) => x.status !== 'pass')!;
    const trim = proposeFixes(scanApartment, failed).find((f) => f.id === `fix-trim-${IDS.srcRoom}`);
    expect(trim).toBeDefined();
    const after = trim!.apply(scanApartment);
    expect(runChecks(after).filter((x) => x.status !== 'pass')).toEqual([]);
  });

  it('keeps every target, Keep-out area and camera inside the room box', () => {
    const { widthFt: w, depthFt: d, ceilingFt: h } = scanApartment.room;
    const inside = (x: number, y: number, z: number) => x >= 0 && x <= w && y >= 0 && y <= d && z >= 0 && z <= h;
    for (const t of scanApartment.room.targets) expect(inside(t.xFt, t.yFt, t.zFt), t.id).toBe(true);
    for (const c of scanApartment.cameras) expect(inside(c.xFt, c.yFt, c.zFt), c.id).toBe(true);
    for (const k of scanApartment.room.keepOut) {
      expect(inside(k.xFt, k.yFt, 0), k.id).toBe(true);
      expect(inside(k.xFt + k.widthFt, k.yFt + k.depthFt, k.heightFt), k.id).toBe(true);
    }
    expect(CAL.room).toEqual({ widthFt: w, depthFt: d, ceilingFt: h });
  });

  it('the matrix is the four plain calibration steps', () => {
    expect(CAL.matrix).toEqual(calibrationMatrix(CAL.yawDeg, CAL.ftPerUnit, [...CAL.originScan]));
    // Uniform scale, no mirror: the 3x3 part has determinant +ftPerUnit^3.
    const m = CAL.matrix;
    const det =
      m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);
    expect(det).toBeCloseTo(CAL.ftPerUnit ** 3, 6);
  });

  it('puts things measured in the raw scan where the Design has them', () => {
    // Centre of the wall screen, read off the raw scan (metres, y and z stored downward).
    const screen = rawToDesign([-9.44, -1.11, -8.0]);
    const t = scanApartment.room.targets.find((x) => x.id === IDS.tgtScreen)!;
    expect(Math.abs(screen.xFt - t.xFt)).toBeLessThan(0.3);
    expect(Math.abs(screen.yFt - t.yFt)).toBeLessThan(0.3);
    expect(Math.abs(screen.zFt - t.zFt)).toBeLessThan(0.3);
    // The dining table top is 0.76 scan units up: 30 inches. The kitchen counter, 0.91: 36 inches.
    expect(rawToDesign([-8, -0.76, -2]).zFt * 12).toBeCloseTo(30, 0);
    expect(rawToDesign([-13.7, -0.91, -1.5]).zFt * 12).toBeCloseTo(36, 0);
  });
});
