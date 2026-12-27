// Layers in ./layers/ register themselves; a def can replace another by id.
import { describe, expect, it } from 'vitest';
import { FOUND_LAYERS, resolveLayers } from './Room3D';
import type { LayerDef } from './RoomScene';

const def = (id: string, extra: Partial<LayerDef> = {}): LayerDef => ({ id, create: () => { throw new Error('not in node'); }, ...extra });

describe('layer registry', () => {
  it('finds the six built-in layers in ./layers/', () => {
    const ids = FOUND_LAYERS.map((d) => d.id);
    for (const id of ['views', 'shell', 'solids', 'cameras', 'labels', 'drag']) expect(ids).toContain(id);
  });

  it('drops layers another def replaces, keeps order by `order`', () => {
    const out = resolveLayers([def('shell', { order: 0 }), def('solids', { order: 10 }), def('looks', { order: 5, replaces: ['shell', 'solids'] }), def('drag', { order: 40 })]);
    expect(out.map((d) => d.id)).toEqual(['looks', 'drag']);
  });

  it('a later def with the same id wins', () => {
    const late = def('views', { order: -10 });
    expect(resolveLayers([def('views'), late])).toEqual([late]);
  });
});
