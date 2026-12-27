import { describe, expect, it } from 'vitest';
import { FIXTURES, fixtureFor } from '../fixtures';
import { layoutErrors } from './layout';
import { withoutIds } from './text';

describe('layout guard', () => {
  it.each(Object.entries(FIXTURES))('finds nothing wrong in the %s Design', (_t, d) => {
    expect(layoutErrors(d, d)).toEqual([]);
  });

  it('flags a room shrunk under cameras, targets and Keep-out areas', () => {
    const d = fixtureFor('hands-on-training');
    d.room.widthFt = 22;
    d.room.depthFt = 16;
    const errors = layoutErrors(d).join('\n');
    expect(errors).toMatch(/Camera A is at \(13, 20, 9\), outside the 22 by 16 ft room/);
    expect(errors).toMatch(/Keep-out area Corridor door runs from \(20, 0\) to \(23\.4, 0\.5\)/);
  });

  it('flags a target outside the room', () => {
    const d = fixtureFor('design-review');
    d.room.targets[0].yFt = d.room.depthFt + 2;
    expect(layoutErrors(d).join(' ')).toMatch(new RegExp(`Target ${d.room.targets[0].label} is at .*outside`));
  });

  it('flags a camera 2 ft off every wall, and accepts one within 1 ft or on the ceiling', () => {
    const d = fixtureFor('hands-on-training');
    d.room.widthFt = 28;
    d.room.depthFt = 22; // Camera A stays at y = 20: 2 ft off the rear wall, and 3 ft below the ceiling
    d.cameras[0].zFt = 7;
    expect(layoutErrors(d).join(' ')).toMatch(/Camera A is at \(13, 20, 7\), 2 ft from the nearest wall or the ceiling/);
    d.cameras[0].yFt = 21.2;
    expect(layoutErrors(d)).toEqual([]);
    d.cameras[0] = { ...d.cameras[0], yFt: 11, zFt: 9.5 }; // ceiling mount, 0.5 ft below a 10 ft ceiling
    expect(layoutErrors(d)).toEqual([]);
  });

  it('flags a resized room whose targets kept the template places, only when given the template', () => {
    const template = fixtureFor('classroom');
    const d = structuredClone(template);
    d.room.widthFt = 120;
    d.room.depthFt = 95;
    for (const c of d.cameras) {
      if (c.xFt > 1) c.xFt = c.xFt === template.room.widthFt ? 120 : c.xFt * 4;
      c.yFt = Math.min(c.yFt * 4, 95);
    }
    expect(layoutErrors(d, template).join(' ')).toMatch(/now 120 by 95 ft instead of the template's 30 by 24 ft, but \d of \d targets kept/);
    expect(layoutErrors(d).join(' ')).not.toMatch(/kept the template/);
    for (const t of d.room.targets) t.xFt *= 4;
    expect(layoutErrors(d, template).join(' ')).not.toMatch(/kept the template/);
  });
});

describe('ids in messages', () => {
  const d = fixtureFor('hands-on-training');

  it('drops a bracketed id and turns a bare one into its label', () => {
    expect(withoutIds('The rear camera (cam-a) covers the whiteboard.', d)).toBe('The rear camera covers the whiteboard.');
    expect(withoutIds('Both cameras (cam-a, cam-b) hold one framing.', d)).toBe('Both cameras hold one framing.');
    expect(withoutIds('src-probe-hand comes from cam-a.', d)).toBe('Probe hand comes from Camera A.');
  });

  it('leaves a message without ids exactly as it was', () => {
    for (const m of ['Moved the logo to the bottom left corner.', 'It runs  142 pixels , wide.']) expect(withoutIds(m, d)).toBe(m);
  });
});
