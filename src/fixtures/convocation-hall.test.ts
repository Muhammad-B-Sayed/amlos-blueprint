import { describe, expect, it } from 'vitest';
import { CROP_MARGIN, DesignSchema } from '../contract';
import type { Design } from '../contract';
import { LEGIBLE, SHARP, runChecks } from '../checks';
import { proposeFixes } from '../fixes';
import { FIXTURES } from '.';
import { aimPoint, distanceFt, rectInsideFrame, targetRectPx } from '../optics';
import { CONVOCATION_HALL as HALL, bayOf } from '../ui/room3d/venue';
import { CAMERA_ABOVE_RAIL_FT, CONVOCATION_HALL_IDS as IDS, CONVOCATION_HALL_PLACES as P, convocationHall, hallPanoramas } from './convocation-hall';
import { shapeProblems } from './fixture-audit';

const d = convocationHall;
const target = (design: Design, id: string) => design.room.targets.find((t) => t.id === id)!;
const result = (design: Design, checkId: string, subjectId: string) => runChecks(design).find((r) => r.checkId === checkId && r.subjectId === subjectId)!;
const fromCentre = (p: { xFt: number; yFt: number }) => Math.hypot(p.xFt - HALL.center.xFt, p.yFt - HALL.center.yFt);
const angleOf = (p: { xFt: number; yFt: number }) => (Math.atan2(p.yFt - HALL.center.yFt, p.xFt - HALL.center.xFt) * 180) / Math.PI;

/** Highest zoom, in 0.1 steps, at which every target of a framing still fits the frame with the crop margin. */
function maxZoom(design: Design, cameraId: string, sceneId: string): number {
  const cam = design.cameras.find((c) => c.id === cameraId)!;
  const ts = cam.framings.find((f) => f.sceneId === sceneId)!.targetIds.map((id) => target(design, id));
  const aim = aimPoint(ts);
  let best = 0;
  for (let z = 1; z <= 20.001; z = Math.round((z + 0.1) * 10) / 10)
    if (ts.every((t) => {
      const r = targetRectPx(cam, aim, z, t, CROP_MARGIN);
      return r !== null && rectInsideFrame(r);
    }))
      best = z;
  return best;
}

/** The fix the demo uses: the first one offered for the one failed Check. */
function demoFix() {
  const failed = runChecks(d).filter((r) => r.status === 'fail');
  return { failed, fix: proposeFixes(d, failed[0])[0] };
}

