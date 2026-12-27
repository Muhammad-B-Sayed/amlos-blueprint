import { describe, expect, it } from 'vitest';
import { classroom } from '../../../fixtures/classroom';
import { designReview } from '../../../fixtures/design-review';
import { scanApartment } from '../../../fixtures/scan-apartment';
import { ultrasoundLab } from '../../../fixtures/ultrasound-lab';
import type { Design } from '../../../contract';
import { roomModel } from '../model';
import { runChecks } from '../../../checks';
import {
  bedHeadEnd,
  boardStyle,
  boxStyle,
  cartStyle,
  clockSpot,
  faceToward,
  handCount,
  isSeated,
  keepOutFurniture,
  lightPanels,
  lightPoints,
  openingFor,
  segmentsAround,
  tableStyle,
} from './plan';
import { solidStyle } from './furniture';

const modelOf = (d: Design) => roomModel(d, d.scenes[d.scenes.length - 1].id, runChecks(d));

describe('segmentsAround', () => {
  it('cuts padded gaps out of a wall and keeps the rest in order', () => {
    expect(segmentsAround(26, [[20, 23.4]], 0.3)).toEqual([
      [0, 19.7],
      [23.7, 26],
    ]);
  });
  it('merges overlapping gaps and clamps to the wall', () => {
    expect(segmentsAround(10, [[-1, 2], [1.5, 4], [9, 12]])).toEqual([[4, 9]]);
  });
  it('gives the whole wall when there is no gap', () => {
    expect(segmentsAround(8, [])).toEqual([[0, 8]]);
  });
});

describe('openingFor', () => {
  const room = { widthFt: 26, depthFt: 20, ceilingFt: 10 };
  it('makes a door on the wall a door-named Keep-out area touches, hinge at the nearer corner', () => {
    const o = openingFor({ id: 'd', label: 'Corridor door', xFt: 20, yFt: 0, widthFt: 3.4, depthFt: 0.5, heightFt: 7 }, room)!;
    expect(o).toMatchObject({ kind: 'door', wall: 'front', from: 20, to: 23.4, heightFt: 7, hinge: 'to' });
  });
  it('makes an opening for an arch on a side wall', () => {
    const o = openingFor({ id: 'a', label: 'Arch to the bedroom hall', xFt: 0, yFt: 10.6, widthFt: 0.8, depthFt: 3.7, heightFt: 7.9 }, { widthFt: 19.4, depthFt: 24.4, ceilingFt: 10.7 })!;
    expect(o.kind).toBe('opening');
    expect(o.wall).toBe('left');
    expect(o.from).toBeCloseTo(10.6);
    expect(o.to).toBeCloseTo(14.3);
  });
  it('ignores a door-named area in the middle of the room, and areas not named like a doorway', () => {
    expect(openingFor({ id: 'x', label: 'Door swing', xFt: 10, yFt: 8, widthFt: 3, depthFt: 3, heightFt: 7 }, room)).toBeNull();
    expect(openingFor({ id: 'y', label: 'Student seating', xFt: 3, yFt: 10, widthFt: 20, depthFt: 9, heightFt: 4.5 }, room)).toBeNull();
  });
});

describe('keepOutFurniture', () => {
  it('fills a shelf area against its wall with cabinets about 3.7 ft wide', () => {
    const f = keepOutFurniture({ id: 's', label: 'Shelf of unreleased parts', xFt: 22.5, yFt: 11, widthFt: 1.5, depthFt: 6, heightFt: 7 }, { widthFt: 24, depthFt: 18 });
    expect(f).toMatchObject({ kind: 'cabinets', wall: 'right', from: 11, to: 17, depthFt: 1.5, heightFt: 7, count: 2 });
  });
  it('puts rows of seats inside a seating area, facing the board', () => {
    const k = { id: 'k', label: 'Student seating', xFt: 3, yFt: 10, widthFt: 24, depthFt: 13, heightFt: 4.5 };
    const m = modelOf(classroom);
    const f = keepOutFurniture(k, classroom.room, m.solids.filter((s) => s.kind === 'board'));
    expect(f?.kind).toBe('seats');
    if (f?.kind !== 'seats') return;
    expect(f.facing).toBeCloseTo(-Math.PI / 2); // the blackboard is on the front wall
    expect(f.seats.length).toBeGreaterThan(20);
    for (const p of f.seats) {
      expect(p.xFt).toBeGreaterThan(k.xFt);
      expect(p.xFt).toBeLessThan(k.xFt + k.widthFt);
      expect(p.yFt).toBeGreaterThan(k.yFt);
      expect(p.yFt).toBeLessThan(k.yFt + k.depthFt);
    }
  });
  it('draws nothing for an area with no furniture word', () => {
    expect(keepOutFurniture({ id: 'a', label: 'Corridor door', xFt: 20, yFt: 0, widthFt: 3.4, depthFt: 0.5, heightFt: 7 }, { widthFt: 26, depthFt: 20 })).toBeNull();
  });
});

