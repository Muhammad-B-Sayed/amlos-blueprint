import { describe, expect, it } from 'vitest';
import { FIXTURES } from '../fixtures';
import { DraftOutputSchema, EditOutputSchema, RepairOutputSchema, fromWire, strictJsonSchema, toWire } from './wire';

type Json = Record<string, unknown>;

/** Every object node in a JSON Schema, walked through properties, items and anyOf. */
function objects(node: unknown, path = '$', out: { path: string; node: Json }[] = []) {
  if (!node || typeof node !== 'object') return out;
  const n = node as Json;
  if (n.type === 'object') out.push({ path, node: n });
  for (const [k, v] of Object.entries((n.properties as Json) ?? {})) objects(v, `${path}.${k}`, out);
  if (n.items) objects(n.items, `${path}[]`, out);
  for (const [i, v] of ((n.anyOf as unknown[]) ?? []).entries()) objects(v, `${path}|${i}`, out);
  return out;
}

describe('wire format', () => {
  it.each(Object.entries(FIXTURES))('round-trips the %s Design', (_t, design) => {
    expect(fromWire(toWire(design), design)).toEqual(design);
  });

  it.each([
    ['draft', DraftOutputSchema],
    ['edit', EditOutputSchema],
    ['repair', RepairOutputSchema],
  ] as const)('the %s schema meets OpenAI strict mode', (_n, schema) => {
    const json = strictJsonSchema(schema);
    expect(json.type).toBe('object');
    expect(json.anyOf).toBeUndefined();
    expect(json.$schema).toBeUndefined();
    const text = JSON.stringify(json);
    expect(text).not.toMatch(/"(allOf|not|if|then|else|propertyNames|patternProperties)"/);
    const objs = objects(json);
    expect(objs.length).toBeGreaterThan(10);
    for (const { path, node } of objs) {
      expect(node.additionalProperties, path).toBe(false);
      expect([...((node.required as string[]) ?? [])].sort(), path).toEqual(Object.keys(node.properties as Json).sort());
    }
  });

  it('lets an edit say "unchanged" with a null design, but a repair must return one', () => {
    expect(EditOutputSchema.safeParse({ message: 'The rear camera covers it.', design: null }).success).toBe(true);
    expect(RepairOutputSchema.safeParse({ message: 'x', design: null }).success).toBe(false);
  });

  it('keeps the fields the model never sees', () => {
    const d = { ...FIXTURES['hands-on-training'], version: 7, brand: { ...FIXTURES['hands-on-training'].brand, logoAssetId: 'asset-logo' } };
    const w = toWire(d);
    expect(w).not.toHaveProperty('id');
    expect(w).not.toHaveProperty('version');
    expect(w.brand).not.toHaveProperty('logoAssetId');
    const back = fromWire(w, d);
    expect(back.version).toBe(7);
    expect(back.brand.logoAssetId).toBe('asset-logo');
  });

  it('turns null into a missing field and the Permission list into a map', () => {
    const d = FIXTURES['hands-on-training'];
    const w = toWire(d);
    expect(w.sources.find((s) => s.kind === 'media')!.cameraId).toBeNull();
    expect(Array.isArray(w.modes[0].permission)).toBe(true);
    const back = fromWire(w, d);
    expect(back.sources.find((s) => s.kind === 'media')).not.toHaveProperty('cameraId');
    expect(back.modes[0].permission).toEqual(d.modes[0].permission);
  });
});
