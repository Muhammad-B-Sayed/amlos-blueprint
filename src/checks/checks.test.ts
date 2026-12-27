import { describe, expect, it } from 'vitest';
import type { CheckResult } from '../contract';
import { checkKey } from '../contract';
import { ultrasoundLab, IDS } from '../fixtures/ultrasound-lab';
import { FIXTURES } from '../fixtures';
import { runChecks } from './index';
import { widenedRoom } from './test-designs';

const find = (rs: CheckResult[], checkId: CheckResult['checkId'], subjectId: string) =>
  rs.find((r) => r.checkId === checkId && r.subjectId === subjectId)!;

describe('runChecks on the ultrasound fixture', () => {
  const rs = runChecks(ultrasoundLab);

  it('gives exactly one fail and one warning, and the rest pass', () => {
    expect(rs.filter((r) => r.status === 'fail').map(checkKey)).toEqual(['crop-sharpness:src-probe-hand']);
    expect(rs.filter((r) => r.status === 'warn').map(checkKey)).toEqual(['legibility:src-whiteboard']);
    expect(rs.every((r) => r.status !== 'pass' || r.message.length > 0)).toBe(true);
  });

  it('runs all six Checks, one result per subject', () => {
    expect(new Set(rs.map((r) => r.checkId))).toEqual(new Set(['references', 'reach', 'one-framing', 'crop-sharpness', 'legibility', 'keep-out']));
    expect(new Set(rs.map(checkKey)).size).toBe(rs.length);
  });

  it('fails the probe hand from Camera A at 185 pixels against 960', () => {
    const r = find(rs, 'crop-sharpness', IDS.srcHand);
    expect(r.status).toBe('fail');
    expect(r.numbers).toMatchObject({ pixels: 185, needed: 960, distanceFt: 13.4, frameWidthFt: 17.3 });
    expect(r.message).toBe('The probe hand from Camera A is 185 pixels wide. A tile needs 960.');
  });

  it('warns on the whiteboard writing at 18 pixels against 20', () => {
    const r = find(rs, 'legibility', IDS.srcBoard);
    expect(r.status).toBe('warn');
    expect(r.numbers).toMatchObject({ pixels: 18, needed: 20, textHeightIn: 1.5 });
    expect(r.message).toMatch(/18 pixels tall/);
  });

  it('passes keep-out on the Room View because its target stops short of the door', () => {
    const r = find(rs, 'keep-out', IDS.srcRoom);
    expect(r.status).toBe('pass');
    expect(r.message).toMatch(/corridor door is in Camera A's picture but trimmed out of the room View/);
  });

  it('gives the same answer every time', () => {
    expect(runChecks(ultrasoundLab)).toEqual(rs);
  });

  it('runs fast enough to rerun on every change', () => {
    const t = performance.now();
    for (let i = 0; i < 50; i++) runChecks(ultrasoundLab);
    expect((performance.now() - t) / 50).toBeLessThan(10);
  });
});

describe('runChecks catches broken Designs', () => {
  it('fails references for a tile with a missing Source', () => {
    const d = structuredClone(ultrasoundLab);
    d.scenes[0].tiles[0].sourceId = 'src-nowhere';
    const r = find(runChecks(d), 'references', d.id);
    expect(r.status).toBe('fail');
    expect(r.message).toMatch(/src-nowhere/);
  });

  it('fails references for a Scene with five tiles', () => {
    const d = structuredClone(ultrasoundLab);
    d.scenes[1].tiles.push({ sourceId: IDS.srcSlides, pinned: false });
    expect(find(runChecks(d), 'references', d.id).status).toBe('fail');
  });

  it('fails keep-out when the Room View is widened across the corridor door', () => {
    const r = find(runChecks(widenedRoom()), 'keep-out', IDS.srcRoom);
    expect(r.status).toBe('fail');
    expect(r.message).toMatch(/corridor door shows in the room View/);
  });

  it('fails reach for zoom past 20x', () => {
    const d = structuredClone(ultrasoundLab);
    d.cameras[1].framings[0].zoom = 25;
    expect(find(runChecks(d), 'reach', IDS.camB).status).toBe('fail');
  });

  it('fails one-framing for two framings in one Scene', () => {
    const d = structuredClone(ultrasoundLab);
    d.cameras[0].framings.push({ sceneId: IDS.sceneScanning, targetIds: [IDS.tgtHand], zoom: 10 });
    expect(find(runChecks(d), 'one-framing', IDS.camA).status).toBe('fail');
  });

  it('fails one-framing when a View spills past the framing', () => {
    const d = structuredClone(ultrasoundLab);
    d.cameras[1].framings[0].zoom = 8;
    expect(find(runChecks(d), 'one-framing', IDS.camB).status).toBe('fail');
  });

  it('never throws, even on a zoom of 0', () => {
    const d = structuredClone(ultrasoundLab);
    d.cameras[0].framings[1].zoom = 0;
    expect(() => runChecks(d)).not.toThrow();
  });

  it('runs on every ready Design without throwing', () => {
    for (const d of Object.values(FIXTURES)) expect(runChecks(d).length).toBeGreaterThan(0);
  });
});

describe('Check totals on the three ready Designs', () => {
  const totals = (key: keyof typeof FIXTURES) => {
    const rs = runChecks(FIXTURES[key]);
    return { fail: rs.filter((r) => r.status === 'fail').length, warn: rs.filter((r) => r.status === 'warn').length };
  };

  it('ultrasound has one fail and one warning before the fix; classroom and design review have no fails', () => {
    expect(totals('hands-on-training')).toEqual({ fail: 1, warn: 1 });
    expect(totals('classroom').fail).toBe(0);
    expect(totals('design-review').fail).toBe(0);
  });

  it('tests each View crop for Keep-out, not the camera full picture', () => {
    // Every ready Design has a Keep-out area, and no View crop shows it.
    for (const d of Object.values(FIXTURES)) {
      const keepOut = runChecks(d).filter((r) => r.checkId === 'keep-out');
      expect(keepOut.length).toBeGreaterThan(0);
      expect(keepOut.every((r) => r.status === 'pass')).toBe(true);
    }
    const room = find(runChecks(ultrasoundLab), 'keep-out', IDS.srcRoom);
    expect(room.numbers.inFrame).toBe(1); // the door is in Camera A's picture
    expect(room.status).toBe('pass'); // but not in the room View's crop
  });
});
