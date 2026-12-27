// The automatic fit and the line-up maths on real scan points: 15,000 splat centres from the
// sample scan (see fixtures/README.md). The hand-checked calibration in the scan fixture is the truth.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { fitScan } from '../fit';
import { coverage } from '../coverage';
import { scanApartmentCalibration } from '../../../fixtures/scan-apartment';
import { lineUpFromCalibration, lineUpFromFit, toDesign, toUpright } from './lineup';
import { guessUpright } from './upright';

const buf = readFileSync(fileURLToPath(new URL('./fixtures/apartment-raw-15k.bin', import.meta.url)));
const raw = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const room = scanApartmentCalibration.room;
const truth = lineUpFromCalibration(scanApartmentCalibration);

describe('the sample scan', () => {
  it('has 15,000 points', () => {
    expect(raw.length).toBe(45_000);
  });

  it('is guessed upside down in y, as the file stores it', () => {
    expect(guessUpright(raw)).toBe('y-down');
  });

  it('lined up by its calibration, sits in the room box', () => {
    const p = toDesign(raw, truth);
    // The densest quarter foot of height below 3 ft is the floor, at z = 0.
    const bins = new Array(16).fill(0); // -1 to 3 ft
    for (let i = 2; i < p.length; i += 3) {
      if (p[i - 2] < 0 || p[i - 2] > room.widthFt || p[i - 1] < 0 || p[i - 1] > room.depthFt) continue;
      const k = Math.floor((p[i] + 1) / 0.25);
      if (k >= 0 && k < 16) bins[k]++;
    }
    const peak = bins.indexOf(Math.max(...bins));
    expect(Math.abs(-1 + (peak + 0.5) * 0.25)).toBeLessThanOrEqual(0.25);
    const res = coverage(p, room);
    expect(res.percent).toBeGreaterThan(60);
    expect(res.findings.some((f) => f.words === 'Left wall, front third: record again')).toBe(true);
  });

  it('gets the turn and the scale nearly right, and says the fit is a guess', () => {
    const fit = fitScan(toUpright(raw, 'y-down'), 'y', room);
    expect(fit.method).toBe('walls');
    // Up to the 180 degree ambiguity of a box room.
    const d = Math.abs((((fit.yawDeg - truth.yawDeg) % 180) + 180) % 180);
    expect(Math.min(d, 180 - d)).toBeLessThan(0.6);
    expect(Math.abs(fit.scale / truth.scale - 1)).toBeLessThan(0.05);
    // The scan runs into the kitchen and out onto the patio, so it cannot know where the room is
    // across: it must say so instead of claiming a good fit.
    expect(fit.enclosed).toBeLessThan(0.8);
    expect(fit.poor).toBe(true);
    expect(fit.note).toMatch(/holds more than this room/);
  });

  it('places the front and rear walls within a foot', () => {
    const fit = fitScan(toUpright(raw, 'y-down'), 'y', room);
    const l = lineUpFromFit(fit, 'y-down');
    // Where the true front-left floor corner and the true rear-right corner land under the fit.
    const corners = new Float32Array([
      // raw points of Design (0, 0, 0) and (W, D, 0): invert the calibration by hand.
      ...rawOf(0, 0),
      ...rawOf(room.widthFt, room.depthFt),
    ]);
    const p = toDesign(corners, l);
    const turned = Math.abs(fit.yawDeg - truth.yawDeg) > 90;
    const [front, rear] = turned ? [p[4], p[1]] : [p[1], p[4]];
    expect(Math.abs(turned ? room.depthFt - front : front)).toBeLessThan(1);
    expect(Math.abs(turned ? -rear + room.depthFt : rear - room.depthFt)).toBeLessThan(1);
  });
});

/** The raw file point under a floor point (xFt, yFt) of the Design, through the calibration. */
function rawOf(xFt: number, yFt: number): [number, number, number] {
  const { scale, yawDeg, offsetXFt, offsetYFt } = truth;
  const c = Math.cos((yawDeg * Math.PI) / 180);
  const s = Math.sin((yawDeg * Math.PI) / 180);
  const dx = (xFt - offsetXFt) / scale;
  const dy = (yFt - offsetYFt) / scale;
  const a = c * dx + s * dy;
  const b = -s * dx + c * dy;
  // Upright y-down: raw = (a, -h, -b), h = floor.
  return [a, -truth.floorHeight, -b];
}
