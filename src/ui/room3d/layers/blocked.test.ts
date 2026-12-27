// Blocked view logic, in node: blockers from the room model, the stand-in person's placement, notes.
import { describe, expect, it } from 'vitest';
import { runChecks } from '../../../checks';
import { IDS, ultrasoundLab } from '../../../fixtures/ultrasound-lab';
import { roomModel } from '../model';
import type { UiState } from '../RoomScene';
import { blockedLines, blockedNotes, placeStandIn, sightBlockers, STAND_IN, standInStart } from './blocked';
import def from './blocked';

const design = structuredClone(ultrasoundLab);
const scene = IDS.sceneScanning;
const model = roomModel(design, scene, runChecks(design));

describe('sightBlockers', () => {
  it('turns every solid but the Keep-out areas into a box, and adds the stand-in when on', () => {
    const off = sightBlockers(model.solids, null);
    expect(off.every((b) => b.kind === 'box')).toBe(true);
    expect(off.map((b) => b.id)).not.toContain(IDS.koDoor);
    expect(off.find((b) => b.id === IDS.tgtBed)?.targetIds).toEqual([IDS.tgtBed]);
    const on = sightBlockers(model.solids, { xFt: 5, yFt: 5 });
    expect(on.at(-1)).toMatchObject({ kind: 'person', id: STAND_IN.id, xFt: 5, yFt: 5, radiusFt: 0.75, heightFt: 5.75 });
  });
});

describe('blockedLines', () => {
  it('Camera A sees the probe hand and the whiteboard clear in the draft Design', () => {
    const lines = blockedLines(design, scene, model.solids, null);
    expect(lines.map((l) => [l.cameraId, l.targetId, l.status])).toEqual([
      [IDS.camA, IDS.tgtHand, 'clear'],
      [IDS.camA, IDS.tgtBoard, 'clear'],
    ]);
    expect(blockedNotes(lines)).toEqual([]);
  });

  it('a stand-in between Camera A and the bed blocks the probe hand', () => {
    const lines = blockedLines(design, scene, model.solids, { xFt: 13, yFt: 12 });
    const hand = lines.find((l) => l.targetId === IDS.tgtHand)!;
    expect(hand.status).toBe('blocked');
    expect(hand.blocker?.id).toBe(STAND_IN.id);
    expect(hand.hit!.yFt).toBeCloseTo(12.75);
    expect(blockedNotes(lines)).toEqual(['Camera A cannot see Probe hand: Stand-in person is in the way.']);
  });

  it('follows a dragged camera: the same stand-in no longer blocks once Camera A moves aside', () => {
    const moved = structuredClone(design);
    moved.cameras[0].xFt = 2;
    const m = roomModel(moved, scene, runChecks(moved));
    expect(blockedLines(moved, scene, m.solids, { xFt: 13, yFt: 12 }).find((l) => l.targetId === IDS.tgtHand)?.status).toBe('clear');
  });
});

describe('placeStandIn', () => {
  it('snaps to 0.25 ft and keeps the whole figure in the room', () => {
    expect(placeStandIn(design, { xFt: 13.13, yFt: 11.9 })).toEqual({ xFt: 13.25, yFt: 12 });
    expect(placeStandIn(design, { xFt: -4, yFt: 40 })).toEqual({ xFt: 0.75, yFt: 19.25 });
  });
});

describe('standInStart', () => {
  it('starts beside the main target, on free floor, blocking nothing', () => {
    const p = standInStart(design, scene, model.solids, IDS.camA);
    expect(Math.hypot(p.xFt - 13, p.yFt - 8)).toBeLessThan(7);
    expect(blockedNotes(blockedLines(design, scene, model.solids, p))).toEqual([]);
    const bed = model.solids.find((s) => s.id === IDS.tgtBed)!.bounds;
    const inside = p.xFt > bed.xFt && p.xFt < bed.xFt + bed.widthFt && p.yFt > bed.yFt && p.yFt < bed.yFt + bed.depthFt;
    expect(inside).toBe(false);
  });
});

describe('layer def', () => {
  it('is id blocked at order 50 and says it is an estimate only while it draws a line', () => {
    expect(def.id).toBe('blocked');
    expect(def.order).toBe(50);
    const base = { model, design, baseDesign: design, checks: [], sceneId: scene, act: null as never };
    const ui: UiState = { view: 'overview', look: 'model', selectedId: null, hoverId: null, cameraId: IDS.camA, spotId: null, eyeFt: 5.4, drag: null, resetTick: 0, show: { views: 'selected', hiddenCameraIds: [], clean: false } };
    expect(def.notes!({ ...base, ui })).toEqual(['3D estimate, not a Check']);
    expect(def.notes!({ ...base, ui: { ...ui, show: { ...ui.show, clean: true } } })).toEqual([]);
    expect(def.notes!({ ...base, ui: { ...ui, cameraId: IDS.camB } })).toEqual([]);
  });
});
