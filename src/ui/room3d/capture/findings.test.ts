import { describe, expect, it } from 'vitest';
import { coverage, type CoverageRoom } from '../coverage';
import { findingKey, findingText, showMePose, summarize } from './findings';
import { extensionOf, fileProblem, isScanFile, roomSizeText, sizeText } from './files';
import { guessUpright } from './upright';

const room: CoverageRoom = { widthFt: 20, depthFt: 16, ceilingFt: 9 };

/** Points on every surface of the room, every half foot, with optional holes. */
function scan(skip: (x: number, y: number, z: number, surface: string) => boolean = () => false): Float32Array {
  const out: number[] = [];
  const add = (x: number, y: number, z: number, s: string) => !skip(x, y, z, s) && out.push(x, y, z);
  for (let x = 0.25; x < room.widthFt; x += 0.5)
    for (let y = 0.25; y < room.depthFt; y += 0.5) {
      add(x, y, 0, 'floor');
      add(x, y, room.ceilingFt, 'ceiling');
    }
  for (let z = 0.25; z < room.ceilingFt; z += 0.5) {
    for (let x = 0.25; x < room.widthFt; x += 0.5) {
      add(x, 0, z, 'front');
      add(x, room.depthFt, z, 'rear');
    }
    for (let y = 0.25; y < room.depthFt; y += 0.5) {
      add(0, y, z, 'left');
      add(room.widthFt, y, z, 'right');
    }
  }
  return Float32Array.from(out);
}

describe('summarize', () => {
  it('a full scan is good', () => {
    const s = summarize(coverage(scan(), room), new Set());
    expect(s.percent).toBe(100);
    expect(s.verdict).toBe('good');
    expect(s.sentence).toBe("The scan covers 100% of the room's surfaces.");
    expect(s.findings).toEqual([]);
  });

  it('a doorway marked as an opening leaves the percentage', () => {
    // The left wall's front third is open (a kitchen through an opening).
    const res = coverage(scan((_x, y, _z, s) => s === 'left' && y < 5.5), room);
    const before = summarize(res, new Set());
    const left = before.findings.find((f) => f.finding.surface === 'left');
    expect(left?.text).toBe('Left wall, front third: record again');
    expect(before.verdict).toBe('record-again');
    const after = summarize(res, new Set([left!.key]));
    expect(after.findings.find((f) => f.key === left!.key)).toBeUndefined();
    expect(after.dismissed.map((d) => d.key)).toEqual([left!.key]);
    expect(after.percent).toBeGreaterThan(before.percent);
    expect(after.percent).toBe(100);
    expect(after.verdict).toBe('good');
  });

  it('ceiling findings are advice, listed last, and never fail the scan', () => {
    const res = coverage(scan((_x, _y, _z, s) => s === 'ceiling'), room);
    const s = summarize(res, new Set());
    expect(s.findings.length).toBeGreaterThan(0);
    expect(s.findings.every((f) => f.advice)).toBe(true);
    expect(s.findings[0].text).toBe('Ceiling: not recorded. Fine unless a camera hangs there.');
    // 20 x 16 floor and ceiling are 80 cells each; walls 10x5, 10x5, 8x5, 8x5: 340 in all, 80 missing.
    expect(s.percent).toBe(76);
    expect(s.verdict).toBe('record-again');
    expect(s.next).toMatch(/Most of the room is covered/);
  });

  it('lists walls before ceiling advice', () => {
    const res = coverage(scan((x, _y, _z, s) => s === 'ceiling' || (s === 'rear' && x > 13)), room);
    const s = summarize(res, new Set());
    const firstAdvice = s.findings.findIndex((f) => f.advice);
    expect(firstAdvice).toBeGreaterThan(0);
    expect(s.findings.slice(firstAdvice).every((f) => f.advice)).toBe(true);
  });

  it('says what to do when no point lands on the room', () => {
    const s = summarize(coverage(new Float32Array([100, 100, 100]), room), new Set());
    expect(s.percent).toBe(0);
    expect(s.sentence).toMatch(/No scan points/);
    expect(s.next).toMatch(/Line the scan up/);
  });
});