describe('Convocation Hall Design', () => {
  it('parses against the schema, keeps its shape rules and is an example, not a template fixture', () => {
    expect(DesignSchema.parse(d)).toEqual(d);
    expect(d.template).toBe('classroom');
    expect(shapeProblems(d)).toEqual([]);
    expect(Object.values(FIXTURES)).not.toContain(d);
    expect(d.modes.map((m) => m.label)).toEqual(['Lecture', 'Slides', 'Questions']);
  });

  it('is the venue box', () => {
    expect({ widthFt: d.room.widthFt, depthFt: d.room.depthFt, ceilingFt: d.room.ceilingFt }).toEqual(HALL.box);
  });

  it('as shipped, exactly one Check fails: the lecturer close-up from Camera A is far too soft', () => {
    const got = runChecks(d).map((r) => `${r.status} ${r.checkId} ${r.subjectId}`);
    expect(got).toEqual([
      'pass references design-convocation-hall',
      'pass reach cam-a',
      'pass reach cam-b',
      'pass one-framing cam-a',
      'pass one-framing cam-b',
      'fail crop-sharpness src-lecturer',
      'pass crop-sharpness src-stage',
      'pass crop-sharpness src-main-screen',
      'pass crop-sharpness src-aisle-mic',
      'pass legibility src-main-screen',
      'pass keep-out src-lecturer',
      'pass keep-out src-stage',
      'pass keep-out src-main-screen',
      'pass keep-out src-aisle-mic',
    ]);
    const r = result(d, 'crop-sharpness', IDS.srcLecturer);
    // Well under the fail line, so a small change to a venue number keeps it failing.
    expect(r.numbers.pixels).toBeLessThan(SHARP.warn * 0.5);
    expect(r.message).toMatch(/^The lecturer from Camera A is \d+ pixels wide at 1\.5x zoom\. A tile needs 960\.$/);
  });

  it('the first fix, "Zoom Camera B on the lecturer", clears it and every Check then passes', () => {
    const { failed, fix } = demoFix();
    expect(failed).toHaveLength(1);
    expect(fix.label).toBe('Zoom Camera B on the lecturer');
    const after = fix.apply(d);
    expect(runChecks(after).filter((r) => r.status !== 'pass')).toEqual([]);
    expect(after.sources.find((s) => s.id === IDS.srcLecturer)!.cameraId).toBe(IDS.camB);
    expect(result(after, 'crop-sharpness', IDS.srcLecturer).numbers.pixels).toBeGreaterThan(SHARP.pass * 1.5);
  });

  it('keeps wide margins on everything that passes, before and after the fix', () => {
    for (const design of [d, demoFix().fix.apply(d)])
      for (const r of runChecks(design)) {
        if (r.checkId === 'crop-sharpness' && r.status === 'pass') expect(r.numbers.pixels, r.subjectId).toBeGreaterThan(SHARP.pass * 1.1);
        if (r.checkId === 'legibility') expect(r.numbers.pixels, r.subjectId).toBeGreaterThan(LEGIBLE.pass * 1.4);
      }
    // Every hand-set framing is at least 10 percent wider than the tightest that still fits.
    for (const c of d.cameras)
      for (const f of c.framings) if (f.targetIds.length) expect(f.zoom, `${c.id} ${f.sceneId}`).toBeLessThanOrEqual(maxZoom(d, c.id, f.sceneId) * 0.92);
    // The front rows stay out of the stage View even if they reach 10 percent higher and 2 ft nearer the stage.
    const grown = structuredClone(d);
    const ko = grown.room.keepOut[0];
    ko.heightFt *= 1.1;
    ko.yFt -= 2;
    ko.depthFt += 2;
    expect(runChecks(grown).filter((r) => r.checkId === 'keep-out' && r.status !== 'pass')).toEqual([]);
  });

  it('keeps every target, Keep-out area and camera inside the box, and the floor items inside the bowl', () => {
    const { widthFt: w, depthFt: dd, ceilingFt: h } = d.room;
    const inside = (x: number, y: number, z: number) => x >= 0 && x <= w && y >= 0 && y <= dd && z >= 0 && z <= h;
    for (const t of d.room.targets) expect(inside(t.xFt, t.yFt, t.zFt), t.id).toBe(true);
    for (const c of d.cameras) expect(inside(c.xFt, c.yFt, c.zFt), c.id).toBe(true);
    for (const k of d.room.keepOut) {
      for (const [x, y] of [
        [k.xFt, k.yFt],
        [k.xFt + k.widthFt, k.yFt],
        [k.xFt, k.yFt + k.depthFt],
        [k.xFt + k.widthFt, k.yFt + k.depthFt],
      ])
        expect(fromCentre({ xFt: x, yFt: y }), k.id).toBeLessThan(HALL.bowlRadiusFt);
    }
    expect(fromCentre(target(d, IDS.tgtMic))).toBeLessThan(HALL.bowlRadiusFt);
  });

  it('puts the lecturer on the stage platform, between the lip and the organ console', () => {
    const t = target(d, IDS.tgtLecturer);
    const back = HALL.center.yFt - t.yFt; // the stage is toward y = 0, on the axis
    expect(back).toBeGreaterThan(HALL.stage.lipFromCentreFt);
    expect(back).toBeLessThan(HALL.stage.lipFromCentreFt + HALL.stage.console.frontFromLipFt);
    expect(t.zFt).toBeGreaterThan(HALL.stage.platformFt + 4);
    const screen = target(d, IDS.tgtScreen);
    expect(HALL.center.yFt - screen.yFt).toBeCloseTo(HALL.screens.main.fromCentreFt, 6);
    expect(screen.zFt).toBeCloseTo(HALL.screens.main.bottomFt + HALL.screens.main.heightFt / 2, 6);
    expect(screen.widthIn).toBe(HALL.screens.main.widthFt * 12);
  });

  it('sits both cameras on the first balcony front rail: A on the axis about 75 ft from the lectern, B in a side bay', () => {
    const first = HALL.balconies.find((b) => b.id === 'first')!;
    for (const c of d.cameras) {
      expect(fromCentre(c), c.id).toBeCloseTo(first.frontRadiusFt, 1);
      expect(c.zFt, c.id).toBeCloseTo(first.deckFrontFt + first.railFt + CAMERA_ABOVE_RAIL_FT, 6);
    }
    const a = d.cameras.find((c) => c.id === IDS.camA)!;
    const b = d.cameras.find((c) => c.id === IDS.camB)!;
    expect(bayOf(angleOf(a))).toBe(HALL.bays / 2); // the rear bay, opposite the organ
    expect(a.xFt).toBeCloseTo(HALL.center.xFt, 6);
    const dist = distanceFt(a, target(d, IDS.tgtLecturer));
    expect(dist).toBeGreaterThan(70);
    expect(dist).toBeLessThan(80);
    expect([0, HALL.bays / 2]).not.toContain(bayOf(angleOf(b)));
    expect(P.camA).toEqual({ xFt: a.xFt, yFt: a.yFt, zFt: a.zFt });
  });
});

describe('Convocation Hall illustrations', () => {
  it('identifies generated imagery separately from the room design', () => {
    expect(hallPanoramas.generated).toBe(true);
    expect(hallPanoramas.credit).toContain('AI reconstruction');
    expect(JSON.stringify(d)).not.toContain('/panos/');
    expect(hallPanoramas.spots.map(s => s.id)).toEqual(['aisle', 'stage']);
  });

  it('faces the stage from the aisle and faces the audience from the platform', () => {
    const [aisle, stage] = hallPanoramas.spots;
    expect(aisle.headingDeg).toBe(HALL.stageDeg);
    expect(stage.headingDeg).toBe((HALL.stageDeg + 180) % 360);
    expect(stage.eye.zFt - aisle.eye.zFt).toBeCloseTo(HALL.stage.platformFt);
    expect(stage.eye.yFt).toBeLessThan(aisle.eye.yFt);
  });
});