describe('ceiling lights', () => {
  it('puts 2 by 4 ft panels on the 2 ft grid, inside the room', () => {
    for (const [W, D] of [[26, 20], [30, 24], [24, 18], [19.4, 24.4]]) {
      const panels = lightPanels(W, D);
      expect(panels.length).toBeGreaterThan(0);
      for (const p of panels) {
        expect((p.xFt - 1) % 2).toBe(0);
        expect((p.yFt - 2) % 2).toBe(0);
        expect(p.xFt - 1).toBeGreaterThanOrEqual(0);
        expect(p.xFt + 1).toBeLessThanOrEqual(W);
        expect(p.yFt + 2).toBeLessThanOrEqual(D);
      }
    }
  });
  it('keeps the real lights to four at most', () => {
    expect(lightPoints(30, 24)).toHaveLength(4);
    expect(lightPoints(12, 10)).toHaveLength(1);
  });
});

describe('styles from labels and kinds', () => {
  it('reads board labels', () => {
    expect(boardStyle('Whiteboard')).toBe('whiteboard');
    expect(boardStyle('Blackboard')).toBe('chalk');
    expect(boardStyle('Wall screen')).toBe('screen');
    expect(boardStyle('Test charts')).toBe('chart');
  });
  it('reads cart and box labels', () => {
    expect(cartStyle('Console')).toBe('console');
    expect(cartStyle('Monitor')).toBe('monitor');
    expect(boxStyle('Seal')).toBe('rubber');
    expect(boxStyle('Connector')).toBe('metal');
    expect(boxStyle('pH meter')).toBe('instrument');
    expect(boxStyle('Pump mock-up')).toBe('device');
  });
  it('counts hands from the label', () => {
    expect(handCount('Probe hand')).toBe(1);
    expect(handCount('Hands at the bench')).toBe(2);
  });
});

describe('the fixture rooms', () => {
  it('ultrasound lab: a bed with its pillow toward the near wall, a door, a standing trainer facing the bed, a hand toward the trainer', () => {
    const m = modelOf(ultrasoundLab);
    const bed = m.solids.find((s) => s.label === 'Bed')!;
    expect(tableStyle(bed)).toBe('bed');
    expect(bedHeadEnd(bed, m.shell)).toEqual({ axis: 'y', sign: -1 });
    const trainer = m.solids.find((s) => s.kind === 'person')!;
    expect(isSeated(trainer)).toBe(false);
    const a = faceToward(trainer, m.solids, m.shell, ['table', 'cart', 'hand', 'box']);
    expect(Math.cos(a)).toBeLessThan(0); // the bed is to the trainer's -x side
    const hand = m.solids.find((s) => s.kind === 'hand')!;
    const h = faceToward(hand, m.solids, m.shell, ['person'], 8);
    expect(Math.cos(h)).toBeGreaterThan(0.9); // the trainer stands at +x
    const doors = ultrasoundLab.room.keepOut.map((k) => openingFor(k, ultrasoundLab.room)).filter(Boolean);
    expect(doors).toHaveLength(1);
  });
  it('sample scan room: the presenter is seated', () => {
    const m = modelOf(scanApartment);
    const p = m.solids.find((s) => s.kind === 'person')!;
    expect(isSeated(p)).toBe(true);
  });
  it('every fixture gets a style for every solid, and a clock spot clear of cameras', () => {
    for (const d of [ultrasoundLab, classroom, designReview, scanApartment]) {
      const m = modelOf(d);
      for (const s of m.solids) expect(() => JSON.stringify(solidStyle(s, m))).not.toThrow();
      const openings = d.room.keepOut.map((k) => openingFor(k, d.room)).filter((o) => o !== null);
      const spot = clockSpot(m.shell, m.solids.filter((s) => s.kind === 'board'), openings, m.cameras);
      if (!spot) continue;
      for (const c of m.cameras) {
        const sameWall = (spot.wall === 'left' && c.position.xFt < 1.5) || (spot.wall === 'right' && c.position.xFt > m.shell.widthFt - 1.5) || (spot.wall === 'front' && c.position.yFt < 1.5) || (spot.wall === 'rear' && c.position.yFt > m.shell.depthFt - 1.5);
        if (!sameWall) continue;
        const along = spot.wall === 'left' || spot.wall === 'right' ? c.position.yFt : c.position.xFt;
        expect(Math.abs(along - spot.along)).toBeGreaterThan(2);
      }
    }
  });
});

describe('Probe hand and trainer', () => {
  it('draws one connected sleeve only when a trainer is within reach', () => {
    const lab = ultrasoundLab;
    const m = roomModel(lab, lab.modes[1].sceneId, runChecks(lab));
    const hand = m.solids.find(s => s.kind === 'hand')!;
    const trainer = m.solids.find(s => s.kind === 'person')!;
    expect(solidStyle(trainer, m).reaching).toBe(true);
    expect(solidStyle(hand, m).operator).toBeTruthy();
    const far = { ...trainer, bounds: { ...trainer.bounds, xFt: 21 } };
    const moved = { ...m, solids: [far, hand] };
    expect(solidStyle(far, moved).reaching).toBe(false);
    expect(solidStyle(hand, moved).operator).toBeNull();
  });
});
