import { describe, expect, it } from 'vitest';
import { DesignSchema, type Design } from '../contract';
import { FIXTURES } from '../fixtures';
import { buildDesignExport } from './export';

const approvedCopy = (d: Design): Design => ({ ...structuredClone(d), version: 2, status: 'approved' });

describe('buildDesignExport', () => {
  it('offers nothing until an approved copy exists', () => {
    expect(buildDesignExport(null)).toBeNull();
    expect(buildDesignExport(FIXTURES.classroom)).toBeNull(); // a draft
  });

  it('writes the approved Design only, valid against the contract, with a file name from the brand', () => {
    for (const [key, name] of [
      ['hands-on-training', 'halden-vale-ultrasound-design-v2-approved.json'],
      ['classroom', 'thornvale-university-design-v2-approved.json'],
      ['design-review', 'quarlow-pumps-design-v2-approved.json'],
    ] as const) {
      const approved = approvedCopy(FIXTURES[key]);
      const out = buildDesignExport(approved)!;
      expect(out.filename, key).toBe(name);
      const parsed = JSON.parse(out.json);
      expect(DesignSchema.parse(parsed), key).toEqual(approved);
      expect(Object.keys(parsed).sort(), key).toEqual(Object.keys(DesignSchema.shape).sort());
    }
  });

  it('drops anything that is not part of the Design, such as a reviewer name, chat or a key', () => {
    const approved = { ...approvedCopy(FIXTURES.classroom), reviewerName: 'Dana Reyes', chat: ['hello'], apiKey: 'sk-test' } as Design;
    const json = buildDesignExport(approved)!.json;
    expect(json).not.toMatch(/Dana Reyes|reviewerName|chat|apiKey|sk-test/);
  });

  it('falls back to a plain file name when the brand has no letters', () => {
    const d = approvedCopy(FIXTURES.classroom);
    d.brand.name = '  St. Jude / Lab #2! ';
    expect(buildDesignExport(d)!.filename).toBe('st-jude-lab-2-design-v2-approved.json');
    d.brand.name = '***';
    expect(buildDesignExport(d)!.filename).toBe('design-design-v2-approved.json');
  });
});
