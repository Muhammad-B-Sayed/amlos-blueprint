// One ready Design per template. The lead owns this file.
import type { Design, Template } from '../contract';
import { classroom } from './classroom';
import { designReview } from './design-review';
import { ultrasoundLab } from './ultrasound-lab';

export const FIXTURES: Record<Template, Design> = {
  'hands-on-training': ultrasoundLab,
  classroom,
  'design-review': designReview,
};

export const TEMPLATE_LABELS: Record<Template, string> = {
  'hands-on-training': 'Hands-on training',
  classroom: 'Classroom',
  'design-review': 'Design review',
};

/** A fresh copy of the ready Design for a template. */
export function fixtureFor(template: Template): Design {
  return structuredClone(FIXTURES[template]);
}
