// Stand-in agent. Returns the ultrasound fixture and handles a few chat requests by keyword.
// Task B3 builds the real agent in src/agent/.
import type { Corner, DraftDesign, EditDesign } from '../contract';
import { ultrasoundLab } from '../fixtures/ultrasound-lab';
import { clone, sameDesign } from './util';
import { zoomCameraBOnHand } from './fixes';

const QUESTIONS = [
  'Do you scan a practice model or a real person?',
  'Should trainees be able to arrange their own screen while you scan?',
];

const PERSON_WORDS = /volunteer|real person|patient|people|person/i;

export const draftDesign: DraftDesign = async (description, answers, template) => {
  if (answers.length === 0) return { questions: QUESTIONS };
  const design = clone(ultrasoundLab);
  if (template) design.template = template;
  const mentionsPerson = PERSON_WORDS.test([description, ...answers].join(' '));
  const message = mentionsPerson
    ? 'Here is a first Design. It covers the practice model only. Scanning a person needs your privacy officer first.'
    : 'Here is a first Design for the practice model.';
  return { design, message };
};

const CORNERS: [RegExp, Corner, string][] = [
  [/top[- ]?left/i, 'tl', 'top left'],
  [/top[- ]?right/i, 'tr', 'top right'],
  [/bottom[- ]?left/i, 'bl', 'bottom left'],
  [/bottom[- ]?right/i, 'br', 'bottom right'],
];

export const editDesign: EditDesign = async (design, request) => {
  if (/logo/i.test(request)) {
    const hit = CORNERS.find(([re]) => re.test(request));
    if (hit) {
      const next = clone(design);
      next.brand.logoCorner = hit[1];
      return { design: next, message: `Moved the logo to the ${hit[2]} corner.` };
    }
  }
  if (/zoom/i.test(request) && /camera b/i.test(request)) {
    const next = zoomCameraBOnHand(design);
    if (!sameDesign(next, design)) {
      return { design: next, message: 'Camera B now frames the probe hand at 12x zoom.' };
    }
  }
  return {
    design,
    message: 'The stand-in agent can only move the logo or zoom Camera B. Nothing changed.',
  };
};
