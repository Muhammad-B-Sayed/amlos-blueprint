// The plan against every ready Design, every Mode, at the sizes the builder draws it at 1280 by 720 and 1920 by 1080.
import { describe, expect, it } from 'vitest';
import type { CheckResult, Design } from '../../contract';
import { runChecks } from '../../checks';
import { proposeFixes } from '../../fixes';
import { FIXTURES } from '../../fixtures';
import { IDS, ultrasoundLab } from '../../fixtures/ultrasound-lab';
import { hfovAtZoom } from '../../optics';
import { overlaps, planModel, segmentHitsBox, segmentsCross, type PlanModel } from './layout';

/** The plan's drawn size in the builder, measured in a browser, with the Checks list at its current and an earlier width. */
const SIZES = {
  '1280x720': { width: 688, height: 480 },
  '1280x720 wider': { width: 736, height: 488 },
  '1920x1080': { width: 1256, height: 808 },
  '1920x1080 wider': { width: 1296, height: 816 },
};

function withFix(design: Design, fixId: string): Design {
  const failed = runChecks(design).find((r) => r.status === 'fail')!;
  const fix = proposeFixes(design, failed).find((f) => f.id === fixId);
  if (!fix) throw new Error(`no fix ${fixId}`);
  return fix.apply(design);
}

const CASES: [string, Design][] = [
  ['ultrasound before a fix', ultrasoundLab],
  ['ultrasound after fix one', withFix(ultrasoundLab, 'fix-zoom-b-hand')],
  ['ultrasound after fix two', withFix(ultrasoundLab, 'fix-overhead-camera')],
  ['classroom', FIXTURES.classroom],
  ['design review', FIXTURES['design-review']],
];

const modelFor = (d: Design, modeId: string, size: keyof typeof SIZES): PlanModel => {
  const mode = d.modes.find((m) => m.id === modeId)!;
  return planModel(d, mode.sceneId, runChecks(d), { fit: SIZES[size] });
};

/** Every way labels and leader lines can collide, as readable strings. */
function collisions(m: PlanModel): string[] {
  const out: string[] = [];
  const { labels, viewBox } = m;
  for (let i = 0; i < labels.length; i++) {
    const a = labels[i];
    const b = a.box;
    if (!(b.x >= viewBox.x && b.y >= viewBox.y && b.x + b.w <= viewBox.x + viewBox.w && b.y + b.h <= viewBox.y + viewBox.h)) out.push(`${a.id} leaves the sheet`);
    for (let j = i + 1; j < labels.length; j++) if (overlaps(b, labels[j].box)) out.push(`${a.id} overlaps ${labels[j].id}`);
  }
  const leaders = labels.filter((l) => l.leaderFrom && l.leaderTo);
  for (const l of leaders) {
    for (const other of labels) if (other !== l && segmentHitsBox(l.leaderFrom!, l.leaderTo!, other.box)) out.push(`leader of ${l.id} crosses ${other.id}`);
    for (const k of leaders) if (k !== l && k.id < l.id && segmentsCross(l.leaderFrom!, l.leaderTo!, k.leaderFrom!, k.leaderTo!)) out.push(`leader of ${l.id} crosses leader of ${k.id}`);
  }
  return out;
}

