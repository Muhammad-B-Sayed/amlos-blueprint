import { describe, expect, it } from 'vitest';
import { DesignSchema } from './contract';
import { ultrasoundLab } from './fixtures/ultrasound-lab';
import { classroom } from './fixtures/classroom';
import { designReview } from './fixtures/design-review';

describe('fixtures', () => {
  it('the ultrasound lab parses against the schema', () => {
    expect(DesignSchema.parse(ultrasoundLab)).toEqual(ultrasoundLab);
  });

  it('every id in the ultrasound lab resolves and no Scene has more than four tiles', () => {
    const d = ultrasoundLab;
    const sources = new Set(d.sources.map((s) => s.id));
    const targets = new Set(d.room.targets.map((t) => t.id));
    const scenes = new Set(d.scenes.map((s) => s.id));
    const cameras = new Set(d.cameras.map((c) => c.id));
    const roles = new Set(d.roles.map((r) => r.id));
    for (const s of d.scenes) {
      expect(s.tiles.length).toBeLessThanOrEqual(4);
      for (const t of s.tiles) expect(sources.has(t.sourceId)).toBe(true);
    }
    for (const s of d.sources) {
      if (s.cameraId) expect(cameras.has(s.cameraId)).toBe(true);
      if (s.targetId) expect(targets.has(s.targetId)).toBe(true);
    }
    for (const c of d.cameras) {
      expect(c.framings.map((f) => f.sceneId).sort()).toEqual([...scenes].sort());
      for (const f of c.framings) for (const t of f.targetIds) expect(targets.has(t)).toBe(true);
    }
    for (const m of d.modes) {
      expect(scenes.has(m.sceneId)).toBe(true);
      for (const id of m.offeredSourceIds) expect(sources.has(id)).toBe(true);
      for (const id of Object.keys(m.permission)) expect(roles.has(id)).toBe(true);
    }
  });

  it('the two placeholder Designs parse', () => {
    expect(DesignSchema.safeParse(classroom).success).toBe(true);
    expect(DesignSchema.safeParse(designReview).success).toBe(true);
  });
});
