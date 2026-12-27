import type { ReactNode } from 'react';
import type { TileArtProps } from '../types';
import { slideDeckFor, type SlideDeck } from '../variants';

type Deck = {
  accent: string;
  kicker: string;
  title: string;
  points: [string, string][];
  footer: string;
  page: string;
  figure: ReactNode;
};

/** Probe deck figure: a probe rocking over the practice model. */
function ProbeFigure() {
  return (
    <g>
      <path d="M200 106 A26 26 0 0 1 250 106" fill="none" stroke="#6c98c9" strokeDasharray="2.5 2.5" strokeWidth="1" />
      <text x="225" y="62" fontSize="7.6" fontWeight="700" fill="#2b5788" textAnchor="middle">ROCK ±15°</text>
      <path d="M190 116 Q225 108 260 116 L260 126 Q225 122 190 126 Z" fill="#7fb2c7" fillOpacity="0.72" />
      <g transform="translate(225 111)">
        <g className="sim-anim-slide-tilt">
          <g transform="translate(-225 -111)">
            <rect x="218" y="72" width="14" height="32" rx="5.5" fill="#ffffff" stroke="#5378a6" strokeWidth="1.2" />
            <rect x="214" y="100" width="22" height="10" rx="4" fill="#9ab7d9" stroke="#5378a6" strokeWidth="1" />
            <circle cx="217" cy="95" r="2" fill="#2d6bff" />
          </g>
        </g>
      </g>
    </g>
  );
}

/** Chemistry deck figure: a titration curve, pH against base added, with the endpoint marked. */
function TitrationFigure() {
  return (
    <g fontSize="6.6" fill="#5b6a7a">
      <text x="225" y="62" fontSize="7.6" fontWeight="700" fill="#1d6b4f" textAnchor="middle">pH vs. NaOH added</text>
      <path d="M198 70 V124 H262" fill="none" stroke="#7b8a99" strokeWidth="1" />
      <path d="M198 97 H262" stroke="#c9d6cf" strokeDasharray="2 2" strokeWidth="0.8" />
      <path d="M199 118 C214 116, 222 113, 227 106 C229 100, 229 92, 231 86 C235 79, 246 77, 261 76" fill="none" stroke="#1f9a6b" strokeWidth="2" strokeLinecap="round" />
      <circle cx="229" cy="97" r="3" fill="#e0623a" className="sim-anim-led" />
      <text x="234" y="100" fill="#b4472a" fontWeight="700">pH 7</text>
      <text x="200" y="133">0 mL</text>
      <text x="262" y="133" textAnchor="end">25 mL</text>
    </g>
  );
}

/** Design review deck figure: a pump casing section with the new seal ringed. */
function PumpSectionFigure() {
  return (
    <g>
      <text x="225" y="62" fontSize="7.6" fontWeight="700" fill="#8a4a12" textAnchor="middle">SECTION A-A</text>
      <circle cx="218" cy="98" r="24" fill="#e9edf1" stroke="#56626e" strokeWidth="1.2" />
      <circle cx="218" cy="98" r="15" fill="#d3dae1" stroke="#56626e" strokeWidth="0.9" />
      <g stroke="#56626e" strokeWidth="1.4" strokeLinecap="round">
        <path d="M218 98 L218 85 M218 98 L230 92 M218 98 L226 110 M218 98 L210 110 M218 98 L206 92" />
      </g>
      <rect x="242" y="94" width="20" height="8" fill="#9aa6b2" stroke="#56626e" strokeWidth="0.8" />
      <rect x="240" y="90" width="4" height="16" fill="#e07b2a" />
      <circle cx="242" cy="98" r="11" fill="none" stroke="#e07b2a" strokeWidth="1.2" strokeDasharray="3 2" />
      <text x="242" y="122" fontSize="6.8" fill="#8a4a12" textAnchor="middle" fontWeight="700">New face seal</text>
    </g>
  );
}

/** Neutral agenda figure: a clock face, nothing tied to one room. */
function ClockFigure() {
  return (
    <g>
      <circle cx="225" cy="96" r="26" fill="#ffffff" stroke="#5f6f80" strokeWidth="1.4" />
      <g stroke="#5f6f80" strokeWidth="1.2" strokeLinecap="round">
        <path d="M225 73 V77 M225 115 V119 M202 96 H206 M244 96 H248" />
        <path d="M225 96 V82 M225 96 L235 101" strokeWidth="1.8" />
      </g>
      <text x="225" y="62" fontSize="7.6" fontWeight="700" fill="#44505c" textAnchor="middle">45 MINUTES</text>
    </g>
  );
}

