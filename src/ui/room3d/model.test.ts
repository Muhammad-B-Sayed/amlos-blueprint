import { describe, expect, it } from 'vitest';
import { checkKey, type Design } from '../../contract';
import { FIXTURES } from '../../fixtures';
import { IDS } from '../../fixtures/ultrasound-lab';
import { cropViews, runChecks } from '../../checks';
import { proposeFixes } from '../../fixes';
import { cameraBasis, projectPx } from '../../optics';
import { checksForScene } from '../plan/layout';
import { fromThree, toThree, dirToThree, dirFromThree } from './coords';
import { nearestWall, objectShape, roomModel, sceneChecks, targetSolid } from './model';

const lab = FIXTURES['hands-on-training'];
const all = Object.values(FIXTURES);
const each = (fn: (d: Design, sceneId: string) => void) => {
  for (const d of all) for (const s of d.scenes) fn(d, s.id);
};

describe('coords', () => {
  it('swaps y and z and back, never negating', () => {
    expect(toThree({ xFt: 1, yFt: 2, zFt: 3 })).toEqual([1, 3, 2]);
    expect(fromThree([1, 3, 2])).toEqual({ xFt: 1, yFt: 2, zFt: 3 });
    expect(fromThree({ x: 1, y: 3, z: 2 })).toEqual({ xFt: 1, yFt: 2, zFt: 3 });
    expect(dirFromThree(dirToThree([0.1, -0.2, 0.3]))).toEqual([0.1, -0.2, 0.3]);
  });
});

