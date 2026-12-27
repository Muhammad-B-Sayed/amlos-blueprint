import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import type { CheckResult, Design } from '../../contract';
import { IDS, ultrasoundLab } from '../../fixtures/ultrasound-lab';
import { runChecks } from '../../mocks/checks';
import { RoomPlan } from './RoomPlan';
import { overlaps, planModel } from './layout';

const handFail: CheckResult = {
  checkId: 'crop-sharpness',
  status: 'fail',
  subjectId: IDS.srcHand,
  message: 'The probe hand from Camera A is 185 pixels wide. A tile needs 960.',
  numbers: { pixels: 185, needed: 960, distanceFt: 13.4, frameWidthFt: 17.3 },
};
const boardWarn: CheckResult = {
  checkId: 'legibility',
  status: 'warn',
  subjectId: IDS.srcBoard,
  message: 'Whiteboard writing from Camera A is 18 pixels tall.',
  numbers: { pixels: 18, needed: 20 },
};
const checks = [handFail, boardWarn];

/** The fix applied: hand from Camera B at 12x. */
function fixed(): Design {
  const d = structuredClone(ultrasoundLab);
  d.sources = d.sources.map((s) => (s.id === IDS.srcHand ? { ...s, cameraId: IDS.camB } : s));
  for (const c of d.cameras) {
    const f = c.framings.find((x) => x.sceneId === IDS.sceneScanning)!;
    if (c.id === IDS.camA) f.targetIds = f.targetIds.filter((t) => t !== IDS.tgtHand);
    if (c.id === IDS.camB) Object.assign(f, { targetIds: [IDS.tgtHand], zoom: 12 });
  }
  return d;
}

/** A third camera on the right wall, framing the console, and no Keep-out area. */
function threeCameras(): Design {
  const d = structuredClone(ultrasoundLab);
  d.room.keepOut = [];
  d.cameras.push({
    id: 'cam-c',
    label: 'Camera C',
    model: 'CR-N300',
    xFt: 26,
    yFt: 10,
    zFt: 8,
    framings: [
      { sceneId: IDS.sceneBriefing, targetIds: [IDS.tgtTrainer], zoom: 4 },
      { sceneId: IDS.sceneScanning, targetIds: [IDS.tgtConsole], zoom: 5 },
    ],
  });
  return d;
}

function expectNoOverlaps(design: Design, sceneId: string, cs: CheckResult[]) {
  const { labels, viewBox } = planModel(design, sceneId, cs);
  for (let i = 0; i < labels.length; i++) {
    const a = labels[i].box;
    expect(a.x >= viewBox.x && a.y >= viewBox.y && a.x + a.w <= viewBox.x + viewBox.w && a.y + a.h <= viewBox.y + viewBox.h, `${labels[i].id} inside sheet`).toBe(true);
    for (let j = i + 1; j < labels.length; j++) {
      expect(overlaps(a, labels[j].box), `${labels[i].id} overlaps ${labels[j].id}`).toBe(false);
    }
  }
}

describe('RoomPlan', () => {
  it('draws the ultrasound lab with cameras, the Keep-out label and the failing callout', () => {
    const html = renderToString(<RoomPlan design={ultrasoundLab} sceneId={IDS.sceneScanning} checks={checks} />);
    expect(html).toContain('Camera A');
    expect(html).toContain('Camera B');
    expect(html).toContain('Corridor door');
    expect(html).toContain('185 px, needs 960');
    expect(html).toContain('Probe hand from Camera A');
    expect(html).toContain('26 ft');
    expect(html).toContain('20 ft');
  });

  it('colours Camera A red and gives Camera B no cone before the fix', () => {
    const m = planModel(ultrasoundLab, IDS.sceneScanning, checks);
    const a = m.cameras.find((c) => c.id === IDS.camA)!;
    const b = m.cameras.find((c) => c.id === IDS.camB)!;
    expect(a.status).toBe('fail');
    expect(a.cone).not.toBeNull();
    expect(b.cone).toBeNull();
  });

  it('after the fix Camera B has a narrow cone toward the hand and no callout remains', () => {
    const d = fixed();
    const m = planModel(d, IDS.sceneScanning, runChecks(d));
    const b = m.cameras.find((c) => c.id === IDS.camB)!;
    expect(b.cone).not.toBeNull();
    expect(b.cone!.halfAngleDeg).toBeLessThan(3.5);
    expect(b.cone!.bearingDeg).toBeCloseTo(0, 5);
    expect(b.status).toBe('pass');
    expect(m.labels.some((l) => l.id === `co-crop-sharpness:${IDS.srcHand}`)).toBe(false);
  });

  it('shows only the Briefing results in Briefing: no hand callout, and no whiteboard warning from Scanning', () => {
    const m = planModel(ultrasoundLab, IDS.sceneBriefing, checks);
    expect(m.labels.some((l) => l.lines.includes('185 px, needs 960'))).toBe(false);
    expect(m.labels.some((l) => l.lines.includes('18 px letters, needs 20'))).toBe(false);
  });

  it('places labels without overlaps', () => {
    for (const sceneId of [IDS.sceneScanning, IDS.sceneBriefing]) {
      expectNoOverlaps(ultrasoundLab, sceneId, checks);
      expectNoOverlaps(ultrasoundLab, sceneId, runChecks(ultrasoundLab));
      expectNoOverlaps(fixed(), sceneId, runChecks(fixed()));
      expectNoOverlaps(threeCameras(), sceneId, checks);
    }
  });

  it('renders a Design with three cameras and no Keep-out area', () => {
    const d = threeCameras();
    const html = renderToString(<RoomPlan design={d} sceneId={IDS.sceneScanning} checks={[]} />);
    expect(html).toContain('Camera C');
    expect(html).not.toContain('Corridor door');
    expect(html.match(/class="rp-cone"/g)?.length).toBe(2); // A and C frame targets; B frames none
  });

  it('draws nothing broken for a Scene id it does not know', () => {
    expect(() => renderToString(<RoomPlan design={ultrasoundLab} sceneId="nope" checks={checks} />)).not.toThrow();
  });
});
