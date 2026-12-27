import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import CameraControls from 'camera-controls';
import type { Design } from '../../../contract';
import { runChecks } from '../../../checks';
import { FIXTURES } from '../../../fixtures';
import { IDS } from '../../../fixtures/ultrasound-lab';
import { projectPx } from '../../../optics';
import { roomModel } from '../model';
import { cameraPose } from './views';
import {
  HALL_GAP_FT,
  HALL_STEP_FT,
  cycleCamera,
  eyeRange,
  freeSpot,
  hallAxes,
  hallFloorFt,
  hallLanding,
  hallLevelAt,
  hallSpots,
  hallStand,
  hallStartSpot,
  insetCamera,
  insetTitle,
  isHall,
  mainFloorFt,
  mainLookPoint,
  onStage,
  poseCamera,
  stageLip,
  startSpot,
  stepFrom,
  turnDir,
  walkSpots,
  WALL_GAP_FT,
  type HallStand,
} from './walk';
import { CONVOCATION_HALL_IDS as HALL_IDS, convocationHall } from '../../../fixtures/convocation-hall';
import { CONVOCATION_HALL, VENUES, bayOf, hallPoint } from '../venue';
import { mainAisleAt } from '../looks/hallPlan';
import { EYE_FT } from '../types';

CameraControls.install({ THREE });
// camera-controls makes one DOMRect when built; node has none. Nothing here reads it.
(globalThis as { DOMRect?: unknown }).DOMRect ??= class {
  constructor(
    public x = 0,
    public y = 0,
    public width = 0,
    public height = 0,
  ) {}
};

const lab = FIXTURES['hands-on-training'];

/** What RoomScene.flyTo does for a locked pose: setLookAt with no transition, then one update. */
function look(controls: CameraControls, pose: ReturnType<typeof cameraPose>) {
  const [ex, ey, ez] = [pose.eye.xFt, pose.eye.zFt, pose.eye.yFt];
  const [tx, ty, tz] = [pose.target.xFt, pose.target.zFt, pose.target.yFt];
  void controls.setLookAt(ex, ey, ez, tx, ty, tz, false);
  controls.update(0);
}
const labModel = () => roomModel(lab, IDS.sceneScanning, runChecks(lab));

/** The lab with Camera C on the ceiling straight above the probe hand, framing it in Scanning. */
function overheadLab(): Design {
  const d = structuredClone(lab);
  const hand = d.room.targets.find((t) => t.id === IDS.tgtHand)!;
  d.cameras.push({ id: 'cam-c', label: 'Camera C', model: 'CR-N300', xFt: hand.xFt, yFt: hand.yFt, zFt: d.room.ceilingFt - 0.5, framings: [{ sceneId: IDS.sceneScanning, targetIds: [IDS.tgtHand], zoom: 4 }] });
  d.sources = d.sources.map((s) => (s.id === IDS.srcHand ? { ...s, cameraId: 'cam-c' } : s));
  return d;
}

const inside = (m: ReturnType<typeof labModel>, p: { xFt: number; yFt: number }) =>
  m.solids.some((s) => s.kind !== 'keep-out' && p.xFt > s.bounds.xFt && p.xFt < s.bounds.xFt + s.bounds.widthFt && p.yFt > s.bounds.yFt && p.yFt < s.bounds.yFt + s.bounds.depthFt);

