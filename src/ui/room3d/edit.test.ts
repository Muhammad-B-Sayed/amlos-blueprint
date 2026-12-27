import { describe, expect, it } from 'vitest';
import { FIXTURES } from '../../fixtures';
import { IDS } from '../../fixtures/ultrasound-lab';
import { runChecks } from '../../checks';
import { clipToRect, eyePress, floorFootprint, moveCamera, moveTarget, nearestAxis, nudge, nudgeStep, setCameraHeight, setZoom, showsView, snap } from './edit';
import { DEFAULT_SHOW, type ShowState } from './show';
import { roomModel } from './model';

const lab = FIXTURES['hands-on-training'];
const frozen = JSON.stringify(lab);
const cam = (d: typeof lab, id: string) => d.cameras.find((c) => c.id === id)!;
const tgt = (d: typeof lab, id: string) => d.room.targets.find((t) => t.id === id)!;

describe('snap', () => {
  it('rounds to 0.25 ft', () => {
    expect(snap(3.13)).toBe(3.25);
    expect(snap(3.12)).toBe(3);
    expect(snap(-0.1)).toBe(-0);
  });
});

describe('moveCamera', () => {
  it('snaps, keeps height unless asked, and leaves the old Design alone', () => {
    const next = moveCamera(lab, IDS.camA, { xFt: 10.13, yFt: 15.9 });
    expect(cam(next, IDS.camA)).toMatchObject({ xFt: 10.25, yFt: 16, zFt: 9 });
    expect(JSON.stringify(lab)).toBe(frozen);
    expect(cam(next, IDS.camB)).toBe(cam(lab, IDS.camB));
  });

  it('clamps inside the room, walls included, and the height between half a foot and the ceiling', () => {
    expect(cam(moveCamera(lab, IDS.camA, { xFt: -5, yFt: 99, zFt: 30 }), IDS.camA)).toMatchObject({ xFt: 0, yFt: 20, zFt: 10 });
    expect(cam(moveCamera(lab, IDS.camA, { xFt: 40, yFt: -3, zFt: 0 }), IDS.camA)).toMatchObject({ xFt: 26, yFt: 0, zFt: 0.5 });
  });

  it('returns the same Design when nothing moves or the id is unknown', () => {
    expect(moveCamera(lab, IDS.camA, { xFt: 13.05, yFt: 19.9 })).toBe(lab);
    expect(moveCamera(lab, 'nope', { xFt: 1, yFt: 1 })).toBe(lab);
  });

  it('moving Camera A closer raises the probe hand pixels, but it stays short of 960 (the fix is the zoom)', () => {
    const before = roomModel(lab, IDS.sceneScanning, runChecks(lab)).crops.find((c) => c.sourceId === IDS.srcHand)!;
    const d = moveCamera(lab, IDS.camA, { xFt: 13, yFt: 14 });
    const after = roomModel(d, IDS.sceneScanning, runChecks(d)).crops.find((c) => c.sourceId === IDS.srcHand)!;
    expect(after.pixels!).toBeGreaterThan(before.pixels!);
    expect(after.status).toBe('fail');
  });
});

describe('moveTarget', () => {
  it('moves the bed and what rests on it (the probe hand), not the trainer', () => {
    const next = moveTarget(lab, IDS.tgtBed, { xFt: 10.1, yFt: 9 });
    expect(tgt(next, IDS.tgtBed)).toMatchObject({ xFt: 10, yFt: 9, zFt: 3 });
    expect(tgt(next, IDS.tgtHand)).toMatchObject({ xFt: 10, yFt: 9, zFt: 3 });
    expect(tgt(next, IDS.tgtTrainer)).toEqual(tgt(lab, IDS.tgtTrainer));
    expect(JSON.stringify(lab)).toBe(frozen);
  });

  it('keeps the whole shape inside the room', () => {
    const next = moveTarget(lab, IDS.tgtBed, { xFt: 0, yFt: 0 });
    // 36 in by 78 in bed: half extents 1.5 and 3.25 ft.
    expect(tgt(next, IDS.tgtBed)).toMatchObject({ xFt: 1.5, yFt: 3.25 });
  });

  it('slides a board along its wall', () => {
    const next = moveTarget(lab, IDS.tgtBoard, { xFt: 6.2, yFt: 7 });
    expect(tgt(next, IDS.tgtBoard)).toMatchObject({ xFt: 6.25, yFt: 0 });
    expect(tgt(moveTarget(lab, IDS.tgtBoard, { xFt: 1, yFt: 0 }), IDS.tgtBoard).xFt).toBe(4); // half of 8 ft
  });

  it('a moved hand changes the Checks', () => {
    const d = moveTarget(lab, IDS.tgtHand, { xFt: 13, yFt: 17 });
    expect(tgt(d, IDS.tgtHand)).toMatchObject({ xFt: 13, yFt: 17 });
    const px = (x: typeof lab) => runChecks(x).find((r) => r.checkId === 'crop-sharpness' && r.subjectId === IDS.srcHand)!.numbers.pixels;
    expect(px(d)).toBeGreaterThan(px(lab));
  });
});