describe('roomModel: shell and solids', () => {
  it('has four walls with inward normals and the room size', () => {
    const m = roomModel(lab, IDS.sceneScanning, runChecks(lab));
    expect(m.shell).toMatchObject({ widthFt: 26, depthFt: 20, ceilingFt: 10 });
    for (const w of m.shell.walls) {
      const mid = { xFt: (w.a.xFt + w.b.xFt) / 2 + w.normal[0], yFt: (w.a.yFt + w.b.yFt) / 2 + w.normal[1] };
      expect(mid.xFt).toBeGreaterThan(0);
      expect(mid.xFt).toBeLessThan(26);
      expect(mid.yFt).toBeGreaterThan(0);
      expect(mid.yFt).toBeLessThan(20);
    }
  });

  it('gives every target but a Room View a solid, plus one per Keep-out area, all inside the room', () => {
    each((d, sceneId) => {
      const m = roomModel(d, sceneId, runChecks(d));
      const want = d.room.targets.filter((t) => t.kind !== 'room').length + d.room.keepOut.length;
      expect(m.solids).toHaveLength(want);
      for (const s of m.solids) {
        expect(s.parts.length).toBeGreaterThan(0);
        expect(s.bounds.xFt).toBeGreaterThanOrEqual(-1e-9);
        expect(s.bounds.yFt).toBeGreaterThanOrEqual(-1e-9);
        expect(s.bounds.zFt).toBeGreaterThanOrEqual(-1e-9);
        expect(s.bounds.xFt + s.bounds.widthFt).toBeLessThanOrEqual(d.room.widthFt + 1e-9);
        expect(s.bounds.yFt + s.bounds.depthFt).toBeLessThanOrEqual(d.room.depthFt + 1e-9);
        expect(s.bounds.zFt + s.bounds.heightFt).toBeLessThanOrEqual(d.room.ceilingFt + 1e-9);
      }
    });
  });

  it('shapes each kind: board slab on its wall, bed as a table, console as a cart, a person mannequin, a hand block', () => {
    const by = (id: string) => targetSolid(lab.room.targets.find((t) => t.id === id)!, lab.room)!;
    const board = by(IDS.tgtBoard);
    expect(board).toMatchObject({ kind: 'board', wall: 'front' });
    expect(board.bounds.yFt).toBe(0);
    expect(board.bounds.widthFt).toBeCloseTo(8);
    expect(board.bounds.heightFt).toBeCloseTo(4);
    expect(board.bounds.depthFt).toBeCloseTo(1 / 12);

    const bed = by(IDS.tgtBed);
    expect(bed.kind).toBe('table');
    expect(bed.bounds.widthFt).toBeCloseTo(3); // 36 in across
    expect(bed.bounds.depthFt).toBeCloseTo(6.5); // 78 in deep: heightIn is plan depth for a bed
    expect(bed.bounds.zFt + bed.bounds.heightFt).toBeCloseTo(3);
    expect(bed.parts.filter((p) => p.role === 'leg')).toHaveLength(4);

    expect(by(IDS.tgtConsole).kind).toBe('cart');
    const person = by(IDS.tgtTrainer);
    expect(person.kind).toBe('person');
    expect(person.bounds.zFt).toBe(0);
    expect(person.bounds.zFt + person.bounds.heightFt).toBeCloseTo(6); // head top half a foot above the 5.5 ft target
    expect(person.parts.some((p) => p.shape === 'sphere' && p.role === 'head')).toBe(true);

    const hand = by(IDS.tgtHand);
    expect(hand.kind).toBe('hand');
    expect(hand.bounds.zFt).toBeCloseTo(3); // rests on the bed top
    expect(targetSolid(lab.room.targets.find((t) => t.id === IDS.tgtRoom)!, lab.room)).toBeNull();
  });

  it('names object shapes from label and size', () => {
    const t = { id: 'x', kind: 'object' as const, xFt: 5, yFt: 5, zFt: 3, widthIn: 40, heightIn: 20 };
    expect(objectShape({ ...t, label: 'Demo bench' })).toBe('table');
    expect(objectShape({ ...t, label: 'Ultrasound console', zFt: 4 })).toBe('cart');
    expect(objectShape({ ...t, label: 'Pump mock-up', zFt: 3.8, heightIn: 24 })).toBe('box');
    expect(objectShape({ ...t, label: 'Mystery thing', zFt: 3, heightIn: 78 })).toBe('table'); // heightIn reaches the floor: plan depth
  });

  it('puts a floating box on a stand unless it sits on a bigger object', () => {
    const review = FIXTURES['design-review'];
    const m = roomModel(review, review.scenes[0].id, runChecks(review));
    const pump = m.solids.find((s) => s.label === 'Pump mock-up')!;
    expect(pump.parts.map((p) => p.role)).toEqual(['body', 'stand']);
    expect(pump.bounds.zFt).toBe(0);
    expect(m.solids.find((s) => s.label === 'Seal')!.parts.map((p) => p.role)).toEqual(['body']);
  });

  it('nearestWall picks the closest wall', () => {
    const r = { widthFt: 20, depthFt: 10 };
    expect(nearestWall({ xFt: 10, yFt: 0.5 }, r)).toBe('front');
    expect(nearestWall({ xFt: 10, yFt: 9.6 }, r)).toBe('rear');
    expect(nearestWall({ xFt: 0.2, yFt: 5 }, r)).toBe('left');
    expect(nearestWall({ xFt: 19.9, yFt: 5 }, r)).toBe('right');
  });
});

