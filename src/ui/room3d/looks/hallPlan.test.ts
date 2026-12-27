import { describe, expect, it } from 'vitest';
import { CONVOCATION_HALL as HALL } from '../venue';
import {
  ARCH,
  ARCH_BAND_FT,
  FIRST_SOFFIT_FT,
  TIER_ROWS,
  tierFloorFt,
  CENTRE_BLOCK_SEATS,
  BOWL_R,
  DRUM_R,
  FIRST,
  SECOND,
  SEAT_PITCH_FT,
  STAGE,
  TIER_REAR_FT,
  pastTierFront,
  archTopFt,
  balconyDepthAt,
  chandelierPoints,
  consoleCorners,
  domeZAt,
  doorPlaces,
  hallSeats,
  inBay,
  inCentreFloor,
  inTiers,
  laylightZAt,
  lipA,
  mainAisleAt,
  onStage,
  pierClearance,
  radiusOf,
  screenPlaces,
  stageBackA,
  stageBlocks,
  stageTopAt,
  toHall,
  toPlan,
  type Seat,
} from './hallPlan';

const seats = hallSeats();
const count = (f: (s: Seat) => boolean) => seats.filter(f).length;

describe('hall frame', () => {
  it('puts the stage toward the front of the Design (y = 0) and round-trips', () => {
    const p = toPlan({ a: 30, l: 0 });
    expect(p.xFt).toBeCloseTo(HALL.center.xFt);
    expect(p.yFt).toBeCloseTo(HALL.center.yFt - 30);
    const q = toPlan({ a: 5, l: 7 });
    expect(q.xFt).toBeCloseTo(HALL.center.xFt + 7);
    const h = toHall(q);
    expect(h.a).toBeCloseTo(5);
    expect(h.l).toBeCloseTo(7);
  });
});

describe('stage', () => {
  it('puts the lip at the set distance from the centre and the chord tips on the bowl wall', () => {
    expect(lipA(0)).toBeCloseTo(HALL.stage.lipFromCentreFt);
    const tip = toPlan({ a: lipA(STAGE.halfChord), l: STAGE.halfChord });
    expect(radiusOf(tip)).toBeCloseTo(BOWL_R, 3);
    expect(STAGE.halfChord * 2).toBeCloseTo(HALL.stage.chordFt);
  });
  it('is as deep as the drawing on the axis, with the rear bay span at the back', () => {
    expect(stageBackA(0) - lipA(0)).toBeCloseTo(HALL.stage.depthFt);
    expect(stageBackA(HALL.stage.rearBayFt / 2)).toBeCloseTo(STAGE.rearA);
    expect(stageBackA(STAGE.halfChord)).toBeCloseTo(STAGE.tipA);
  });
  it('builds three steps, the platform and six tiers at the drawing heights', () => {
    const blocks = stageBlocks();
    expect(blocks.map((b) => b.zFt)).toEqual([...HALL.stage.frontStepsFt, HALL.stage.platformFt, ...HALL.stage.tiersFt]);
    for (const b of blocks) {
      expect(b.outline.length).toBeGreaterThan(8);
      for (const p of b.outline) expect(radiusOf(p)).toBeLessThan(Math.hypot(STAGE.rearA, STAGE.rearHalf) + 0.01);
    }
  });
  it('places the console on the axis, its front 11.5 ft behind the lip', () => {
    const c = consoleCorners().map(toHall);
    expect(Math.min(...c.map((p) => p.a))).toBeCloseTo(HALL.stage.lipFromCentreFt + HALL.stage.console.frontFromLipFt);
    expect(c[0].l + c[1].l).toBeCloseTo(0);
  });
});

