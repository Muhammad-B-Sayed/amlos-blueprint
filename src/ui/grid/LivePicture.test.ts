import { describe, expect, it } from 'vitest';
import { ZOOM_SCALE_MAX, ZOOM_SCALE_MIN, zoomScale } from './LivePicture';

describe('zoomScale', () => {
  it('is live zoom over designed zoom', () => {
    expect(zoomScale(12, 12)).toBe(1);
    expect(zoomScale(13.5, 12)).toBeCloseTo(1.125);
    expect(zoomScale(4.5, 6)).toBeCloseTo(0.75);
  });
  it('stays within a sensible range', () => {
    expect(zoomScale(20, 2)).toBe(ZOOM_SCALE_MAX);
    expect(zoomScale(1, 12)).toBe(ZOOM_SCALE_MIN);
  });
  it('is 1 when there is no camera zoom', () => {
    expect(zoomScale(null, 12)).toBe(1);
    expect(zoomScale(3, null)).toBe(1);
  });
});