describe('walk: where the eye may stand', () => {
  it('keeps at least 1 ft from every wall', () => {
    const m = labModel();
    expect(freeSpot(m, { xFt: -5, yFt: 40 })).toEqual({ xFt: WALL_GAP_FT, yFt: m.shell.depthFt - WALL_GAP_FT });
    expect(freeSpot(m, { xFt: 30, yFt: 0.2 })).toEqual({ xFt: m.shell.widthFt - WALL_GAP_FT, yFt: WALL_GAP_FT });
  });

  it('pushes a click on the bed out of its footprint, to the nearest side', () => {
    const m = labModel();
    const bed = m.solids.find((s) => s.id === IDS.tgtBed)!;
    const mid = { xFt: bed.bounds.xFt + bed.bounds.widthFt / 2, yFt: bed.bounds.yFt + bed.bounds.depthFt / 2 };
    const p = freeSpot(m, mid)!;
    expect(p).not.toBeNull();
    expect(inside(m, p)).toBe(false);
    expect(Math.hypot(p.xFt - mid.xFt, p.yFt - mid.yFt)).toBeLessThan(Math.max(bed.bounds.widthFt, bed.bounds.depthFt));
  });

  it('may stand in a Keep-out area (it is an area, not furniture)', () => {
    const m = labModel();
    const door = m.solids.find((s) => s.kind === 'keep-out')!;
    const p = { xFt: door.bounds.xFt + door.bounds.widthFt / 2, yFt: 3 };
    expect(freeSpot(m, p)).toEqual(p);
  });

  it('every fixture: free spots land in the room and out of furniture, all over the floor', () => {
    for (const d of Object.values(FIXTURES))
      for (const sc of d.scenes) {
        const m = roomModel(d, sc.id, runChecks(d));
        for (let x = 0; x <= m.shell.widthFt; x += 1.5)
          for (let y = 0; y <= m.shell.depthFt; y += 1.5) {
            const p = freeSpot(m, { xFt: x, yFt: y });
            if (!p) continue;
            expect(p.xFt).toBeGreaterThanOrEqual(WALL_GAP_FT - 1e-9);
            expect(p.yFt).toBeLessThanOrEqual(m.shell.depthFt - WALL_GAP_FT + 1e-9);
            expect(inside(m, p)).toBe(false);
          }
      }
  });

  it('steps along the plan heading and turns left with positive degrees', () => {
    const m = labModel();
    const eye = { xFt: 4, yFt: 15, zFt: 5.4 };
    expect(stepFrom(m, eye, [0, -1, -0.3], 2)).toEqual({ xFt: 4, yFt: 13, zFt: 5.4 });
    // Facing the rear wall (+y), your left is +x (the room's axes are left-handed seen from above).
    const left = turnDir([0, 1, 0], 90);
    expect(left[0]).toBeCloseTo(1, 9);
    expect(left[1]).toBeCloseTo(0, 9);
    const back = turnDir(turnDir([0.6, 0.8, -0.2], 20), -20);
    expect(back[0]).toBeCloseTo(0.6, 9);
    expect(back[2]).toBe(-0.2);
  });

  it('eye height runs from 2 ft to just under the ceiling', () => {
    expect(eyeRange(labModel())).toEqual({ min: 2, max: 9.7 });
  });
});

describe('walk: spots', () => {
  it('opens on a spot that sees the main subject with nothing in the way', () => {
    for (const d of Object.values(FIXTURES))
      for (const sc of d.scenes) {
        const m = roomModel(d, sc.id, runChecks(d));
        const s = startSpot(m)!;
        expect(s).toBeDefined();
        expect(['door', 'room']).toContain(s.kind);
        expect(s.lookAt).toEqual(mainLookPoint(m));
      }
    // The lab: the door view is blocked by the console and the trainer, so it opens at the back of the room.
    const s = startSpot(labModel())!;
    expect(s.id).toBe('room:back');
    const hand = labModel().solids.find((x) => x.id === IDS.tgtHand)!;
    expect(mainLookPoint(labModel()).xFt).toBeCloseTo(hand.bounds.xFt + hand.bounds.widthFt / 2, 9);
  });

  it('keeps every model spot, one per door, target and camera, plus the back of the room', () => {
    const m = labModel();
    expect(walkSpots(m).map((s) => s.id)).toEqual(m.spots.map((s) => s.id));
    expect(walkSpots(m).filter((s) => s.kind === 'camera').map((s) => s.subjectId)).toEqual([IDS.camA, IDS.camB]);
  });
});

