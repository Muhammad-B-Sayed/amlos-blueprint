// Plain helpers for the start flow, kept apart so they can be tested without a browser.
import type { Template } from '../../contract';

export const TEMPLATE_ORDER: Template[] = ['hands-on-training', 'classroom', 'design-review'];

export const TEMPLATE_BLURBS: Record<Template, string> = {
  'hands-on-training': 'A trainer shows a skill up close while trainees elsewhere watch the hands and the screen.',
  classroom: 'A lecturer teaches at the board, and remote students follow the board and the slides.',
  'design-review': 'A team looks over a part or a model on a table with people joining from other sites.',
};

export const LOGO_TYPES = ['image/png', 'image/svg+xml', 'image/jpeg'];
export const LOGO_MAX_BYTES = 300 * 1024;

/** Why a logo file can't be used, or null if it is fine. */
export function logoProblem(file: { type: string; size: number }): string | null {
  if (!LOGO_TYPES.includes(file.type)) return 'That file is not a PNG, SVG or JPEG. Pick one of those.';
  if (file.size > LOGO_MAX_BYTES) {
    const kb = Math.ceil(file.size / 1024);
    return `That file is ${kb} KB. The limit is 300 KB, so pick a smaller one.`;
  }
  return null;
}

export const EXAMPLE_DESCRIPTION =
  'Our ultrasound skills lab is about 26 by 20 feet. A bed in the middle holds a practice model, and the trainer stands beside it with the scanner. ' +
  'There is a whiteboard at the front. We have two cameras. Trainees watch from another campus and need to see the probe hand and the scan image. ' +
  'Sometimes we scan a volunteer.';

/** One example per template, so the example always matches the room the Designer picked. */
export const EXAMPLE_DESCRIPTIONS: Record<Template, string> = {
  'hands-on-training': EXAMPLE_DESCRIPTION,
  classroom:
    'Our chemistry classroom is about 30 by 24 feet with a blackboard across the front. In a lecture the professor wants three fixed screens for remote students: ' +
    'the professor, the blackboard and the slides, with the university logo in a corner. The next day is a lab at the demo bench on the right. ' +
    'A third camera shows the bench, and students choose between four views.',
  'design-review':
    'Our review room is about 24 by 18 feet. A pump mock-up sits on a table in the middle, and test charts hang on the left wall. ' +
    'Engineers at another site and one supplier join the review. They need close-ups of the seal and the connector next to the 3D model. ' +
    'A shelf of unreleased parts by the right wall must stay out of every picture.',
};

/**
 * The logo the start screen sends on. A file the Designer picked wins. If they touched nothing,
 * the template's sample logo is used, and the screen says so. "Skip" means no logo at all.
 */
export function logoToUse(choice: { kind: 'none' } | { kind: 'skipped' } | { kind: 'file'; dataUrl: string }, sample: string | null): string | null {
  if (choice.kind === 'file') return choice.dataUrl;
  if (choice.kind === 'none') return sample;
  return null;
}

/** The words shown while the assistant works. */
export function progressText(phase: string, answered: number): string {
  if (phase === 'drafting' && answered > 0) return 'Drafting your Design from your answers…';
  if (phase === 'drafting') return 'Reading your description…';
  return 'Working…';
}

/** The line beside "Design it": what is still missing, or what happens next. */
export function designItHint({ busy, template, text }: { busy: boolean; template: boolean; text: boolean }): string {
  if (busy) return 'The assistant is working on a Design.';
  if (!text && !template) return 'Describe the room, then pick a room type below.';
  if (!text) return 'Describe the room to continue.';
  if (!template) return 'Pick a room type below to continue.';
  return 'Ready.';
}
