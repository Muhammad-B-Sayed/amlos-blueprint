// CR-N300 lens and sensor math. Plain functions, no model call.
// Distances in feet, target sizes in inches, angles in degrees.

const RAD = Math.PI / 180;

export const CR_N300 = {
  model: 'CR-N300',
  wideFocalMm: 3.67,
  hfovWideDeg: 65.6,
  hfovTeleDeg: 3.6, // nominal; the tangent model gives 3.69 at 20x
  vfovWideDeg: 39.8,
  vfovTeleDeg: 2.0, // nominal; the tangent model gives 2.07 at 20x
  minZoom: 1,
  maxZoom: 20,
  panMinDeg: -170,
  panMaxDeg: 170,
  tiltMinDeg: -30,
  tiltMaxDeg: 100,
  widthPx: 3840,
  heightPx: 2160,
  fps: 30,
} as const;

/** Sensor width in mm implied by the wide angle: 2 × 3.67 × tan(65.6°/2) = 4.73. */
export const SENSOR_WIDTH_MM = 2 * CR_N300.wideFocalMm * Math.tan((CR_N300.hfovWideDeg / 2) * RAD);

function angleAtZoom(wideDeg: number, zoom: number): number {
  if (!(zoom > 0)) throw new Error(`zoom must be above 0, got ${zoom}`);
  // Zoom scales the focal length, so it divides the tangent of the half angle.
  return (2 * Math.atan(Math.tan((wideDeg / 2) * RAD) / zoom)) / RAD;
}

/** Horizontal view angle in degrees at a zoom. 65.6 at 1x. Not clamped to 1..20. */
export function hfovAtZoom(zoom: number): number {
  return angleAtZoom(CR_N300.hfovWideDeg, zoom);
}

/** Vertical view angle in degrees at a zoom. 39.8 at 1x. Not clamped to 1..20. */
export function vfovAtZoom(zoom: number): number {
  return angleAtZoom(CR_N300.vfovWideDeg, zoom);
}

/** Focal length in mm at a zoom: 3.67 × zoom. */
export function focalMmAtZoom(zoom: number): number {
  return CR_N300.wideFocalMm * zoom;
}

/** Width in feet of the frame at a distance: 2 × d × tan(angle / 2). */
export function frameWidthFt(distanceFt: number, hfovDeg: number): number {
  return 2 * distanceFt * Math.tan((hfovDeg / 2) * RAD);
}

/** Height in feet of the frame at a distance. Pass a vertical angle. */
export function frameHeightFt(distanceFt: number, vfovDeg: number): number {
  return frameWidthFt(distanceFt, vfovDeg);
}

/** Pixels (of 3840) a target of this width gets across the frame. */
export function cropPixels(distanceFt: number, hfovDeg: number, targetWidthIn: number): number {
  return (targetWidthIn / (frameWidthFt(distanceFt, hfovDeg) * 12)) * CR_N300.widthPx;
}

/**
 * Zoom needed so the frame is exactly targetWidthIn × (1 + margin) wide.
 * margin defaults to 0.1 (10% extra in total). Not clamped: above 20 means out of reach,
 * below 1 means the target is wider than the wide frame.
 */
export function zoomToFrame(distanceFt: number, targetWidthIn: number, margin = 0.1): number {
  const halfWidthFt = (targetWidthIn * (1 + margin)) / 12 / 2;
  return Math.tan((CR_N300.hfovWideDeg / 2) * RAD) / (halfWidthFt / distanceFt);
}

export function zoomInRange(zoom: number): boolean {
  return zoom >= CR_N300.minZoom && zoom <= CR_N300.maxZoom;
}

export function clampZoom(zoom: number): number {
  return Math.min(CR_N300.maxZoom, Math.max(CR_N300.minZoom, zoom));
}