describe('setZoom', () => {
  it('sets one framing, rounds to 0.1x and clamps to 1x to 20x', () => {
    const next = setZoom(lab, IDS.camA, IDS.sceneBriefing, 4.04);
    expect(cam(next, IDS.camA).framings.find((f) => f.sceneId === IDS.sceneBriefing)!.zoom).toBe(4);
    expect(cam(next, IDS.camA).framings.find((f) => f.sceneId === IDS.sceneScanning)!.zoom).toBe(1);
    expect(cam(setZoom(lab, IDS.camA, IDS.sceneBriefing, 50), IDS.camA).framings[0].zoom).toBe(20);
    expect(cam(setZoom(lab, IDS.camA, IDS.sceneBriefing, 0.2), IDS.camA).framings[0].zoom).toBe(1);
    expect(JSON.stringify(lab)).toBe(frozen);
  });

  it('no change for an unknown camera, Scene, a non-number or the same zoom', () => {
    expect(setZoom(lab, 'nope', IDS.sceneBriefing, 3)).toBe(lab);
    expect(setZoom(lab, IDS.camA, 'nope', 3)).toBe(lab);
    expect(setZoom(lab, IDS.camA, IDS.sceneBriefing, Number.NaN)).toBe(lab);
    expect(setZoom(lab, IDS.camA, IDS.sceneBriefing, 2.9)).toBe(lab);
  });
});

describe('arrow-key nudges', () => {
  // Looking from the front of the room toward the rear: forward is +y, the screen's right is +x.
  const fromFront = { forward: [0.1, 0.9] as [number, number], right: [0.95, -0.1] as [number, number] };

  it('snaps a direction to the nearest room axis', () => {
    expect(nearestAxis([0.3, -0.8])).toEqual({ dx: 0, dy: -1 });
    expect(nearestAxis([-2, 1])).toEqual({ dx: -1, dy: 0 });
    expect(nearestAxis([0, 0])).toBeNull();
  });

  it('follows the screen: Up moves away from the viewer, Right to the right, 0.25 ft or 1 ft with Shift', () => {
    expect(nudgeStep('ArrowUp', fromFront)).toEqual({ dx: 0, dy: 0.25 });
    expect(nudgeStep('ArrowDown', fromFront)).toEqual({ dx: 0, dy: -0.25 });
    expect(nudgeStep('ArrowRight', fromFront, true)).toEqual({ dx: 1, dy: 0 });
    expect(nudgeStep('ArrowLeft', fromFront)).toEqual({ dx: -0.25, dy: 0 });
    expect(nudgeStep('Enter', fromFront)).toBeNull();
  });

  it('keeps Up and Right on different axes even at 45 degrees', () => {
    const diag = { forward: [0.7071, 0.7071] as [number, number], right: [0.7071, -0.7071] as [number, number] };
    const up = nudgeStep('ArrowUp', diag)!;
    const right = nudgeStep('ArrowRight', diag)!;
    expect(up.dx * right.dx + up.dy * right.dy).toBe(0);
  });

  it('moves a camera or a target one step, snapped and clamped like a drag', () => {
    const a = cam(lab, IDS.camA);
    expect(cam(nudge(lab, 'camera', IDS.camA, { dx: 0.25, dy: 0 }), IDS.camA)).toMatchObject({ xFt: a.xFt + 0.25, yFt: a.yFt, zFt: a.zFt });
    expect(cam(nudge(lab, 'camera', IDS.camA, { dx: 0, dy: 50 }), IDS.camA).yFt).toBe(lab.room.depthFt);
    expect(tgt(nudge(lab, 'target', IDS.tgtBed, { dx: -1, dy: 0 }), IDS.tgtHand).xFt).toBe(tgt(lab, IDS.tgtHand).xFt - 1);
    expect(nudge(lab, 'target', 'nope', { dx: 1, dy: 0 })).toBe(lab);
    expect(JSON.stringify(lab)).toBe(frozen);
  });
});

describe('setCameraHeight', () => {
  it('snaps to 0.25 ft and stays between half a foot and the ceiling', () => {
    expect(cam(setCameraHeight(lab, IDS.camA, 7.6), IDS.camA).zFt).toBe(7.5);
    expect(cam(setCameraHeight(lab, IDS.camA, 99), IDS.camA).zFt).toBe(lab.room.ceilingFt);
    expect(cam(setCameraHeight(lab, IDS.camA, 0), IDS.camA).zFt).toBe(0.5);
    expect(setCameraHeight(lab, IDS.camA, Number.NaN)).toBe(lab);
    expect(setCameraHeight(lab, IDS.camA, cam(lab, IDS.camA).zFt)).toBe(lab);
  });
});