describe('seats', () => {
  it('holds 1,725 seats in all', () => {
    const s = HALL.seats;
    const total = s.main.centre + s.main.tiers + Object.values(s.first).reduce((a, b) => a + b, 0) + Object.values(s.second).reduce((a, b) => a + b, 0);
    expect(total).toBe(1725);
    expect(seats.length).toBe(total);
  });
  it('matches the charts on the main floor: centre blocks and tiers', () => {
    expect(count((x) => x.level === 'main' && 'ABC'.includes(x.section))).toBe(HALL.seats.main.centre);
    expect(count((x) => x.level === 'main' && 'DEF'.includes(x.section[0]))).toBe(HALL.seats.main.tiers);
    for (const [b, n] of Object.entries(CENTRE_BLOCK_SEATS)) expect(count((x) => x.section === b)).toBe(n);
    for (const b of ['D1', 'D2', 'D3', 'E1', 'E2', 'E3', 'F1', 'F2', 'F3']) expect(count((x) => x.section === b)).toBeGreaterThan(30);
  });
  it('matches the charts section by section on both balconies', () => {
    for (const [sec, n] of Object.entries(HALL.seats.first)) expect(count((x) => x.level === 'first' && x.section === sec), sec).toBe(n);
    for (const [sec, n] of Object.entries(HALL.seats.second)) expect(count((x) => x.level === 'second' && x.section === sec), sec).toBe(n);
  });
  it('puts no main-floor seat on the stage, and keeps balcony seats well above it', () => {
    expect(seats.filter((s) => s.level === 'main' && onStage(s))).toEqual([]);
    for (const s of seats) if (s.level !== 'main') expect(s.zFt - stageTopAt(s)).toBeGreaterThan(7);
  });
  it('puts no main-floor seat in a drawn aisle, and keeps each in its own area', () => {
    const main = seats.filter((s) => s.level === 'main');
    expect(main.filter((s) => mainAisleAt(s))).toEqual([]);
    for (const s of main) {
      if ('ABC'.includes(s.section)) expect(inCentreFloor(s)).toBe(true);
      else expect(inTiers(s)).toBe(true);
    }
  });
  it('keeps every seat inside its radius band', () => {
    for (const s of seats) {
      const r = radiusOf(s);
      if (s.level === 'main' && 'ABC'.includes(s.section)) expect(pastTierFront(toHall(s))).toBeLessThan(0);
      else if (s.level === 'main') {
        expect(r).toBeGreaterThan(TIER_REAR_FT);
        expect(r).toBeLessThan(BOWL_R);
      } else {
        const b = s.level === 'first' ? FIRST : SECOND;
        const d = balconyDepthAt(b, s, s.bay);
        expect(d).toBeGreaterThan(b.frontRadiusFt);
        expect(d).toBeLessThan(b.rearRadiusFt);
        expect(inBay(s, s.bay)).toBe(true);
        expect(pierClearance(s, s.bay)).toBeGreaterThan(3);
        expect(s.zFt).toBeGreaterThanOrEqual(b.deckFrontFt);
        expect(s.zFt).toBeLessThanOrEqual(b.deckRearFt);
      }
    }
  });
  it('never puts two seats on the same floor closer than the seat pitch', () => {
    const key = (s: Seat) => `${s.level}:${s.zFt.toFixed(2)}`;
    const groups = new Map<string, Seat[]>();
    for (const s of seats) groups.set(key(s), [...(groups.get(key(s)) ?? []), s]);
    let worst = Infinity;
    for (const g of groups.values())
      for (let i = 0; i < g.length; i++)
        for (let j = i + 1; j < g.length; j++) worst = Math.min(worst, Math.hypot(g[i].xFt - g[j].xFt, g[i].yFt - g[j].yFt));
    expect(worst).toBeGreaterThanOrEqual(SEAT_PITCH_FT - 1e-6);
  });
  it('faces every seat toward the stage half of the hall', () => {
    for (const s of seats) {
      const f = (s.facingDeg * Math.PI) / 180;
      const h0 = toHall(s);
      const h1 = toHall({ xFt: s.xFt + Math.cos(f), yFt: s.yFt + Math.sin(f) });
      // Each seat looks toward the stage or toward the centre: never away from both.
      const towardCentre = Math.hypot(h1.a, h1.l) < Math.hypot(h0.a, h0.l);
      expect(h1.a > h0.a || towardCentre).toBe(true);
    }
  });
  it('leaves the second balcony short end blocks with three rows', () => {
    const rowsOf = (sec: string) => new Set(seats.filter((s) => s.section === sec).map((s) => s.row)).size;
    expect(rowsOf('O')).toBe(3);
    expect(rowsOf('U')).toBe(3);
    expect(rowsOf('R')).toBe(SECOND.rows);
    expect(rowsOf('K')).toBe(FIRST.rows);
  });
});

describe('drum and ceiling', () => {
  it('springs each arch from the piers and meets the ceiling spring at its crown', () => {
    expect(archTopFt(0) + ARCH_BAND_FT).toBeCloseTo(HALL.ceiling.springFt);
    expect(archTopFt(ARCH.halfSpan)).toBeCloseTo(ARCH.springFt);
    expect(ARCH.springFt).toBeGreaterThan(FIRST.deckRearFt + 5);
    expect(ARCH.crownFt).toBeGreaterThan(SECOND.deckRearFt + 5);
  });
  it('runs the ceiling from the spring line at the drum up to the laylight and its crown', () => {
    expect(domeZAt(DRUM_R)).toBeCloseTo(HALL.ceiling.springFt);
    expect(domeZAt(HALL.ceiling.laylightRadiusFt + 3.5)).toBeGreaterThan(60);
    expect(laylightZAt(0)).toBeCloseTo(HALL.ceiling.crownFt);
  });
  it('hangs eight chandeliers below the ceiling', () => {
    const c = chandelierPoints();
    expect(c.length).toBe(8);
    for (const p of c) expect(p.zFt).toBeLessThan(domeZAt(radiusOf(p)));
  });
});

describe('screens and doors', () => {
  it('puts the main screen on the axis at its set distance, facing the audience', () => {
    const [main, ...sides] = screenPlaces();
    const h = toHall(main.center);
    expect(h.a).toBeCloseTo(HALL.screens.main.fromCentreFt);
    expect(h.l).toBeCloseTo(0);
    expect(main.center.zFt - main.heightFt / 2).toBeCloseTo(HALL.screens.main.bottomFt);
    expect(main.facingDeg).toBeCloseTo(90);
    expect(sides.length).toBe(2);
    for (const s of sides) {
      expect(s.center.zFt + s.heightFt / 2).toBeLessThanOrEqual(FIRST_SOFFIT_FT);
      expect(s.center.zFt - s.heightFt / 2).toBeGreaterThan(tierFloorFt(TIER_ROWS - 1));
    }
  });
  it('keeps doors off the stage and out from under the side screens', () => {
    const doors = doorPlaces();
    for (const d of doors) expect(onStage(d.center)).toBe(false);
    const [, ...sides] = screenPlaces();
    for (const d of doors.filter((x) => x.kind === 'wall'))
      for (const s of sides) {
        const apart = Math.hypot(d.center.xFt - s.center.xFt, d.center.yFt - s.center.yFt);
        expect(apart > (d.widthFt + s.widthFt) / 2 || d.sillFt + d.heightFt < s.center.zFt - s.heightFt / 2).toBe(true);
      }
  });
});