describe('findingText and keys', () => {
  it('keeps wall words and rewords the ceiling', () => {
    const base = { region: 'left third', action: 'thin' as const, severity: 0.5, cells: [] };
    expect(findingText({ ...base, surface: 'rear', words: 'Rear wall, left third: thin' })).toBe('Rear wall, left third: thin');
    expect(findingText({ ...base, surface: 'ceiling', region: 'centre', words: 'Ceiling, centre: thin' })).toBe('Ceiling, centre: thin. Fine unless a camera hangs there.');
    expect(findingKey({ ...base, surface: 'left', words: '' })).toBe('left|left third');
    expect(findingKey({ ...base, surface: 'left', region: null, words: '' })).toBe('left|all');
  });
});

describe('showMePose', () => {
  it('looks at a wall finding from inside the room', () => {
    const res = coverage(scan((x, _y, _z, s) => s === 'rear' && x < 6.5), room);
    const f = res.findings.find((x) => x.surface === 'rear')!;
    const pose = showMePose(f, res, room)!;
    expect(pose.target.yFt).toBeCloseTo(room.depthFt, 5);
    expect(pose.target.xFt).toBeLessThan(7);
    expect(pose.eye.yFt).toBeLessThan(room.depthFt - 5);
    expect(pose.eye.yFt).toBeGreaterThan(0);
    expect(pose.eye.xFt).toBeGreaterThan(0);
  });
});

describe('files', () => {
  it('knows the four scan formats', () => {
    expect(['a.spz', 'b.SOG', 'c.ply', 'dir/d.splat'].every(isScanFile)).toBe(true);
    expect(isScanFile('room.obj')).toBe(false);
    expect(extensionOf('C:\\scans\\Room.PLY')).toBe('ply');
    expect(fileProblem('room.obj', 10)).toBe('AMLOS Blueprint reads .spz, .sog, .ply and .splat scan files. This is a .obj file.');
    expect(fileProblem('room', 10)).toMatch(/no extension/);
    expect(fileProblem('room.ply', 0)).toBe('This file is empty.');
    expect(fileProblem('room.ply', 10)).toBeNull();
  });

  it('says sizes plainly', () => {
    expect(sizeText(230 * 1024 * 1024)).toBe('230 MB');
    expect(sizeText(2 * 1024 * 1024 * 1024)).toBe('2.0 GB');
    expect(roomSizeText({ widthFt: 26, depthFt: 20 })).toBe('26 by 20 ft');
  });
});

describe('guessUpright', () => {
  /** A room with furniture low down: 20 x 16 x 9, most points under 3 ft. */
  function roomPts(): number[] {
    const out: number[] = [];
    let s = 7;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 6000; i++) out.push(r() * 6, r() * 0.9, r() * 5); // floor and furniture, metres, y up
    for (let i = 0; i < 2000; i++) out.push(r() * 6, r() * 2.7, r() < 0.5 ? 0 : 5); // walls
    return out;
  }
  it('finds y up, y down, z up and z down', () => {
    const p = roomPts();
    const as = (f: (x: number, y: number, z: number) => number[]) => {
      const out: number[] = [];
      for (let i = 0; i < p.length; i += 3) out.push(...f(p[i], p[i + 1], p[i + 2]));
      return Float32Array.from(out);
    };
    expect(guessUpright(as((x, y, z) => [x, y, z]))).toBe('y-up');
    expect(guessUpright(as((x, y, z) => [x, -y, -z]))).toBe('y-down');
    expect(guessUpright(as((x, y, z) => [x, -z, y]))).toBe('z-up');
    expect(guessUpright(as((x, y, z) => [x, z, -y]))).toBe('z-down');
  });
});

describe('scanFloorFt', () => {
  it('finds a floor half a foot up, under furniture and a lower patio outside', async () => {
    const { scanFloorFt } = await import('./floor');
    const pts: number[] = [];
    let s = 3;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 4000; i++) pts.push(r() * 20, r() * 16, 0.5 + (r() - 0.5) * 0.06); // floor at +0.5
    for (let i = 0; i < 1500; i++) pts.push(5 + r() * 4, 5 + r() * 3, 3); // a table top
    for (let i = 0; i < 9000; i++) pts.push(22 + r() * 10, r() * 16, -0.5); // patio, outside the plan
    for (let i = 0; i < 3000; i++) pts.push(r() * 20, 0, r() * 9); // a wall
    const f = scanFloorFt(Float32Array.from(pts), room)!;
    expect(f).toBeCloseTo(0.5, 1);
    expect(scanFloorFt(new Float32Array(30), room)).toBeNull();
  });
});
