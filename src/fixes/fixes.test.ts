import { describe, expect, it } from 'vitest';
import type { CheckResult, Design } from '../contract';
import { checkKey } from '../contract';
import { ultrasoundLab, IDS } from '../fixtures/ultrasound-lab';
import { runChecks } from '../checks';
import { widenedRoom } from '../checks/test-designs';
import { FIXTURES } from '../fixtures';
import { proposeFixes } from './index';

const fails = (d: Design) => runChecks(d).filter((r) => r.status === 'fail');
const failed = (d: Design, key: string) => runChecks(d).find((r) => checkKey(r) === key)!;
const fixFor = (d: Design, check: CheckResult, id: string) => proposeFixes(d, check).find((f) => f.id === id)!;

describe('fixes for the failing probe hand', () => {
  const check = failed(ultrasoundLab, 'crop-sharpness:src-probe-hand');
  const fixes = proposeFixes(ultrasoundLab, check);

  it('offers exactly the two fixes, with labels and costs', () => {
    expect(fixes.map((f) => f.id)).toEqual(['fix-zoom-b-hand', 'fix-overhead-camera']);
    expect(fixes.map((f) => f.label)).toEqual(['Zoom Camera B on the hand', 'Add an overhead camera']);
    expect(fixes.every((f) => f.cost.length > 0)).toBe(true);
  });

  it('Zoom Camera B on the hand clears every fail and zooms B to about 12x in Scanning', () => {
    const before = structuredClone(ultrasoundLab);
    const d = fixes[0].apply(ultrasoundLab);
    expect(ultrasoundLab).toEqual(before); // the old Design is untouched
    expect(fails(d)).toEqual([]);
    const b = d.cameras.find((c) => c.id === IDS.camB)!;
    const f = b.framings.find((x) => x.sceneId === IDS.sceneScanning)!;
    expect(f.targetIds).toEqual([IDS.tgtHand]);
    expect(f.zoom).toBeCloseTo(12, 0);
    expect(d.sources.find((s) => s.id === IDS.srcHand)!.cameraId).toBe(IDS.camB);
    expect(failed(d, 'crop-sharpness:src-probe-hand').status).toBe('pass');
    // Camera A stops framing the hand but keeps its zoom, so the board warning stays.
    expect(d.cameras[0].framings.find((x) => x.sceneId === IDS.sceneScanning)!.targetIds).not.toContain(IDS.tgtHand);
    expect(failed(d, 'legibility:src-whiteboard').status).toBe('warn');
  });

  it('Add an overhead camera adds a third camera above the bed and clears the fail', () => {
    const d = fixes[1].apply(ultrasoundLab);
    expect(d.cameras).toHaveLength(3);
    const c = d.cameras[2];
    expect(c).toMatchObject({ id: 'cam-c', label: 'Camera C', xFt: 13, yFt: 8 });
    expect(c.zFt).toBeGreaterThan(9);
    expect(c.framings.map((f) => f.sceneId)).toEqual(ultrasoundLab.scenes.map((s) => s.id));
    expect(fails(d)).toEqual([]);
    expect(failed(d, 'reach:cam-c').status).toBe('pass');
  });
});

describe('fixes for a Room View that shows the corridor door', () => {
  const d = widenedRoom();
  const check = failed(d, 'keep-out:src-room');

  it('offers trimming the View or dropping it from the Mode', () => {
    expect(proposeFixes(d, check).map((f) => f.id)).toEqual(['fix-trim-src-room', 'fix-drop-src-room']);
  });

  it('trimming the View clears the keep-out fail and keeps the View offered', () => {
    const after = fixFor(d, check, 'fix-trim-src-room').apply(d);
    expect(failed(after, 'keep-out:src-room').status).toBe('pass');
    const room = after.room.targets.find((t) => t.id === IDS.tgtRoom)!;
    expect(room.widthIn).toBeLessThan(276);
    expect(after.modes.find((m) => m.id === IDS.modeScanning)!.offeredSourceIds).toContain(IDS.srcRoom);
  });

  it('dropping the View takes it out of the offered Views and the Scene', () => {
    const after = fixFor(d, check, 'fix-drop-src-room').apply(d);
    expect(runChecks(after).some((r) => checkKey(r) === 'keep-out:src-room')).toBe(false);
    expect(after.modes.find((m) => m.id === IDS.modeScanning)!.offeredSourceIds).not.toContain(IDS.srcRoom);
    const scanning = after.scenes.find((s) => s.id === IDS.sceneScanning)!;
    expect(scanning.tiles.map((t) => t.sourceId)).not.toContain(IDS.srcRoom);
    expect(scanning.tiles).toHaveLength(4); // the free tile now shows Slides
    expect(runChecks(after).filter((r) => r.checkId === 'keep-out' && r.status === 'fail')).toEqual([]);
  });
});