describe('floorFootprint', () => {
  const room = { widthFt: 20, depthFt: 16 };
  const down = { forward: [0, 0, -1] as [number, number, number], right: [1, 0, 0] as [number, number, number], up: [0, 1, 0] as [number, number, number] };

  it('a camera looking straight down covers a centred rectangle of the right size', () => {
    const fp = floorFootprint({ position: { xFt: 10, yFt: 8, zFt: 10 }, basis: down, hfovDeg: 60, vfovDeg: 40 }, room);
    const xs = fp.map((p) => p.xFt);
    const ys = fp.map((p) => p.yFt);
    const halfW = 10 * Math.tan(Math.PI / 6);
    const halfD = 10 * Math.tan(Math.PI / 9);
    expect(Math.min(...xs)).toBeCloseTo(10 - halfW, 3);
    expect(Math.max(...xs)).toBeCloseTo(10 + halfW, 3);
    expect(Math.min(...ys)).toBeCloseTo(8 - halfD, 3);
    expect(Math.max(...ys)).toBeCloseTo(8 + halfD, 3);
  });

  it('stays inside the room and is empty when the camera looks up', () => {
    const fp = floorFootprint({ position: { xFt: 1, yFt: 1, zFt: 10 }, basis: down, hfovDeg: 120, vfovDeg: 100 }, room);
    expect(fp.length).toBeGreaterThan(2);
    for (const p of fp) {
      expect(p.xFt).toBeGreaterThanOrEqual(0);
      expect(p.yFt).toBeGreaterThanOrEqual(0);
    }
    const up = { forward: [0, 0, 1] as [number, number, number], right: [1, 0, 0] as [number, number, number], up: [0, -1, 0] as [number, number, number] };
    expect(floorFootprint({ position: { xFt: 10, yFt: 8, zFt: 5 }, basis: up, hfovDeg: 40, vfovDeg: 30 }, room)).toEqual([]);
  });

  it('every camera in the fixtures gets a footprint inside its room', () => {
    for (const d of Object.values(FIXTURES))
      for (const s of d.scenes)
        for (const c of roomModel(d, s.id, runChecks(d)).cameras) {
          const fp = floorFootprint(c, d.room);
          for (const p of fp) {
            expect(p.xFt).toBeGreaterThanOrEqual(-1e-6);
            expect(p.xFt).toBeLessThanOrEqual(d.room.widthFt + 1e-6);
            expect(p.yFt).toBeGreaterThanOrEqual(-1e-6);
            expect(p.yFt).toBeLessThanOrEqual(d.room.depthFt + 1e-6);
          }
        }
  });

  it('clips a polygon to the room rectangle', () => {
    const sq = [
      { xFt: -5, yFt: -5 },
      { xFt: 5, yFt: -5 },
      { xFt: 5, yFt: 5 },
      { xFt: -5, yFt: 5 },
    ];
    expect(clipToRect(sq, 10, 10)).toEqual(
      expect.arrayContaining([
        { xFt: 0, yFt: 0 },
        { xFt: 5, yFt: 0 },
        { xFt: 5, yFt: 5 },
        { xFt: 0, yFt: 5 },
      ]),
    );
    expect(clipToRect(sq.map((p) => ({ xFt: p.xFt + 50, yFt: p.yFt })), 10, 10)).toEqual([]);
  });
});

describe('camera view switches in the editor', () => {
  const cams = [
    { id: 'cam-a', crops: [{ targetId: 'hand' }] },
    { id: 'cam-b', crops: [{ targetId: 'trainer' }] },
  ];
  const ui = (show: Partial<ShowState>, selectedId: string | null) => ({ show: { ...DEFAULT_SHOW, ...show }, selectedId, cameraId: 'cam-a', view: 'overview' as const });

  it('under Selected, a selected target shows the cameras that frame it', () => {
    expect(showsView(ui({}, 'trainer'), cams, 'cam-b')).toBe(true);
    expect(showsView(ui({}, 'trainer'), cams, 'cam-a')).toBe(false);
    expect(showsView(ui({}, 'cam-b'), cams, 'cam-a')).toBe(false);
    expect(showsView(ui({ hiddenCameraIds: ['cam-b'] }, 'trainer'), cams, 'cam-b')).toBe(false);
    expect(showsView(ui({ clean: true }, 'trainer'), cams, 'cam-b')).toBe(false);
    expect(showsView(ui({ views: 'none' }, 'trainer'), cams, 'cam-b')).toBe(false);
  });

  it('an eye press turns one view on or off', () => {
    const ids = ['cam-a', 'cam-b', 'cam-c'];
    // Off: that camera joins the hidden list.
    expect(eyePress(DEFAULT_SHOW, ids, 'cam-a', true).show.hiddenCameraIds).toEqual(['cam-a']);
    // On under Selected: select it.
    expect(eyePress(DEFAULT_SHOW, ids, 'cam-b', false)).toEqual({ show: DEFAULT_SHOW, select: 'cam-b' });
    // On under None: only that one shows.
    expect(eyePress({ ...DEFAULT_SHOW, views: 'none' }, ids, 'cam-b', false).show).toEqual({ views: 'all', hiddenCameraIds: ['cam-a', 'cam-c'], clean: false });
    // On under All: it leaves the hidden list and clean view ends.
    expect(eyePress({ views: 'all', hiddenCameraIds: ['cam-b'], clean: true }, ids, 'cam-b', false).show).toEqual({ views: 'all', hiddenCameraIds: [], clean: false });
  });
});