describe('roomModel: cameras, frustums and crop windows', () => {
  it('every frustum corner projects onto the frame corners, at the near and the far depth', () => {
    each((d, sceneId) => {
      for (const c of roomModel(d, sceneId, runChecks(d)).cameras) {
        if (!c.frustum || !c.aim) continue;
        const want = [
          [0, 0],
          [3840, 0],
          [3840, 2160],
          [0, 2160],
        ];
        for (const quad of [c.frustum.near, c.frustum.far])
          quad.forEach((p, i) => {
            const px = projectPx(c.position, c.aim!, c.zoom, p)!;
            expect(px.x).toBeCloseTo(want[i][0], 6);
            expect(px.y).toBeCloseTo(want[i][1], 6);
          });
      }
    });
  });

  it('each crop window is the Checks own rectangle: its corners project back onto CropView.rect (clamped)', () => {
    let n = 0;
    each((d, sceneId) => {
      const m = roomModel(d, sceneId, runChecks(d));
      const views = cropViews(d).filter((v) => v.sceneId === sceneId && v.rect);
      for (const w of m.crops) {
        const v = views.find((x) => x.source.id === w.sourceId && x.camera.id === w.cameraId)!;
        expect(w.rectPx).toEqual(v.rect);
        const cam = d.cameras.find((c) => c.id === w.cameraId)!;
        const r = w.visiblePx;
        const want = [
          [r.left, r.top],
          [r.right, r.top],
          [r.right, r.bottom],
          [r.left, r.bottom],
        ];
        w.corners.forEach((p, i) => {
          const px = projectPx(cam, v.aim!, v.framing!.zoom, p)!;
          expect(px.x).toBeCloseTo(want[i][0], 6);
          expect(px.y).toBeCloseTo(want[i][1], 6);
        });
        // At the target's own depth along the camera axis.
        const f = cameraBasis(cam, v.aim!).forward;
        const t = v.target;
        expect((t.xFt - cam.xFt) * f[0] + (t.yFt - cam.yFt) * f[1] + (t.zFt - cam.zFt) * f[2]).toBeCloseTo(w.depthFt, 9);
        n++;
      }
    });
    expect(n).toBeGreaterThan(10);
  });

  it('crop colours equal the Checks: same status as the Room plan for this Scene, passes from this Scene alone', () => {
    each((d, sceneId) => {
      const checks = runChecks(d);
      const flagged = new Map(checksForScene(d, sceneId, checks).map((r) => [checkKey(r), r]));
      const m = roomModel(d, sceneId, checks);
      for (const w of m.crops) {
        const mine = ['crop-sharpness', 'legibility', 'keep-out'].map((id) => flagged.get(`${id}:${w.sourceId}`)).filter(Boolean);
        const want = mine.some((r) => r!.status === 'fail') ? 'fail' : mine.some((r) => r!.status === 'warn') ? 'warn' : 'pass';
        expect(w.status, `${d.id} ${sceneId} ${w.id}`).toBe(want);
      }
    });
  });

  it('labels carry the Checks own numbers: "Probe hand, 185 px, needs 960" in red in Scanning', () => {
    const m = roomModel(lab, IDS.sceneScanning, runChecks(lab));
    const hand = m.crops.find((c) => c.sourceId === IDS.srcHand)!;
    expect(hand).toMatchObject({ status: 'fail', pixels: 185, needed: 960, cameraId: IDS.camA });
    expect(hand.text).toBe('Probe hand, 185 px, needs 960');
    const label = m.labels.find((l) => l.id === `crop:${hand.id}`)!;
    expect(label).toMatchObject({ text: 'Probe hand, 185 px, needs 960', status: 'fail' });
    const camA = m.cameras.find((c) => c.id === IDS.camA)!;
    expect(camA.status).toBe('fail');
    // One name per thing: the probe hand and the Room View are named by their crop labels, the bed by its own.
    expect(m.labels.filter((l) => l.subjectId === IDS.tgtHand)).toHaveLength(0);
    expect(m.labels.filter((l) => l.subjectId === IDS.tgtRoom)).toHaveLength(0);
    expect(m.labels.find((l) => l.subjectId === IDS.tgtBed)!.text).toBe('Bed');
    // Camera B frames nothing in Scanning: no frustum, idle, but still a pose.
    const camB = m.cameras.find((c) => c.id === IDS.camB)!;
    expect(camB).toMatchObject({ status: 'idle', frustum: null, aim: null });
    expect(m.sceneLabel).toBe('Scanning');
  });

  it('Briefing has its own numbers, not the worst across Scenes', () => {
    const m = roomModel(lab, IDS.sceneBriefing, runChecks(lab));
    const board = m.crops.find((c) => c.sourceId === IDS.srcBoard)!;
    expect(board.status).toBe('pass');
    expect(board.text).toBe('Whiteboard, 3389 px, needs 960. Letters 53 px, needs 20');
    const scan = roomModel(lab, IDS.sceneScanning, runChecks(lab)).crops.find((c) => c.sourceId === IDS.srcBoard)!;
    expect(scan.status).toBe('warn');
    expect(scan.text).toContain('Letters 18 px, needs 20');
  });

  it('the demo fix turns the probe hand green and narrows Camera B to 12x', () => {
    const failed = runChecks(lab).find((r) => r.status === 'fail')!;
    const fix = proposeFixes(lab, failed).find((f) => /zoom camera b/i.test(f.label))!;
    const next = fix.apply(lab);
    const m = roomModel(next, IDS.sceneScanning, runChecks(next));
    const camB = m.cameras.find((c) => c.id === IDS.camB)!;
    expect(camB.zoom).toBe(12);
    const hand = m.crops.find((c) => c.sourceId === IDS.srcHand)!;
    expect(hand.cameraId).toBe(IDS.camB);
    expect(hand.status).toBe('pass');
    expect(hand.pixels).toBeGreaterThan(2000);
    expect(camB.hfovDeg).toBeCloseTo(6.15, 2); // 65.6 degrees at 1x, narrowed by 12x
  });

  it('a camera pose carries the optics aspect, not 16/9', () => {
    const c = roomModel(lab, IDS.sceneScanning, runChecks(lab)).cameras[0];
    expect(c.aspect).toBeCloseTo(1.78, 2);
    expect(c.aspect).not.toBeCloseTo(16 / 9, 4);
  });

  it('marks a Keep-out area red when it shows in a crop of this Scene', () => {
    const d = structuredClone(lab);
    d.room.keepOut[0] = { ...d.room.keepOut[0], xFt: 12, yFt: 0, widthFt: 2 }; // behind the whiteboard
    const m = roomModel(d, IDS.sceneScanning, runChecks(d));
    expect(m.solids.find((s) => s.id === IDS.koDoor)!.status).toBe('fail');
    expect(m.crops.some((c) => c.showsKeepOut.includes(IDS.koDoor))).toBe(true);
    expect(runChecks(d).some((r) => r.checkId === 'keep-out' && r.status === 'fail')).toBe(true);
    expect(roomModel(lab, IDS.sceneScanning, runChecks(lab)).solids.find((s) => s.id === IDS.koDoor)!.status).toBe('pass');
  });

  it('sceneChecks keeps the Checks for this Scene only, with this Scene numbers', () => {
    const sc = sceneChecks(lab, IDS.sceneBriefing, runChecks(lab));
    expect(sc.find((r) => r.checkId === 'crop-sharpness' && r.subjectId === IDS.srcHand)).toBeUndefined();
    expect(sc.find((r) => r.checkId === 'legibility' && r.subjectId === IDS.srcBoard)!.numbers.pixels).toBe(53);
  });
});

