import { describe, expect, it } from 'vitest';
import { FIXTURES } from '../../fixtures';
import { IDS, ultrasoundLab } from '../../fixtures/ultrasound-lab';
import { blockedNote, segmentBox, segmentCylinder, sightLines } from './sight';
import type { Box3, SightBlocker } from './sight';

const p = (xFt: number, yFt: number, zFt: number) => ({ xFt, yFt, zFt });
const unitBox: Box3 = { xFt: 4, yFt: -1, zFt: -1, widthFt: 2, depthFt: 2, heightFt: 2 }; // x 4..6, y -1..1, z -1..1

describe('segmentBox', () => {
  it('finds the entry point on a line through the box', () => {
    const h = segmentBox(p(0, 0, 0), p(10, 0, 0), unitBox);
    expect(h).not.toBeNull();
    expect(h!.t).toBeCloseTo(0.4);
    expect(h!.exitT).toBeCloseTo(0.6);
    expect(h!.distanceFt).toBeCloseTo(4);
    expect(h!.point).toEqual({ xFt: 4, yFt: 0, zFt: 0 });
  });

  it('works on a diagonal line', () => {
    const box: Box3 = { xFt: 4, yFt: 4, zFt: 4, widthFt: 2, depthFt: 2, heightFt: 2 };
    const h = segmentBox(p(0, 0, 0), p(10, 10, 10), box);
    expect(h!.distanceFt).toBeCloseTo(Math.hypot(4, 4, 4));
  });

  it('is clear when the line passes beside the box', () => {
    expect(segmentBox(p(0, 2, 0), p(10, 2, 0), unitBox)).toBeNull();
  });

  it('does not count a tangent along a face, an edge or a corner', () => {
    expect(segmentBox(p(0, 1, 0), p(10, 1, 0), unitBox)).toBeNull(); // along the y = 1 face
    expect(segmentBox(p(0, 1, 1), p(10, 1, 1), unitBox)).toBeNull(); // along an edge
    expect(segmentBox(p(4, 2, 0), p(6, 0, 2), { ...unitBox, zFt: 0, heightFt: 1 })).toBeNull(); // touches a corner region only at a point
  });

  it('ignores a box behind the target', () => {
    expect(segmentBox(p(0, 0, 0), p(3, 0, 0), unitBox)).toBeNull();
  });

  it('ignores a box behind the camera', () => {
    expect(segmentBox(p(7, 0, 0), p(10, 0, 0), unitBox)).toBeNull();
  });

  it('ignores contact at the end points: a hand resting on a bed', () => {
    const bed: Box3 = { xFt: 11.5, yFt: 4.75, widthFt: 3, depthFt: 6.5, heightFt: 3 }; // top at z = 3
    const hand = p(13, 8, 3);
    expect(segmentBox(p(13, 20, 9), hand, bed)).toBeNull(); // from above
    expect(segmentBox(p(0, 8, 7), hand, bed)).toBeNull();
  });

  it('still blocks when the line enters the box well before the end', () => {
    const bed: Box3 = { xFt: 11.5, yFt: 4.75, widthFt: 3, depthFt: 6.5, heightFt: 3 };
    // A camera low at the side looks at a point on the far edge of the bed top: the line runs through the bed.
    const h = segmentBox(p(0, 8, 1), p(14.4, 8, 2.99), bed);
    expect(h).not.toBeNull();
    expect(h!.point.xFt).toBeCloseTo(11.5);
  });

  it('reports t = 0 when the camera starts inside the box', () => {
    const h = segmentBox(p(5, 0, 0), p(10, 0, 0), unitBox);
    expect(h!.t).toBe(0);
    expect(h!.distanceFt).toBe(0);
  });

  it('defaults the box base to the floor', () => {
    const box = { xFt: 4, yFt: -1, widthFt: 2, depthFt: 2, heightFt: 2 };
    expect(segmentBox(p(0, 0, 1), p(10, 0, 1), box)).not.toBeNull();
    expect(segmentBox(p(0, 0, 3), p(10, 0, 3), box)).toBeNull();
  });

  it('handles a zero-length segment', () => {
    expect(segmentBox(p(5, 0, 0), p(5, 0, 0), unitBox)).toBeNull();
  });
});

describe('segmentCylinder', () => {
  const person = { xFt: 5, yFt: 0, radiusFt: 1, heightFt: 6 };

  it('hits a person standing on the line', () => {
    const h = segmentCylinder(p(0, 0, 3), p(10, 0, 3), person);
    expect(h!.distanceFt).toBeCloseTo(4);
    expect(h!.point.xFt).toBeCloseTo(4);
  });

  it('misses beside the person and on a tangent', () => {
    expect(segmentCylinder(p(0, 2, 3), p(10, 2, 3), person)).toBeNull();
    expect(segmentCylinder(p(0, 1, 3), p(10, 1, 3), person)).toBeNull();
  });

  it('misses over the head', () => {
    expect(segmentCylinder(p(0, 0, 7), p(10, 0, 7), person)).toBeNull();
  });

  it('hits the top of the head on a downward line', () => {
    const h = segmentCylinder(p(5, 0, 10), p(5.5, 0, 0), person);
    expect(h!.point.zFt).toBeCloseTo(6);
  });

  it('ignores a person behind the target or behind the camera', () => {
    expect(segmentCylinder(p(0, 0, 3), p(3, 0, 3), person)).toBeNull();
    expect(segmentCylinder(p(7, 0, 3), p(10, 0, 3), person)).toBeNull();
  });

  it('handles a vertical line inside and outside', () => {
    expect(segmentCylinder(p(5, 0, 10), p(5, 0, -1), person)!.point.zFt).toBeCloseTo(6);
    expect(segmentCylinder(p(7, 0, 10), p(7, 0, -1), person)).toBeNull();
  });
});

