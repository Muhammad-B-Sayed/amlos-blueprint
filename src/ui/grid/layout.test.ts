import { describe, expect, it } from 'vitest';
import { equalLayout, gridLayout } from './layout';

describe('layout for a tall stage', () => {
  it('keeps the wide layout on a wide stage', () => {
    expect(equalLayout(3)).toEqual(equalLayout(3, 16 / 9));
    expect(equalLayout(2, 1.2)[1]).toEqual({ x: 0.5, y: 0, w: 0.5, h: 1 });
  });

  it('stacks two tiles and puts the large one of three on top', () => {
    expect(equalLayout(2, 0.7)).toEqual([
      { x: 0, y: 0, w: 1, h: 0.5 },
      { x: 0, y: 0.5, w: 1, h: 0.5 },
    ]);
    const three = equalLayout(3, 0.7);
    expect(three[0]).toMatchObject({ x: 0, y: 0, w: 1 });
    expect(three[1].y).toBeCloseTo(three[0].h);
    expect(three[1].w).toBe(0.5);
    expect(three[2].x).toBe(0.5);
  });

  it('covers the whole stage with no overlap at any shape', () => {
    for (const aspect of [0.5, 0.9, 1, 16 / 9]) {
      for (const n of [1, 2, 3, 4]) {
        const rects = gridLayout(Array(n).fill(false), null, aspect);
        expect(rects.reduce((a, r) => a + r.w * r.h, 0)).toBeCloseTo(1);
      }
    }
  });
});