describe('roomModel: walk spots', () => {
  it('has the door, each camera, standing places and the back of the room, all inside the room', () => {
    each((d, sceneId) => {
      const m = roomModel(d, sceneId, runChecks(d));
      for (const c of d.cameras) expect(m.spots.some((s) => s.id === `camera:${c.id}`)).toBe(true);
      expect(m.spots.some((s) => s.id === 'room:back')).toBe(true);
      expect(new Set(m.spots.map((s) => s.id)).size).toBe(m.spots.length);
      for (const s of m.spots) {
        expect(s.eye.xFt).toBeGreaterThanOrEqual(0);
        expect(s.eye.xFt).toBeLessThanOrEqual(d.room.widthFt);
        expect(s.eye.yFt).toBeGreaterThanOrEqual(0);
        expect(s.eye.yFt).toBeLessThanOrEqual(d.room.depthFt);
      }
    });
    const m = roomModel(lab, IDS.sceneScanning, runChecks(lab));
    const door = m.spots.find((s) => s.kind === 'door')!;
    expect(door.label).toBe('Corridor door');
    expect(door.eye.yFt).toBeGreaterThan(2); // stands inside, in front of the door on the front wall
    expect(door.eye.xFt).toBeCloseTo(21.7, 1);
    const bed = m.spots.find((s) => s.id === `target:${IDS.tgtBed}`)!;
    expect(bed.label).toBe('Beside the bed');
    // Clear of the bed's footprint (11.5 to 14.5 across, 4.75 to 11.25 deep).
    expect(bed.eye.xFt < 11.5 || bed.eye.xFt > 14.5 || bed.eye.yFt < 4.75 || bed.eye.yFt > 11.25).toBe(true);
  });
});
