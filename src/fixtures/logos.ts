// Made-up logos for the three ready Designs, so the examples show a customer's brand
// without anyone uploading a file. Drawn here as SVG; no real marks.
import type { Template } from '../contract';

function logo(mark: string, line1: string, line2: string, colour: string): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="64" viewBox="0 0 220 64">` +
    `<rect width="220" height="64" rx="12" fill="#ffffff"/>` +
    `<g transform="translate(12 12)">${mark.replaceAll('COLOUR', colour)}</g>` +
    `<text x="62" y="29" font-family="Lato, Arial, sans-serif" font-size="17" font-weight="700" fill="#14202b">${line1}</text>` +
    `<text x="62" y="47" font-family="Lato, Arial, sans-serif" font-size="12" fill="#5b6672">${line2}</text>` +
    `</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

// A fan of arcs, like a scan.
const FAN =
  `<rect width="40" height="40" rx="9" fill="COLOUR"/>` +
  `<path d="M20 9 L8 30 A24 24 0 0 0 32 30 Z" fill="none" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/>` +
  `<path d="M13 23 A14 14 0 0 0 27 23" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>`;
// A hill and a book line.
const HILL =
  `<rect width="40" height="40" rx="20" fill="COLOUR"/>` +
  `<path d="M8 27 L16 15 L21 22 L26 12 L33 27 Z" fill="#fff"/>` +
  `<path d="M9 31 H31" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>`;
// An impeller.
const WHEEL =
  `<rect width="40" height="40" rx="6" fill="COLOUR"/>` +
  `<circle cx="20" cy="20" r="11" fill="none" stroke="#fff" stroke-width="2.4"/>` +
  `<path d="M20 20 L20 9 M20 20 L29.5 25.5 M20 20 L10.5 25.5" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>` +
  `<circle cx="20" cy="20" r="3" fill="#fff"/>`;

export const READY_LOGOS: Record<Template, string> = {
  'hands-on-training': logo(FAN, 'Halden Vale', 'Ultrasound', '#0b6e99'),
  classroom: logo(HILL, 'Thornvale', 'University', '#7a2e3a'),
  'design-review': logo(WHEEL, 'Quarlow', 'Pumps', '#d97706'),
};