const DECKS: Record<SlideDeck, Deck> = {
  probe: {
    accent: '#2d6bff',
    kicker: 'MODULE 3 · PROBE HANDLING',
    title: 'Three probe grips',
    points: [
      ['Anchor the heel', 'Rest your hand on the model'],
      ['Pinch low on barrel', 'Small wrist tilt, steady push'],
      ['Check the marker', 'Point notch toward head'],
    ],
    footer: 'Halden Vale Ultrasound · Skills lab',
    page: '4 / 12',
    figure: <ProbeFigure />,
  },
  chemistry: {
    accent: '#1f9a6b',
    kicker: 'LAB 4 · ACIDS AND BASES',
    title: 'Titration steps',
    points: [
      ['Rinse the burette', 'Use the titrant, not water'],
      ['Add base dropwise', 'Swirl the flask each time'],
      ['Read the pH meter', 'Stop at the endpoint'],
    ],
    footer: 'Thornvale University · Chemistry 101',
    page: '6 / 18',
    figure: <TitrationFigure />,
  },
  'design-review': {
    accent: '#d9732a',
    kicker: 'HOUSING REV C · DESIGN REVIEW',
    title: 'What changed',
    points: [
      ['Face seal on shaft', 'Replaces the lip seal'],
      ['Wider inlet flange', 'Four-bolt pattern'],
      ['Drift within spec', '±0.25 mm over 60 min'],
    ],
    footer: 'Quarlow Pumps · Engineering',
    page: '3 / 9',
    figure: <PumpSectionFigure />,
  },
  neutral: {
    accent: '#5f6f80',
    kicker: "TODAY'S SESSION",
    title: 'Agenda',
    points: [
      ['Welcome', 'Goals for the session'],
      ['Live demonstration', 'Follow the views on screen'],
      ['Questions', 'Ask in the chat at any time'],
    ],
    footer: 'Session slides',
    page: '1 / 6',
    figure: <ClockFigure />,
  },
};

/**
 * Slides: a Hub media deck shown full frame. The deck follows the Design it sits in:
 * the Source's label or asset id decides first, then the Design's template, then a neutral agenda.
 * Content stays inside the middle 70% so a crop or logo never cuts it.
 */
export function SlidesArt({ id, source, deckHint }: TileArtProps) {
  const deckKey = slideDeckFor(source, deckHint);
  const deck = DECKS[deckKey];
  return (
    <g data-deck={deckKey}>
      <defs>
        <linearGradient id={id('slide-bg')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#f2f5f9" />
        </linearGradient>
        <linearGradient id={id('card-bg')} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0%" stopColor="#f3f6fa" />
          <stop offset="100%" stopColor="#e3eaf2" />
        </linearGradient>
      </defs>

      {/* Letterbox around the slide */}
      <rect width="320" height="180" fill="#d5dde6" />
      <rect x="14" y="10" width="292" height="160" rx="4" fill={`url(#${id('slide-bg')})`} stroke="#c2ccd7" strokeWidth="0.9" />
      <rect x="14" y="10" width="292" height="5" rx="2" fill={deck.accent} />

      <g fontFamily="'Lato', system-ui, sans-serif">
        <text x="50" y="38" fontSize="7.4" fontWeight="700" fill={deck.accent} letterSpacing="0.6">
          {deck.kicker}
        </text>
        <text x="50" y="55" fontSize="14" fontWeight="700" fill="#172433">
          {deck.title}
        </text>

        {deck.points.map(([head, sub], i) => {
          const y = 76 + i * 25;
          return (
            <g key={head}>
              <circle cx="56" cy={y} r="6" fill={deck.accent} />
              <text x="56" y={y + 2.8} fontSize="7.8" fontWeight="700" fill="#ffffff" textAnchor="middle">
                {i + 1}
              </text>
              <text x="67" y={y - 0.5} fontSize="8.6" fontWeight="700" fill="#1f2e3e">
                {head}
              </text>
              <text x="67" y={y + 8.8} fontSize="7.2" fill="#56657a">
                {sub}
              </text>
            </g>
          );
        })}

        {/* Figure card on the right */}
        <rect x="184" y="48" width="86" height="90" rx="6" fill={`url(#${id('card-bg')})`} stroke="#ccd7e3" strokeWidth="0.9" />
        {deck.figure}

        <line x1="50" y1="145" x2="270" y2="145" stroke="#dce4ed" strokeWidth="0.8" />
        <text x="50" y="154" fontSize="7.2" fill="#6b7a8a">
          {deck.footer}
        </text>
        <text x="270" y="154" fontSize="7.2" fill="#6b7a8a" textAnchor="end">
          {deck.page}
        </text>
      </g>
    </g>
  );
}