describe('plan layout', () => {
  for (const [name, d] of CASES)
    for (const mode of d.modes)
      for (const size of Object.keys(SIZES) as (keyof typeof SIZES)[])
        it(`${name}, ${mode.label}, ${size}: no label or leader collides`, () => {
          expect(collisions(modelFor(d, mode.id, size))).toEqual([]);
        });

  it('Briefing has no Scanning callout, and Camera A is drawn at its 2.9x Briefing framing', () => {
    for (const size of Object.keys(SIZES) as (keyof typeof SIZES)[]) {
      const m = modelFor(ultrasoundLab, IDS.modeBriefing, size);
      const text = m.labels.flatMap((l) => l.lines);
      expect(text).not.toContain('18 px letters, needs 20');
      expect(text).not.toContain('Whiteboard from Camera A');
      expect(text).not.toContain('185 px, needs 960');
      expect(m.labels.some((l) => l.kind === 'callout')).toBe(false);
      const a = m.cameras.find((c) => c.id === IDS.camA)!;
      expect(a.cone!.halfAngleDeg).toBeCloseTo(hfovAtZoom(2.9) / 2, 5);
      expect(a.status).toBe('pass');
    }
  });

  it('Scanning keeps both quoted callouts and colours Camera A red', () => {
    const m = modelFor(ultrasoundLab, IDS.modeScanning, '1280x720');
    const text = m.labels.flatMap((l) => l.lines);
    for (const t of ['Probe hand from Camera A', '185 px, needs 960', 'Whiteboard from Camera A', '18 px letters, needs 20', 'Corridor door'])
      expect(text).toContain(t);
    expect(m.cameras.find((c) => c.id === IDS.camA)!.status).toBe('fail');
  });

  it('a Check result from another Scene never colours or labels this one', () => {
    const warnFromScanning: CheckResult = {
      checkId: 'legibility',
      status: 'warn',
      subjectId: IDS.srcBoard,
      message: 'Writing on the whiteboard from Camera A is 18 pixels tall in Scanning.',
      numbers: { pixels: 18, needed: 20, zoom: 1 },
    };
    const m = planModel(ultrasoundLab, IDS.sceneBriefing, [warnFromScanning]);
    expect(m.labels.some((l) => l.kind === 'callout')).toBe(false);
    expect(m.cameras.find((c) => c.id === IDS.camA)!.status).toBe('pass');
  });

  it('the ceiling camera after fix two has a footprint, no cone, and its own label apart from the hand', () => {
    const d = CASES[2][1];
    const cam = d.cameras.find((c) => !ultrasoundLab.cameras.some((u) => u.id === c.id))!;
    for (const size of Object.keys(SIZES) as (keyof typeof SIZES)[]) {
      const m = modelFor(d, IDS.modeScanning, size);
      const c = m.cameras.find((x) => x.id === cam.id)!;
      expect(c.overhead).toBe(true);
      expect(c.cone).toBeNull();
      expect(c.footprint).not.toBeNull();
      // The footprint is centred on the hand it frames.
      expect(c.footprint!.x + c.footprint!.w / 2).toBeCloseTo(130, 5);
      expect(c.footprint!.y + c.footprint!.h / 2).toBeCloseTo(80, 5);
      const camLabel = m.labels.find((l) => l.id === `lbl-${cam.id}`)!;
      expect(camLabel.lines).toEqual([cam.label, 'on the ceiling']);
      // The hand's label sits by the hand, not by the trainer beside it.
      const centre = (id: string) => {
        const b = m.labels.find((l) => l.id === id)!.box;
        return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
      };
      const dist = (p: { x: number; y: number }, t: { xFt: number; yFt: number }) => Math.hypot(p.x - t.xFt * 10, p.y - t.yFt * 10);
      const hand = d.room.targets.find((t) => t.id === IDS.tgtHand)!;
      const trainer = d.room.targets.find((t) => t.id === IDS.tgtTrainer)!;
      expect(dist(centre(`lbl-${IDS.tgtHand}`), hand)).toBeLessThan(dist(centre(`lbl-${IDS.tgtHand}`), trainer));
    }
  });

  it('the legend keeps its four entries on one line at 1280 by 720', () => {
    for (const [, d] of CASES) {
      const m = planModel(d, d.scenes[0].id, runChecks(d), { fit: SIZES['1280x720'] });
      const legend = m.labels.filter((l) => l.kind === 'legend');
      expect(legend.map((l) => l.lines[0])).toEqual(['View cone', 'Fails a Check', 'Warning', 'Keep-out area']);
      expect(new Set(legend.map((l) => l.box.y)).size).toBe(1);
    }
  });
});
