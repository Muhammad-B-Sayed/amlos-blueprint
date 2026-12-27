import { describe, expect, it } from 'vitest';
import { DesignSchema } from '../contract';
import { DESIGN_REVIEW_IDS as IDS, designReview } from './design-review';
import { auditDesign, shapeProblems } from './fixture-audit';

const audit = auditDesign(designReview);
const crop = (sourceId: string) => {
  const c = audit.crops.find((x) => x.sourceId === sourceId);
  if (!c) throw new Error(`no crop ${sourceId}`);
  return c;
};

describe('design review Design', () => {
  it('parses against the schema and keeps its shape rules', () => {
    expect(DesignSchema.parse(designReview)).toEqual(designReview);
    expect(designReview.template).toBe('design-review');
    expect(shapeProblems(designReview)).toEqual([]);
  });

  it('has two viewer Roles: engineers Choose or Arrange, the supplier Locked', () => {
    expect(designReview.roles.filter((r) => r.app === 'viewer').map((r) => r.id)).toEqual([IDS.roleEngineer, IDS.roleSupplier]);
    expect(designReview.modes.map((m) => m.permission[IDS.roleEngineer])).toEqual(['choose', 'arrange']);
    expect(designReview.modes.map((m) => m.permission[IDS.roleSupplier])).toEqual(['locked', 'locked']);
  });

  it('shows the mock-up beside its 3D model, a Hub media Source, and the test charts', () => {
    const src = (id: string) => designReview.sources.find((s) => s.id === id)!;
    expect(src(IDS.srcMockup).art).toBe('mockup');
    expect(src(IDS.srcModel)).toMatchObject({ block: 'hub', kind: 'media', art: 'model-3d' });
    expect(src(IDS.srcCharts).art).toBe('chart');
    expect(designReview.room.keepOut.map((k) => k.id)).toEqual([IDS.koShelf]);
  });

  it('every camera View is a crop inside its one framing, at least 960 pixels wide, clear of the shelf', () => {
    expect(audit.crops.length).toBeGreaterThan(0);
    for (const c of audit.crops) {
      expect(c.inFraming, c.sourceId).toBe(true);
      expect(c.insideFrame, c.sourceId).toBe(true);
      expect(c.pixels, c.sourceId).toBeGreaterThanOrEqual(960);
      expect(c.keepOutHits, c.sourceId).toEqual([]);
    }
  });

  it('gives the known numbers', () => {
    expect(Math.round(crop(IDS.srcMockup).pixels)).toBe(1479);
    // Camera B supplies both close-ups from one framing at 4.5x.
    expect(Math.round(crop(IDS.srcSeal).pixels)).toBe(1209);
    expect(Math.round(crop(IDS.srcConnector).pixels)).toBe(1197);
    expect(Math.round(crop(IDS.srcCharts).pixels)).toBe(2192);
    expect(crop(IDS.srcCharts).letterPx).toBeCloseTo(45.7, 1);
  });

  it('every framing is within pan, tilt and zoom reach', () => {
    expect(audit.reaches).toHaveLength(6);
    for (const r of audit.reaches) expect(r.ok, `${r.cameraId} ${r.sceneId}`).toBe(true);
  });
});
