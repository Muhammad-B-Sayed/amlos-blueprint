// applyRoomEdit: the 3D room's one store action. It goes through changeDesign like every other edit.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from './index';
import { IDS } from '../fixtures/ultrasound-lab';

const s = () => useStore.getState();
beforeEach(() => s().reset());

describe('applyRoomEdit', () => {
  it('commits a 3D edit as one version step, back to draft, with the Checks rerun', () => {
    const v = s().design.version;
    const next = structuredClone(s().design);
    next.cameras.find((c) => c.id === IDS.camB)!.framings.find((f) => f.sceneId === IDS.sceneScanning)!.targetIds = [IDS.tgtHand];
    next.cameras.find((c) => c.id === IDS.camB)!.framings.find((f) => f.sceneId === IDS.sceneScanning)!.zoom = 12;
    next.sources.find((x) => x.id === IDS.srcHand)!.cameraId = IDS.camB;
    s().applyRoomEdit(next);
    expect(s().design.version).toBe(v + 1);
    expect(s().design.status).toBe('draft');
    expect(s().failCount).toBe(0);
  });

  it('a moved camera changes the Checks numbers', () => {
    const px = () => s().checks.find((r) => r.checkId === 'crop-sharpness' && r.subjectId === IDS.srcHand)!.numbers.pixels;
    const before = px();
    const next = structuredClone(s().design);
    next.cameras.find((c) => c.id === IDS.camA)!.yFt = 14;
    s().applyRoomEdit(next);
    expect(px()).toBeGreaterThan(before);
    expect(s().design.cameras.find((c) => c.id === IDS.camA)!.yFt).toBe(14);
  });

  it('ignores an unchanged Design, another Design and a broken one', () => {
    const v = s().design.version;
    s().applyRoomEdit(structuredClone(s().design));
    expect(s().design.version).toBe(v);
    s().applyRoomEdit({ ...structuredClone(s().design), id: 'other', notes: ['x'] });
    expect(s().design.version).toBe(v);
    s().applyRoomEdit({ ...structuredClone(s().design), cameras: 'nope' } as never);
    expect(s().design.version).toBe(v);
  });
});
