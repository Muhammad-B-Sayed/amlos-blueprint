import { describe, expect, it } from 'vitest';
import { DesignSchema } from '../contract';
import { boxInFrame, aimPoint } from '../optics';
import { CLASSROOM_IDS as IDS, classroom } from './classroom';
import { auditDesign, shapeProblems } from './fixture-audit';

const audit = auditDesign(classroom);
const crop = (modeId: string, sourceId: string) => {
  const c = audit.crops.find((x) => x.modeId === modeId && x.sourceId === sourceId);
  if (!c) throw new Error(`no crop ${sourceId} in ${modeId}`);
  return c;
};

describe('classroom Design', () => {
  it('parses against the schema and keeps its shape rules', () => {
    expect(DesignSchema.parse(classroom)).toEqual(classroom);
    expect(classroom.template).toBe('classroom');
    expect(shapeProblems(classroom)).toEqual([]);
  });

  it('has Lecture Locked for students and Lab with Choose among four Views', () => {
    const lecture = classroom.modes.find((m) => m.id === IDS.modeLecture)!;
    const lab = classroom.modes.find((m) => m.id === IDS.modeLab)!;
    expect(lecture.permission[IDS.roleStudent]).toBe('locked');
    expect(lab.permission[IDS.roleStudent]).toBe('choose');
    expect(lab.offeredSourceIds).toHaveLength(4);
    const art = (id: string) => classroom.sources.find((s) => s.id === id)!.art;
    expect(classroom.scenes.find((s) => s.id === IDS.sceneLecture)!.tiles.map((t) => art(t.sourceId))).toEqual([
      'lecturer',
      'blackboard',
      'slides',
    ]);
    expect(classroom.sources.find((s) => s.id === IDS.srcBoard)!.kind).toBe('board');
  });

  it('every camera View is a crop inside its one framing, at least 960 pixels wide, clear of seating', () => {
    expect(audit.crops.length).toBeGreaterThan(0);
    for (const c of audit.crops) {
      expect(c.inFraming, c.sourceId).toBe(true);
      expect(c.insideFrame, c.sourceId).toBe(true);
      expect(c.pixels, c.sourceId).toBeGreaterThanOrEqual(960);
      expect(c.keepOutHits, c.sourceId).toEqual([]);
    }
  });

  it('gives the known numbers', () => {
    expect(Math.round(crop(IDS.modeLecture, IDS.srcLecturer).pixels)).toBe(1750);
    expect(Math.round(crop(IDS.modeLecture, IDS.srcBoard).pixels)).toBe(2939);
    expect(crop(IDS.modeLecture, IDS.srcBoard).letterPx).toBeCloseTo(30.6, 1);
    // The bench camera supplies three crops from one framing at 3x.
    expect(Math.round(crop(IDS.modeLab, IDS.srcBench).pixels)).toBe(3050);
    expect(Math.round(crop(IDS.modeLab, IDS.srcHands).pixels)).toBe(1221);
    expect(Math.round(crop(IDS.modeLab, IDS.srcMeter).pixels)).toBe(1074);
  });

  it('blackboard letters pass legibility (20 pixels or more)', () => {
    for (const c of audit.crops.filter((x) => x.letterPx !== null)) expect(c.letterPx!).toBeGreaterThanOrEqual(20);
  });

  it('every framing is within pan, tilt and zoom reach', () => {
    expect(audit.reaches).toHaveLength(6);
    for (const r of audit.reaches) expect(r.ok, `${r.cameraId} ${r.sceneId}`).toBe(true);
  });

  it('seating shows in Camera A full frame, so only the crop keeps it out', () => {
    const camA = classroom.cameras.find((c) => c.id === IDS.camA)!;
    const board = classroom.room.targets.find((t) => t.id === IDS.tgtBoard)!;
    expect(boxInFrame(camA, aimPoint([board]), 2, classroom.room.keepOut[0])).not.toBe('none');
  });
});
