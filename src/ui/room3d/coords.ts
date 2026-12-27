// The one place feet in Design axes turn into three.js axes and back.
// Design: origin at the front-left floor corner, x across, y toward the rear wall, z up (feet).
// three.js: [xFt, zFt, yFt], so y is up. The swap is its own inverse. Never negate an axis.
// No three.js import here, so pure code and tests can use it. Layers wrap the tuple in a Vector3.
import type { PointFt, Vec3 } from '../../optics';

/** A three.js position or direction as a plain tuple: [x, y (up), z]. */
export type ThreeTuple = [number, number, number];

/** A point in feet to three.js units (one unit is one foot). */
export function toThree(p: PointFt): ThreeTuple {
  return [p.xFt, p.zFt, p.yFt];
}

/** A three.js position back to a point in feet. */
export function fromThree(t: { x: number; y: number; z: number } | ThreeTuple): PointFt {
  const [x, y, z] = Array.isArray(t) ? t : [t.x, t.y, t.z];
  return { xFt: x, yFt: z, zFt: y };
}

/** A direction in Design axes ([x, y, z], as cameraBasis returns) to three.js axes. */
export function dirToThree(v: Vec3): ThreeTuple {
  return [v[0], v[2], v[1]];
}

/** A three.js direction back to Design axes. */
export function dirFromThree(t: { x: number; y: number; z: number } | ThreeTuple): Vec3 {
  const [x, y, z] = Array.isArray(t) ? t : [t.x, t.y, t.z];
  return [x, z, y];
}

/** Sizes in feet along Design x (across), y (deep) and z (up), as three.js box sizes [width, height, depth]. */
export function sizeToThree(s: { xFt: number; yFt: number; zFt: number }): ThreeTuple {
  return [s.xFt, s.zFt, s.yFt];
}
