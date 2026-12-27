import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DesignSchema } from '../contract';
import { runChecks } from '../checks';
import { shapeProblems } from './fixture-audit';
import { PANO_SAMPLE_CREDIT, PANO_SAMPLE_IDS as IDS, PANO_SAMPLE_ROOM, panoSample, panoSampleDesign } from './pano-sample';

const { widthFt: W, depthFt: D, ceilingFt: H } = panoSampleDesign.room;
const inside = (x: number, y: number, z: number) => x >= 0 && x <= W && y >= 0 && y <= D && z >= 0 && z <= H;

describe('360 photo sample Design', () => {
  it('parses against the schema and keeps its shape rules', () => {
    expect(DesignSchema.parse(panoSampleDesign)).toEqual(panoSampleDesign);
    expect(shapeProblems(panoSampleDesign)).toEqual([]);
    expect(panoSampleDesign.room).toMatchObject(PANO_SAMPLE_ROOM);
  });

  it('passes every Check', () => {
    const got = runChecks(panoSampleDesign).map((r) => `${r.status} ${r.checkId} ${r.subjectId}`);
    expect(got.filter((r) => !r.startsWith('pass'))).toEqual([]);
    expect(got).toContain(`pass keep-out ${IDS.srcDesk}`);
    expect(got).toContain(`pass crop-sharpness ${IDS.srcPerson}`);
  });

  it('keeps every target, Keep-out area, camera and photo spot inside the room', () => {
    for (const t of panoSampleDesign.room.targets) expect(inside(t.xFt, t.yFt, t.zFt), t.id).toBe(true);
    for (const c of panoSampleDesign.cameras) expect(inside(c.xFt, c.yFt, c.zFt), c.id).toBe(true);
    for (const k of panoSampleDesign.room.keepOut) {
      expect(inside(k.xFt, k.yFt, 0), k.id).toBe(true);
      expect(inside(k.xFt + k.widthFt, k.yFt + k.depthFt, k.heightFt), k.id).toBe(true);
    }
    for (const s of panoSample.spots) {
      expect(inside(s.eye.xFt, s.eye.yFt, s.eye.zFt), s.id).toBe(true);
      // A tripod height, and at least 2 ft from every wall.
      expect(s.eye.zFt).toBeGreaterThan(3);
      expect(s.eye.zFt).toBeLessThan(6);
      expect(Math.min(s.eye.xFt, W - s.eye.xFt, s.eye.yFt, D - s.eye.yFt)).toBeGreaterThan(2);
    }
  });

  it('has its photos in our own public folder, within the size budget', () => {
    let bytes = 0;
    for (const s of panoSample.spots) {
      expect(s.url.startsWith('/room3d/panos/'), s.url).toBe(true);
      expect(s.headingDeg).toBeGreaterThanOrEqual(0);
      expect(s.headingDeg).toBeLessThan(360);
      bytes += statSync(resolve(__dirname, '../../public', s.url.slice(1))).size;
    }
    expect(bytes).toBeLessThanOrEqual(3 * 1024 * 1024);
    expect(new Set(panoSample.spots.map((s) => s.id)).size).toBe(panoSample.spots.length);
  });

  it('carries its credit', () => {
    expect(panoSample.credit).toBe(PANO_SAMPLE_CREDIT.line);
    expect(panoSample.credit).toMatch(/Greg Zaal/);
    expect(panoSample.credit).toMatch(/CC0/);
    expect(panoSample.credit).not.toMatch(/—/);
  });
});