describe('sightLines', () => {
  it('gives all clear in every fixture room with no blockers', () => {
    for (const design of Object.values(FIXTURES)) {
      for (const scene of design.scenes) {
        const lines = sightLines(design, scene.id, []);
        for (const l of lines) {
          expect(l.status).toBe('clear');
          expect(l.blocker).toBeNull();
          expect(l.note).toBeNull();
        }
      }
      const total = design.scenes.reduce((n, s) => n + sightLines(design, s.id, []).length, 0);
      expect(total).toBeGreaterThan(0);
    }
  });

  it('makes one line per camera and framed target, skipping Room targets', () => {
    const lines = sightLines(ultrasoundLab, IDS.sceneScanning, []);
    // Camera A frames hand, room and board; Camera B frames nothing in Scanning.
    expect(lines.map((l) => `${l.cameraId}>${l.targetId}`)).toEqual([`${IDS.camA}>${IDS.tgtHand}`, `${IDS.camA}>${IDS.tgtBoard}`]);
    const withRoom = sightLines(ultrasoundLab, IDS.sceneScanning, [], { skipKinds: [] });
    expect(withRoom).toHaveLength(3);
  });

  it('names the nearest blocker and gives a plain note', () => {
    const design = structuredClone(ultrasoundLab);
    design.cameras[1].framings[1].targetIds = [IDS.tgtHand]; // Camera B looks at the hand in Scanning
    // Camera B is at (0, 8, 7); the hand at (13, 8, 3). Put a console and a person on that line.
    const blockers: SightBlocker[] = [
      { kind: 'box', id: 'console', label: 'Console', xFt: 6, yFt: 7, widthFt: 2, depthFt: 2, heightFt: 6 },
      { kind: 'person', id: 'mannequin', label: 'Mannequin', xFt: 10, yFt: 8, radiusFt: 0.8, heightFt: 6 },
    ];
    const lines = sightLines(design, IDS.sceneScanning, blockers);
    const b = lines.find((l) => l.cameraId === IDS.camB)!;
    expect(b.status).toBe('blocked');
    expect(b.blocker).toEqual({ id: 'console', label: 'Console', kind: 'box' });
    expect(b.hit!.xFt).toBeCloseTo(6);
    expect(b.hitDistanceFt).toBeCloseTo(Math.hypot(6, 0, (4 * 6) / 13));
    expect(b.note).toBe('Camera B cannot see Probe hand: Console is in the way.');
    // Camera A, from the rear wall, is not affected.
    const a = lines.find((l) => l.cameraId === IDS.camA && l.targetId === IDS.tgtHand)!;
    expect(a.status).toBe('clear');

    // Without the console, the person is the first blocker.
    const second = sightLines(design, IDS.sceneScanning, [blockers[1]]).find((l) => l.cameraId === IDS.camB)!;
    expect(second.blocker!.id).toBe('mannequin');
  });

  it("ignores the target's own box", () => {
    const design = structuredClone(ultrasoundLab);
    // The console box contains the Console target's centre (18.2, 5.3, 4).
    design.cameras[0].framings[1].targetIds = [IDS.tgtConsole];
    const consoleBox: SightBlocker = { kind: 'box', id: 'console', label: 'Console', xFt: 17.2, yFt: 4.5, widthFt: 2, depthFt: 1.6, heightFt: 5, targetIds: [IDS.tgtConsole] };
    const [line] = sightLines(design, IDS.sceneScanning, [consoleBox]);
    expect(line.targetId).toBe(IDS.tgtConsole);
    expect(line.status).toBe('clear');
    const [without] = sightLines(design, IDS.sceneScanning, [{ ...consoleBox, targetIds: [] }]);
    expect(without.status).toBe('blocked');
  });

  it('keeps a hand on its bed clear', () => {
    const bed: SightBlocker = { kind: 'box', id: 'bed', label: 'Bed', xFt: 11.5, yFt: 4.75, widthFt: 3, depthFt: 6.5, heightFt: 3 };
    const lines = sightLines(ultrasoundLab, IDS.sceneScanning, [bed]);
    expect(lines.every((l) => l.status === 'clear')).toBe(true);
  });

  it('agrees the verb with a plural blocker', () => {
    expect(blockedNote('Camera A', 'Blackboard', 'Student desks')).toBe('Camera A cannot see Blackboard: Student desks are in the way.');
  });
});