describe('every failed Check gets two fixes', () => {
  it('for a broken reference', () => {
    const d = structuredClone(ultrasoundLab);
    d.scenes[0].tiles[0].sourceId = 'src-nowhere';
    const fixes = proposeFixes(d, failed(d, `references:${d.id}`));
    expect(fixes).toHaveLength(2);
    expect(failed(fixes[0].apply(d), `references:${d.id}`).status).toBe('pass');
  });

  it('for a framing that spills', () => {
    const d = structuredClone(ultrasoundLab);
    d.cameras[1].framings[0].zoom = 8;
    const fixes = proposeFixes(d, failed(d, 'one-framing:cam-b'));
    expect(fixes).toHaveLength(2);
    expect(failed(fixes[0].apply(d), 'one-framing:cam-b').status).toBe('pass');
  });

  it('for a camera mounted almost straight above what it films, offers only fixes that clear it', () => {
    // A live run produced this: a wall camera 1.5 ft from the bench would have to tilt 69 degrees down.
    const d = structuredClone(ultrasoundLab);
    const b = d.cameras.find((c) => c.id === IDS.camB)!;
    const framed = new Set(b.framings.flatMap((f) => f.targetIds));
    for (const t of d.room.targets) if (framed.has(t.id)) Object.assign(t, { xFt: 1.5, yFt: 8, zFt: 3 });
    Object.assign(b, { xFt: 0, yFt: 8, zFt: 7 });
    const check = failed(d, 'reach:cam-b');
    expect(check.status).toBe('fail');
    const fixes = proposeFixes(d, check);
    expect(fixes.length).toBeGreaterThan(0);
    expect(fixes.map((f) => f.label)).not.toContain("Refit Camera B's framings");
    for (const f of fixes) expect(failed(f.apply(d), 'reach:cam-b').status).not.toBe('fail');
  });

  it('for unreadable writing', () => {
    const d = structuredClone(ultrasoundLab);
    d.room.targets.find((t) => t.id === IDS.tgtBoard)!.textHeightIn = 0.75;
    const check = failed(d, 'legibility:src-whiteboard');
    expect(check.status).toBe('fail');
    const fixes = proposeFixes(d, check);
    expect(fixes).toHaveLength(2);
    expect(fixes.some((f) => failed(f.apply(d), 'legibility:src-whiteboard').status === 'pass')).toBe(true);
  });
});

describe('fix ids', () => {
  /** Every fix id offered for every failed Check of a Design. */
  const allIds = (d: Design) => fails(d).flatMap((c) => proposeFixes(d, c).map((f) => f.id));

  it('are unique when two failed Checks get the same kind of fix', () => {
    // A second hand from Camera A at 1x fails crop-sharpness like the probe hand does.
    const d = structuredClone(ultrasoundLab);
    d.room.targets.push({ id: 'tgt-hand-2', label: 'Second hand', kind: 'hand', xFt: 12, yFt: 8.5, zFt: 3, widthIn: 10, heightIn: 8 });
    d.sources.push({ id: 'src-hand-2', label: 'Second hand', block: 'camera', kind: 'crop', cameraId: IDS.camA, targetId: 'tgt-hand-2', art: 'probe-hand' });
    d.modes.find((m) => m.id === IDS.modeScanning)!.offeredSourceIds.push('src-hand-2');
    d.cameras.find((c) => c.id === IDS.camA)!.framings.find((f) => f.sceneId === IDS.sceneScanning)!.targetIds.push('tgt-hand-2');
    // And Camera B fails twice: past 20x it cannot reach, and the trainer spills out of its framing.
    d.cameras.find((c) => c.id === IDS.camB)!.framings[0].zoom = 25;
    const failedKeys = fails(d).map(checkKey);
    expect(failedKeys).toEqual(expect.arrayContaining(['crop-sharpness:src-probe-hand', 'crop-sharpness:src-hand-2', 'reach:cam-b']));
    const ids = allIds(d);
    expect(new Set(ids).size).toBe(ids.length);
    // The probe hand keeps the ids the store, tests and saved replies use.
    expect(ids).toEqual(expect.arrayContaining(['fix-zoom-b-hand', 'fix-overhead-camera']));
    expect(ids.filter((id) => id.startsWith('fix-overhead-camera'))).toHaveLength(2);
  });

  it('are unique on a copy of every ready Design with every camera zoomed out to 1x', () => {
    for (const ready of Object.values(FIXTURES)) {
      const d = structuredClone(ready);
      for (const c of d.cameras) for (const f of c.framings) f.zoom = 1;
      const ids = allIds(d);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
});