describe('camera view and inset', () => {
  it('previous and next wrap round the cameras', () => {
    const m = labModel();
    expect(cycleCamera(m, IDS.camA, 1)).toBe(IDS.camB);
    expect(cycleCamera(m, IDS.camB, 1)).toBe(IDS.camA);
    expect(cycleCamera(m, IDS.camA, -1)).toBe(IDS.camB);
  });

  it('the inset follows the selected camera, else the current one, and says its zoom', () => {
    const m = labModel();
    expect(insetCamera(m, { selectedId: IDS.camB, cameraId: IDS.camA })?.id).toBe(IDS.camB);
    expect(insetCamera(m, { selectedId: IDS.tgtBed, cameraId: IDS.camA })?.id).toBe(IDS.camA);
    expect(insetTitle(m.cameras[0], m.sceneLabel)).toBe('Camera A, 1x');
    expect(insetTitle(m.cameras[1], m.sceneLabel)).toBe('Camera B, frames nothing in Scanning');
  });

  it('the inset camera lands crop corners on the Checks pixels, for a level camera and a straight-down one', () => {
    for (const d of [lab, overheadLab()]) {
      const m = roomModel(d, IDS.sceneScanning, runChecks(d));
      for (const pose of m.cameras.filter((c) => c.aim)) {
        const cam = poseCamera(pose);
        for (const w of pose.crops)
          for (const p of w.corners) {
            const v = new THREE.Vector3(p.xFt, p.zFt, p.yFt).project(cam);
            const want = projectPx(pose.position, pose.aim!, pose.zoom, p)!;
            expect(1920 * (1 + v.x)).toBeCloseTo(want.x, 6);
            expect(1080 * (1 - v.y)).toBeCloseTo(want.y, 6);
          }
      }
    }
  });

  it('Camera view of a straight-down camera does not flip: forward is down, the front wall is at the top', () => {
    const d = overheadLab();
    const m = roomModel(d, IDS.sceneScanning, runChecks(d));
    const pose = m.cameras.find((c) => c.id === 'cam-c')!;
    expect(pose.basis.forward[2]).toBeCloseTo(-1, 9);
    const cam = new THREE.PerspectiveCamera(pose.vfovDeg, pose.aspect, 0.05, 500);
    const controls = new CameraControls(cam);
    // RoomScene's tilt limits for 'look' and 'locked'. They stop user drags only, not setLookAt.
    controls.minPolarAngle = 0.35;
    controls.maxPolarAngle = Math.PI - 0.35;
    look(controls, cameraPose(pose));
    cam.updateMatrixWorld(true);
    const fwd = cam.getWorldDirection(new THREE.Vector3());
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    // Design forward (0, 0, -1) is three.js (0, -1, 0); Design up (0, -1, 0), toward the front wall, is three.js (0, 0, -1).
    expect(fwd.y).toBeCloseTo(-1, 6);
    expect(up.z).toBeCloseTo(-1, 4);
    expect(right.x).toBeCloseTo(1, 4);
    // The picture: the hand projects to the frame centre, the same as projectPx.
    cam.updateProjectionMatrix();
    const aim = pose.aim!;
    const v = new THREE.Vector3(aim.xFt, aim.zFt, aim.yFt).project(cam);
    expect(Math.abs(1920 * (1 + v.x) - 1920)).toBeLessThan(0.01);
    expect(Math.abs(1080 * (1 - v.y) - 1080)).toBeLessThan(0.01);
    controls.dispose();
  });

  it('a steep camera (75 degrees down) keeps its exact aim too', () => {
    const d = structuredClone(lab);
    d.cameras[0] = { ...d.cameras[0], xFt: 13, yFt: 9.6, zFt: 9 };
    const m = roomModel(d, IDS.sceneScanning, runChecks(d));
    const pose = m.cameras[0];
    const cam = new THREE.PerspectiveCamera(pose.vfovDeg, pose.aspect, 0.05, 500);
    const controls = new CameraControls(cam);
    controls.minPolarAngle = 0.35;
    look(controls, cameraPose(pose));
    cam.updateMatrixWorld(true);
    const fwd = cam.getWorldDirection(new THREE.Vector3());
    const f = pose.basis.forward;
    expect(fwd.x).toBeCloseTo(f[0], 6);
    expect(fwd.y).toBeCloseTo(f[2], 6);
    expect(fwd.z).toBeCloseTo(f[1], 6);
    controls.dispose();
  });
});

// ---------- the hall (venue mode) ----------

