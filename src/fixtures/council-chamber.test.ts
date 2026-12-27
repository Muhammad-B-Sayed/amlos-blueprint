import { describe, expect, it } from 'vitest';
import { CROP_MARGIN, DesignSchema } from '../contract';
import type { Design } from '../contract';
import { LEGIBLE, SHARP, runChecks } from '../checks';
import { proposeFixes } from '../fixes';
import { FIXTURES } from '.';
import { aimPoint, rectInsideFrame, targetRectPx } from '../optics';
import { COUNCIL_CHAMBER as ROOM } from '../ui/room3d/venue';
import { COUNCIL_CHAMBER_CREDIT, COUNCIL_CHAMBER_IDS as IDS, COUNCIL_CHAMBER_PLACES as P, councilChamber, councilChamberPanos } from './council-chamber';
import { shapeProblems } from './fixture-audit';

const d = councilChamber;
const target = (design: Design, id: string) => design.room.targets.find((t) => t.id === id)!;
const camera = (design: Design, id: string) => design.cameras.find((c) => c.id === id)!;
const result = (design: Design, checkId: string, subjectId: string) => runChecks(design).find((r) => r.checkId === checkId && r.subjectId === subjectId)!;
const notPassing = (design: Design) => runChecks(design).filter((r) => r.status !== 'pass');

