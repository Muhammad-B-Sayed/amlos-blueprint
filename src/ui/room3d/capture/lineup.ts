// The line-up of a scan to the room, as a few numbers a person can nudge. Pure maths, no three.js.
//
// A scan file stores points in its own axes and units. Two steps take a raw point r to the app:
//   1. upright: a turn about x that puts the scan's up along three.js +y (u = U * r),
//   2. the fit (fit.ts, upAxis 'y'): plan (a, b) = (u.x, u.z), height h = u.y, then
//        xFt = scale * (cos(yaw) * a - sin(yaw) * b) + offsetXFt
//        yFt = scale * (sin(yaw) * a + cos(yaw) * b) + offsetYFt
//        zFt = scale * (h - floorHeight)
// The three.js position of that point is [xFt, zFt, yFt] (coords.ts). Every step is a proper
// turn or a uniform scale, so the scan is never mirrored.
import { applyFit, type FitRoom, type ScanFit } from '../fit';

/** Which way is up in the file. y-down is a turn of pi about x from y-up (the sample needs it). */
export type Upright = 'y-up' | 'y-down' | 'z-up' | 'z-down';

export type LineUp = {
  upright: Upright;
  /** Turn in plan, degrees. */
  yawDeg: number;
  /** Design feet per scan unit. */
  scale: number;
  offsetXFt: number;
  offsetYFt: number;
  /** The floor along the upright scan's up axis, in scan units. */
  floorHeight: number;
};

const RAD = Math.PI / 180;

/** Rows of the 3x3 turn for each upright choice. y-down: pi about x. z-up: -pi/2 about x (z goes to +y). */
export function uprightRows(u: Upright): [number, number, number][] {
  switch (u) {
    case 'y-up':
      return [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ];
    case 'y-down':
      return [
        [1, 0, 0],
        [0, -1, 0],
        [0, 0, -1],
      ];
    case 'z-up':
      return [
        [1, 0, 0],
        [0, 0, 1],
        [0, -1, 0],
      ];
    case 'z-down':
      return [
        [1, 0, 0],
        [0, 0, -1],
        [0, 1, 0],
      ];
  }
}

/** The other way up about the same axis (a turn of pi about x). */
export function flipped(u: Upright): Upright {
  return u === 'y-up' ? 'y-down' : u === 'y-down' ? 'y-up' : u === 'z-up' ? 'z-down' : 'z-up';
}

export const upAxisOf = (u: Upright): 'y' | 'z' => (u[0] as 'y' | 'z');

/** Raw scan points turned upright (three.js axes, y up). Reuses `out` when given. */
export function toUpright(raw: Float32Array, u: Upright, out?: Float32Array): Float32Array {
  const res = out ?? new Float32Array(raw.length);
  const m = uprightRows(u);
  for (let i = 0; i + 2 < raw.length; i += 3) {
    const x = raw[i];
    const y = raw[i + 1];
    const z = raw[i + 2];
    res[i] = m[0][0] * x + m[0][1] * y + m[0][2] * z;
    res[i + 1] = m[1][0] * x + m[1][1] * y + m[1][2] * z;
    res[i + 2] = m[2][0] * x + m[2][1] * y + m[2][2] * z;
  }
  return res;
}

/** Raw scan points to Design feet (x across, y toward the rear wall, z up). */
export function toDesign(raw: Float32Array, l: LineUp, out?: Float32Array): Float32Array {
  const up = toUpright(raw, l.upright, out);
  return applyFit(up, { upAxis: 'y', yawDeg: l.yawDeg, scale: l.scale, offsetXFt: l.offsetXFt, offsetYFt: l.offsetYFt, floorHeight: l.floorHeight }, up);
}

/** One raw point to Design feet. */
export function pointToDesign(r: [number, number, number], l: LineUp): { xFt: number; yFt: number; zFt: number } {
  const p = toDesign(Float32Array.from(r), l);
  return { xFt: p[0], yFt: p[1], zFt: p[2] };
}

/** Column-major 4x4 (three.js Matrix4.fromArray order): raw scan coordinates to three.js feet. */
export function lineUpMatrix(l: LineUp): number[] {
  const c = Math.cos(l.yawDeg * RAD) * l.scale;
  const s = Math.sin(l.yawDeg * RAD) * l.scale;
  // Rows acting on the upright point u: three.x = xFt, three.y = zFt, three.z = yFt.
  const fit = [
    [c, 0, -s, l.offsetXFt],
    [0, l.scale, 0, -l.scale * l.floorHeight],
    [s, 0, c, l.offsetYFt],
  ];
  const U = uprightRows(l.upright);
  const rows: number[][] = fit.map((row) => [0, 1, 2].map((j) => row[0] * U[0][j] + row[1] * U[1][j] + row[2] * U[2][j]).concat(row[3]));
  rows.push([0, 0, 0, 1]);
  const out: number[] = [];
  for (let col = 0; col < 4; col++) for (let row = 0; row < 4; row++) out.push(rows[row][col] + 0);
  return out;
}

