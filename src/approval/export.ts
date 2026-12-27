// The approval page's JSON export: the approved Design document and nothing else.
// No reviewer name, Check results, chat text or keys. The Zod schema parses the copy, which
// also drops any field the contract does not know, so only Design fields reach the file.
import { DesignSchema, type Design } from '../contract';

export type DesignExport = { filename: string; json: string };

function slug(name: string): string {
  const s = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || 'design';
}

/** The file for the approved copy, or null when nothing is approved yet. */
export function buildDesignExport(approved: Design | null): DesignExport | null {
  if (!approved || approved.status !== 'approved') return null;
  const design = DesignSchema.parse(approved);
  return {
    filename: `${slug(design.brand.name)}-design-v${design.version}-approved.json`,
    json: JSON.stringify(design, null, 2) + '\n',
  };
}