/** Highest zoom, in 0.1 steps, at which every target of a framing still fits the frame with the crop margin. */
function maxZoom(design: Design, cameraId: string, sceneId: string): number {
  const cam = camera(design, cameraId);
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

describe('Council chamber Design', () => {
  it('parses against the schema, keeps its shape rules and is an example, not a template fixture', () => {
    expect(DesignSchema.parse(d)).toEqual(d);
    expect(shapeProblems(d)).toEqual([]);
    expect(Object.values(FIXTURES)).not.toContain(d);
    expect(d.modes.map((m) => m.label)).toEqual(['Debate', 'Presentation', 'Roll call']);
  });

  it('is the venue box', () => {
    expect({ widthFt: d.room.widthFt, depthFt: d.room.depthFt, ceilingFt: d.room.ceilingFt }).toEqual(ROOM.box);
  });

  it('as shipped, exactly one Check fails: small print on the flat screen is unreadable from Camera A', () => {
    expect(notPassing(d).map((r) => `${r.status} ${r.checkId} ${r.subjectId}`)).toEqual(['fail legibility src-screen']);
    const r = result(d, 'legibility', IDS.srcScreen);
    // Well under the fail line, so a small change to a venue number keeps it failing.
    expect(r.numbers.pixels).toBeLessThan(LEGIBLE.warn * 0.9);
    expect(r.message).toMatch(/^Writing on the flat screen from Camera A is \d+ pixels tall in Presentation\./);
    // The screen itself is sharp enough: only the writing fails.
    expect(result(d, 'crop-sharpness', IDS.srcScreen).status).toBe('pass');
  });

  it('the first fix, "Zoom Camera B on the flat screen", clears it and every Check then passes', () => {
    const { failed, fix } = demoFix();
    expect(failed).toHaveLength(1);
    expect(fix.label).toBe('Zoom Camera B on the flat screen');
    const after = fix.apply(d);
    expect(notPassing(after)).toEqual([]);
    expect(after.sources.find((s) => s.id === IDS.srcScreen)!.cameraId).toBe(IDS.camB);
    expect(result(after, 'legibility', IDS.srcScreen).numbers.pixels).toBeGreaterThanOrEqual(LEGIBLE.pass * 1.3);
  });

  it('keeps wide margins on everything that passes, before and after the fix', () => {
    for (const design of [d, demoFix().fix.apply(d)])
      for (const r of runChecks(design))
        if (r.checkId === 'crop-sharpness') expect(r.numbers.pixels, r.subjectId).toBeGreaterThan(SHARP.pass * 1.2);
    // Every hand-set framing is at least 10 percent wider than the tightest that still fits.
    for (const c of d.cameras)
      for (const f of c.framings) if (f.targetIds.length) expect(f.zoom, `${c.id} ${f.sceneId}`).toBeLessThanOrEqual(maxZoom(d, c.id, f.sceneId) * 0.9);
    // The visitors stay out of every View even if they sit 10 percent taller and the front row moves 2 ft toward the table.
    const grown = structuredClone(d);
    const ko = grown.room.keepOut[0];
    ko.heightFt *= 1.1;
    ko.widthFt += 2;
    expect(runChecks(grown).filter((r) => r.checkId === 'keep-out' && r.status !== 'pass')).toEqual([]);
  });

  it('dragging either camera up to 3 ft along its wall never makes more than one more Check fail', () => {
    const base = runChecks(d).filter((r) => r.status === 'fail').length;
    for (const [id, axis] of [
      [IDS.camA, 'yFt'],
      [IDS.camB, 'xFt'],
    ] as const)
      for (let step = -3; step <= 3; step += 0.5) {
        const moved = structuredClone(d);
        camera(moved, id)[axis] += step;
        const fails = runChecks(moved).filter((r) => r.status === 'fail').length;
        expect(fails, `${id} moved ${step} ft`).toBeLessThanOrEqual(base + 1);
      }
  });

  it('keeps every target, Keep-out area and camera inside the room', () => {
    const { widthFt: w, depthFt: dd, ceilingFt: h } = d.room;
    const inside = (x: number, y: number, z: number) => x >= 0 && x <= w && y >= 0 && y <= dd && z >= 0 && z <= h;
    for (const t of d.room.targets) expect(inside(t.xFt, t.yFt, t.zFt), t.id).toBe(true);
    for (const c of d.cameras) expect(inside(c.xFt, c.yFt, c.zFt), c.id).toBe(true);
    for (const k of d.room.keepOut) {
      expect(inside(k.xFt, k.yFt, 0) && inside(k.xFt + k.widthFt, k.yFt + k.depthFt, k.heightFt), k.id).toBe(true);
      // It covers every visitor row, and stops short of the chairs at the west end of the table.
      for (const r of ROOM.visitorRows) {
        expect(r.fromXFt).toBeGreaterThan(k.xFt);
        expect(r.fromXFt).toBeLessThan(k.xFt + k.widthFt);
        expect(Math.min(r.fromYFt, r.toYFt)).toBeGreaterThan(k.yFt);
        expect(Math.max(r.fromYFt, r.toYFt)).toBeLessThan(k.yFt + k.depthFt);
      }
      const westEnd = Math.min(...ROOM.table.outline.map((p) => p.xFt));
      expect(k.xFt + k.widthFt).toBeLessThan(westEnd - ROOM.table.topDepthFt / 2 - 2.5);
    }
  });

  it('mounts the cameras on walls, above the panelling, clear of the windows, paintings and ceiling', () => {
    const a = camera(d, IDS.camA);
    const b = camera(d, IDS.camB);
    for (const [place, cam] of [
      [P.camA, a],
      [P.camB, b],
    ] as const)
      for (const k of ['xFt', 'yFt', 'zFt'] as const) expect(cam[k], `${cam.id} ${k}`).toBeCloseTo(place[k], 2);
    expect(a.xFt).toBeLessThan(0.5); // on the west wall
    expect(b.yFt).toBeGreaterThan(d.room.depthFt - 0.5); // on the window wall
    for (const c of [a, b]) {
      expect(c.zFt, c.id).toBeGreaterThan(ROOM.wainscotFt);
      expect(c.zFt, c.id).toBeLessThan(ROOM.box.ceilingFt - ROOM.coveFt - 5);
    }
    // Camera B is on a pier: not in front of any window.
    for (const w of ROOM.windows.openings) expect(Math.abs(b.xFt - w.centerXFt), `window at ${w.centerXFt}`).toBeGreaterThan(w.widthFt / 2 + 0.5);
    // Camera A is clear of the painting over the west fireplace.
    const fp = ROOM.fireplaces.find((f) => f.wall === 'left')!;
    expect(a.yFt).toBeLessThan(fp.centerYFt - fp.paintingWidthFt / 2 - 1);
  });

  it('puts the chair at the head of the table and the speaker half way down the north side', () => {
    const xs = ROOM.table.outline.map((p) => p.xFt);
    const ys = ROOM.table.outline.map((p) => p.yFt);
    const chair = target(d, IDS.tgtChair);
    expect(chair.xFt).toBeGreaterThan(Math.max(...xs));
    expect(chair.yFt).toBeCloseTo((Math.min(...ys) + Math.max(...ys)) / 2, 6);
    const speaker = target(d, IDS.tgtSpeaker);
    expect(speaker.yFt).toBeLessThan(Math.min(...ys));
    expect(speaker.xFt).toBeCloseTo((Math.min(...xs) + Math.max(...xs)) / 2, 6);
    const screen = target(d, IDS.tgtScreen);
    expect(ROOM.screens.some((s) => s.xFt === screen.xFt && s.yFt === screen.yFt)).toBe(true);
  });
});

describe('Council chamber 360 photos', () => {
  const spots = councilChamberPanos.spots;
  it('credits the photographer and points at photos in the repo', () => {
    expect(councilChamberPanos.credit).toBe('360 photos: Joachim Köhler, CC BY-SA 4.0, via Wikimedia Commons');
    expect(councilChamberPanos.credit).toBe(COUNCIL_CHAMBER_CREDIT);
    for (const s of spots) expect(s.url).toMatch(/^\/room3d\/panos\/leipzig\/[a-z-]+\.jpg$/);
    expect(new Set(spots.map((s) => s.id)).size).toBe(spots.length);
    expect(new Set(spots.map((s) => s.url)).size).toBe(spots.length);
  });

  it('stands every spot inside the room at tripod height, at least 3 ft from the next one', () => {
    for (const s of spots) {
      expect(s.eye.xFt, s.id).toBeGreaterThan(0);
      expect(s.eye.xFt, s.id).toBeLessThan(ROOM.box.widthFt);
      expect(s.eye.yFt, s.id).toBeGreaterThan(0);
      expect(s.eye.yFt, s.id).toBeLessThan(ROOM.box.depthFt);
      expect(s.eye.zFt, s.id).toBeGreaterThan(4);
      expect(s.eye.zFt, s.id).toBeLessThan(5.5);
      expect(s.headingDeg).toBeGreaterThanOrEqual(0);
      expect(s.headingDeg).toBeLessThan(360);
    }
    for (const a of spots)
      for (const b of spots) if (a !== b) expect(Math.hypot(a.eye.xFt - b.eye.xFt, a.eye.yFt - b.eye.yFt), `${a.id} ${b.id}`).toBeGreaterThan(3);
  });
});