/**
 * A hand-made calibration (as in src/fixtures/scan-apartment.ts) as a line-up:
 * app = ftPerUnit * (Ry(yaw) * Rx(flip) * raw - originScan), three.js axes.
 */
export function lineUpFromCalibration(cal: { flipXRad: number; yawDeg: number; originScan: readonly [number, number, number] | readonly number[]; ftPerUnit: number }): LineUp {
  const flip = Math.abs(Math.abs(cal.flipXRad) - Math.PI) < 1e-6;
  // Ry(a) on (u.x, u.z) gives x' = c*a + s*b, z' = -s*a + c*b: the fit's yaw is -a.
  return {
    upright: flip ? 'y-down' : 'y-up',
    yawDeg: -cal.yawDeg,
    scale: cal.ftPerUnit,
    offsetXFt: -cal.ftPerUnit * cal.originScan[0] + 0,
    offsetYFt: -cal.ftPerUnit * cal.originScan[2] + 0,
    floorHeight: cal.originScan[1] / 1,
  };
}

export function lineUpFromFit(fit: Pick<ScanFit, 'yawDeg' | 'scale' | 'offsetXFt' | 'offsetYFt' | 'floorHeight'>, upright: Upright): LineUp {
  return { upright, yawDeg: fit.yawDeg, scale: fit.scale, offsetXFt: fit.offsetXFt, offsetYFt: fit.offsetYFt, floorHeight: fit.floorHeight };
}

// ---------- nudges ----------
// Turns and size changes pivot about the room's centre, so the part of the scan that already
// sits there stays put and the person sees only the change they asked for.

const centre = (room: FitRoom) => ({ x: room.widthFt / 2, y: room.depthFt / 2 });

/** The scan-plan point (a, b) that lands on a plan point (x, y) in feet. */
function planInverse(l: LineUp, x: number, y: number): [number, number] {
  const c = Math.cos(l.yawDeg * RAD);
  const s = Math.sin(l.yawDeg * RAD);
  const dx = (x - l.offsetXFt) / l.scale;
  const dy = (y - l.offsetYFt) / l.scale;
  return [c * dx + s * dy, -s * dx + c * dy];
}

/** Changes yaw and scale, keeping the room centre fixed on the scan. */
function pivot(l: LineUp, room: FitRoom, yawDeg: number, scale: number): LineUp {
  const m = centre(room);
  const [a, b] = planInverse(l, m.x, m.y);
  const c = Math.cos(yawDeg * RAD);
  const s = Math.sin(yawDeg * RAD);
  return { ...l, yawDeg, scale, offsetXFt: m.x - scale * (c * a - s * b), offsetYFt: m.y - scale * (s * a + c * b) };
}

/** Turn the scan by deg in plan (positive turns x toward y). Kept in [0, 360). */
export function turn(l: LineUp, deg: number, room: FitRoom): LineUp {
  const next = (((l.yawDeg + deg) % 360) + 360) % 360;
  return pivot(l, room, Math.round(next * 1e6) / 1e6, l.scale);
}

/** Grow or shrink the scan by a factor (1.01 is 1% bigger). The floor stays on the floor. */
export function resize(l: LineUp, factor: number, room: FitRoom): LineUp {
  return pivot(l, room, l.yawDeg, l.scale * factor);
}

/** Move the scan in plan, in feet. */
export function shift(l: LineUp, dxFt: number, dyFt: number): LineUp {
  return { ...l, offsetXFt: l.offsetXFt + dxFt, offsetYFt: l.offsetYFt + dyFt };
}

/** Raise the scan by dzFt feet (the floor in the scan moves up). */
export function lift(l: LineUp, dzFt: number): LineUp {
  return { ...l, floorHeight: l.floorHeight - dzFt / l.scale };
}

/** Plain numbers for the panel. */
export function describeLineUp(l: LineUp): { turnDeg: string; sizePct: string; floorFt: string } {
  return { turnDeg: `${(Math.round(l.yawDeg * 10) / 10).toFixed(1)} degrees`, sizePct: `${l.scale.toFixed(3)} ft per unit`, floorFt: `${(l.scale * l.floorHeight).toFixed(2)} ft` };
}