const hall = convocationHall;
const hallModel = () => roomModel(hall, HALL_IDS.sceneLecture, runChecks(hall));
const H = CONVOCATION_HALL;
const fromC = (p: { xFt: number; yFt: number }) => Math.hypot(p.xFt - H.center.xFt, p.yFt - H.center.yFt);
/** A unit ray from `from` toward `to`. */
function rayTo(from: { xFt: number; yFt: number; zFt: number }, to: { xFt: number; yFt: number; zFt: number }) {
  const d: [number, number, number] = [to.xFt - from.xFt, to.yFt - from.yFt, to.zFt - from.zFt];
  const l = Math.hypot(...d);
  return { origin: from, dir: [d[0] / l, d[1] / l, d[2] / l] as [number, number, number] };
}

describe('walk in the hall', () => {
  it('only the drawn hall turns the hall rules on', () => {
    expect(isHall(VENUES['convocation-hall'])).toBe(true);
    expect(isHall(null)).toBe(false);
    expect(isHall(undefined)).toBe(false);
  });

  it('keeps the eye inside the bowl on the main floor, wherever the click is', () => {
    const m = hallModel();
    for (let x = 0; x <= m.shell.widthFt; x += 4)
      for (let y = 0; y <= m.shell.depthFt; y += 4) {
        const s = hallStand(m, { xFt: x, yFt: y }, 'floor')!;
        expect(s).not.toBeNull();
        expect(fromC(s.p)).toBeLessThanOrEqual(H.bowlRadiusFt - HALL_GAP_FT + 1e-6);
        expect(inside(m, s.p)).toBe(false);
        expect(s.level).toBe(onStage(s.p) ? 'stage' : 'floor');
        // On the stage the eye stops at the organ console.
        if (s.level === 'stage') expect(hallAxes(s.p).a).toBeLessThanOrEqual(H.stage.lipFromCentreFt + H.stage.console.frontFromLipFt - HALL_GAP_FT + 1e-6);
      }
  });

  it('the stage front is an arc through the lip on the axis and the chord tips on the bowl wall', () => {
    const lip = stageLip();
    expect(lip.radiusFt).toBeGreaterThan(0);
    expect(Math.hypot(lip.tipA, lip.halfChordFt)).toBeCloseTo(H.bowlRadiusFt, 6);
    expect(Math.hypot(lip.tipA - lip.k, lip.halfChordFt)).toBeCloseTo(lip.radiusFt, 6);
    const onAxis = (a: number) => ({ xFt: H.center.xFt, yFt: H.center.yFt - a }); // the stage is toward y = 0
    expect(onStage(onAxis(H.stage.lipFromCentreFt + 0.5))).toBe(true);
    expect(onStage(onAxis(H.stage.lipFromCentreFt - 0.5))).toBe(false);
  });

  it('arrow steps from the aisle toward the stage step up onto the platform at the lip and stop at the console', () => {
    const m = hallModel();
    let at: HallStand = { p: { xFt: H.center.xFt + 4, yFt: H.center.yFt }, level: 'floor' };
    const levels: string[] = [];
    for (let i = 0; i < 20; i++) {
      at = hallStand(m, { xFt: at.p.xFt, yFt: at.p.yFt - HALL_STEP_FT }, at.level, true)!;
      levels.push(at.level);
    }
    expect(levels[0]).toBe('floor');
    expect(levels[levels.length - 1]).toBe('stage');
    expect(hallFloorFt('stage', at.p)).toBe(H.stage.platformFt);
    expect(hallAxes(at.p).a).toBeCloseTo(H.stage.lipFromCentreFt + H.stage.console.frontFromLipFt - HALL_GAP_FT, 6);
  });

  it('a step never walks off a balcony, and never into the organ bay', () => {
    const m = hallModel();
    for (const level of ['first', 'second'] as const) {
      const b = H.balconies.find((x) => x.id === level)!;
      for (let deg = 0; deg < 360; deg += 15) {
        const p = hallPoint(b.frontRadiusFt - 10, deg); // over the bowl, in front of the rail
        const s = hallStand(m, p, level, true)!;
        expect(s.level).toBe(level);
        expect(fromC(s.p)).toBeGreaterThanOrEqual(b.frontRadiusFt + HALL_GAP_FT - 1e-6);
        expect(fromC(s.p)).toBeLessThanOrEqual(b.rearRadiusFt - HALL_GAP_FT + 1e-6);
        expect(bayOf((Math.atan2(s.p.yFt - H.center.yFt, s.p.xFt - H.center.xFt) * 180) / Math.PI)).not.toBe(0);
      }
      // Decks rise from the rail to the rear wall.
      expect(hallFloorFt(level, hallPoint(b.frontRadiusFt, 90))).toBeCloseTo(b.deckFrontFt, 6);
      expect(hallFloorFt(level, hallPoint(b.rearRadiusFt, 90))).toBeCloseTo(b.deckRearFt, 6);
    }
  });

  it('a click lands on the first floor the ray meets: the stage, a balcony deck or the main floor', () => {
    const m = hallModel();
    const spots = hallSpots(m);
    const spot = (id: string) => spots.find((s) => s.id === id)!;
    const lectern = spot('stage:lectern').eye;
    // From the aisle, at the stage just behind the lip: the stage.
    const aisle = spot('room:aisle').eye;
    expect(hallLanding(m, rayTo(aisle, { xFt: H.center.xFt, yFt: H.center.yFt - H.stage.lipFromCentreFt - 3, zFt: H.stage.platformFt }))!.level).toBe('stage');
    // From the aisle, at the floor in front of you: the main floor.
    expect(hallLanding(m, rayTo(aisle, { xFt: H.center.xFt, yFt: H.center.yFt, zFt: 0 }))!.level).toBe('floor');
    // From the first balcony front row, down at the lectern: the stage; at the deck just ahead: the balcony.
    const first = spot('balcony:first').eye;
    expect(hallLanding(m, rayTo(first, { ...lectern, zFt: H.stage.platformFt }))!.level).toBe('stage');
    const deck = hallPoint(H.balconies[0].frontRadiusFt + 6, 96);
    expect(hallLanding(m, rayTo(first, { ...deck, zFt: hallFloorFt('first', deck) }))!.level).toBe('first');
    // Looking up never lands.
    expect(hallLanding(m, rayTo(aisle, { ...aisle, zFt: 40, yFt: aisle.yFt - 10 }))).toBeNull();
  });

  it('has the hall spots, each at standing height above its own floor', () => {
    const m = hallModel();
    const spots = hallSpots(m);
    expect(spots.map((s) => s.id)).toEqual(['door:main', 'room:aisle', 'stage:lectern', 'balcony:first', 'balcony:second', 'camera:cam-a', 'camera:cam-b']);
    const levels = Object.fromEntries(spots.map((s) => [s.id, hallLevelAt(s.eye)]));
    expect(levels).toEqual({
      'door:main': 'floor',
      'room:aisle': 'floor',
      'stage:lectern': 'stage',
      'balcony:first': 'first',
      'balcony:second': 'second',
      'camera:cam-a': 'first',
      'camera:cam-b': 'first',
    });
    for (const s of spots.filter((x) => x.kind !== 'camera')) {
      expect(s.eye.zFt - hallFloorFt(levels[s.id], s.eye), s.id).toBeCloseTo(EYE_FT.standing, 0);
      if (levels[s.id] === 'floor' || levels[s.id] === 'stage') expect(fromC(s.eye), s.id).toBeLessThan(H.bowlRadiusFt);
    }
    // The aisle spot is half way from the stage lip to the back of the bowl, in one of the drawing's aisles.
    const aisle = spots.find((s) => s.id === 'room:aisle')!;
    expect(aisle.eye.yFt - H.center.yFt).toBeCloseTo((H.bowlRadiusFt - H.stage.lipFromCentreFt) / 2, 0);
    expect(mainAisleAt(aisle.eye)).not.toBeNull();
    // The main doors open onto the flat floor, and the eye climbs the tiers toward the wall.
    expect(mainFloorFt(spots[0].eye)).toBe(0);
    expect(mainFloorFt(hallPoint(H.bowlRadiusFt - 3, 135))).toBeGreaterThan(3);
    expect(hallStartSpot(m)?.id).toBe('room:aisle');
    // The lectern spot stands beside the lecturer, not inside the mannequin.
    expect(inside(m, spots.find((s) => s.id === 'stage:lectern')!.eye)).toBe(false);
  });
});
