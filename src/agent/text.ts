// A backstop for the model's words to the customer: internal ids such as "cam-a" never show.
// A bracketed id is dropped, and a bare id the Design knows becomes its label.
import type { Design } from '../contract';

const ID = String.raw`(?:cam|src|tgt|scene|mode|role|ko)-[a-z0-9]+(?:-[a-z0-9]+)*`;
const BRACKETED = new RegExp(String.raw`\s*\(\s*${ID}(?:\s*(?:,|and|\/)\s*${ID})*\s*\)`, 'gi');
const BARE = new RegExp(String.raw`\b${ID}\b`, 'gi');

export function withoutIds(text: string, design?: Design): string {
  const labels = new Map<string, string>();
  if (design) {
    for (const x of [...design.cameras, ...design.sources, ...design.room.targets, ...design.room.keepOut, ...design.modes, ...design.roles]) {
      labels.set(x.id.toLowerCase(), x.label);
    }
    for (const s of design.scenes) {
      const mode = design.modes.find((m) => m.sceneId === s.id);
      if (mode) labels.set(s.id.toLowerCase(), mode.label);
    }
  }
  BARE.lastIndex = 0;
  if (!BARE.test(text)) return text;
  return text
    .replace(BRACKETED, '')
    .replace(BARE, (id) => labels.get(id.toLowerCase()) ?? id)
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
