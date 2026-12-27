import type { TileArtProps } from '../types';

/**
 * Test charts: a camera board Source. Printed test charts held by magnets on the review
 * room's wall board, perspective-corrected: a thermal drift plot, a leak test bar chart
 * and a sticky note. Made-up data.
 */
export function TestChartArt({ id, subject }: TileArtProps) {
  if (subject === 'neutral') return <PlainTestChart id={id} />;
  return (
    <g>
      <defs>
        <linearGradient id={id('board')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#eef1f3" />
          <stop offset="100%" stopColor="#d9dee2" />
        </linearGradient>
        <linearGradient id={id('frame')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#c9d0d6" />
          <stop offset="100%" stopColor="#8f99a3" />
        </linearGradient>
        <filter id={id('paper-sh')} x="-10%" y="-10%" width="120%" height="125%">
          <feGaussianBlur stdDeviation="1.6" />
        </filter>
      </defs>

      {/* Board surface with faint marker ghosting, aluminium frame top and bottom */}
      <rect width="320" height="180" fill={`url(#${id('board')})`} />
      <path d="M200 140 Q230 128 266 146" fill="none" stroke="#9aa8b6" strokeOpacity="0.18" strokeWidth="3" />
      <rect width="320" height="6" fill={`url(#${id('frame')})`} />
      <rect y="173" width="320" height="7" fill={`url(#${id('frame')})`} />

      {/* Sheet 1: thermal drift plot */}
      <g transform="rotate(-0.6 110 90)">
        <rect x="32" y="16" width="160" height="150" fill="#000000" fillOpacity="0.22" filter={`url(#${id('paper-sh')})`} transform="translate(1.5 2)" />
        <rect x="32" y="16" width="160" height="150" fill="#fdfdfb" />
        <g fontFamily="'Lato', system-ui, sans-serif">
          <text x="42" y="33" fontSize="10" fontWeight="700" fill="#1c2530">
            Thermal drift vs. load
          </text>
          <text x="42" y="43" fontSize="6.4" fill="#5a6673">
            60 min bench sweep · tolerance ±0.25 mm
          </text>
        </g>
        {/* PASS stamp */}
        <g transform="rotate(-8 170 30)">
          <rect x="154" y="22" width="32" height="14" rx="2" fill="none" stroke="#1e9a55" strokeWidth="1.4" />
          <text x="170" y="32.6" fontFamily="'Lato', system-ui, sans-serif" fontSize="8.5" fontWeight="700" fill="#1e9a55" textAnchor="middle">
            PASS
          </text>
        </g>

        {/* Plot area */}
        <rect x="58" y="52" width="124" height="74" fill="#ffffff" stroke="#8b96a1" strokeWidth="0.8" />
        <rect x="58" y="70.5" width="124" height="37" fill="#27c468" fillOpacity="0.12" />
        <g stroke="#dfe4e9" strokeWidth="0.6">
          <path d="M89 52 V126 M120 52 V126 M151 52 V126 M58 89 H182" />
        </g>
        <path d="M58 70.5 H182 M58 107.5 H182" stroke="#1e9a55" strokeOpacity="0.7" strokeWidth="0.8" strokeDasharray="3 2" />
        {/* Rev B: drifts out of spec */}
        <path d="M60 92 C80 88, 100 80, 122 72 C142 65, 160 62, 180 60" fill="none" stroke="#e08a12" strokeWidth="1.5" strokeDasharray="4 2.5" />
        {/* Rev C: stays in spec */}
        <path d="M60 92 C84 90.5, 110 89, 132 87.8 C152 87, 168 86.4, 180 86" fill="none" stroke="#2563c9" strokeWidth="1.8" />
        <g fill="#2563c9">
          <circle cx="60" cy="92" r="1.9" />
          <circle cx="89" cy="90.3" r="1.9" />
          <circle cx="120" cy="88.5" r="1.9" />
          <circle cx="151" cy="87.1" r="1.9" />
          <circle cx="180" cy="86" r="1.9" />
        </g>
        <g fontFamily="'Lato', system-ui, sans-serif" fontSize="6" fill="#4d5966">
          <text x="55" y="56" textAnchor="end">+0.5</text>
          <text x="55" y="91" textAnchor="end">0</text>
          <text x="55" y="127" textAnchor="end">-0.5</text>
          <text x="60" y="134" textAnchor="middle">0</text>
          <text x="120" y="134" textAnchor="middle">30</text>
          <text x="180" y="134" textAnchor="middle">60 min</text>
          <text x="178" y="68" textAnchor="end" fill="#1e9a55">
            limit
          </text>
        </g>
        {/* Legend */}
        <g fontFamily="'Lato', system-ui, sans-serif" fontSize="6.6" fill="#2d3742">
          <line x1="58" y1="146" x2="68" y2="146" stroke="#2563c9" strokeWidth="1.8" />
          <text x="71" y="148.3">Rev C prototype</text>
          <line x1="124" y1="146" x2="134" y2="146" stroke="#e08a12" strokeWidth="1.5" strokeDasharray="3 2" />
          <text x="137" y="148.3">Rev B</text>
          <text x="42" y="160" fontSize="5.6" fill="#7a8591">
            Run 14 · bench 3
          </text>
        </g>
      </g>
      <circle cx="40" cy="22" r="4" fill="#d6453a" />
      <circle cx="186" cy="160" r="4" fill="#d6453a" />

      {/* Sheet 2: leak test bar chart */}
      <g transform="rotate(0.8 248 62)">
        <rect x="204" y="22" width="92" height="84" fill="#000000" fillOpacity="0.2" filter={`url(#${id('paper-sh')})`} transform="translate(1.5 2)" />
        <rect x="204" y="22" width="92" height="84" fill="#fdfdfb" />
        <text x="212" y="36" fontFamily="'Lato', system-ui, sans-serif" fontSize="8" fontWeight="700" fill="#1c2530">
          Leak at 3 bar
        </text>
        <path d="M214 92 H288" stroke="#8b96a1" strokeWidth="0.8" />
        <path d="M214 60 H288" stroke="#d6453a" strokeWidth="0.8" strokeDasharray="3 2" />
        <rect x="224" y="48" width="20" height="44" fill="#d6453a" fillOpacity="0.85" />
        <rect x="258" y="80" width="20" height="12" fill="#1e9a55" fillOpacity="0.9" />
        <g fontFamily="'Lato', system-ui, sans-serif" fontSize="6.4" fill="#4d5966" textAnchor="middle">
          <text x="234" y="100.5">Rev B</text>
          <text x="268" y="100.5">Rev C</text>
          <text x="282" y="57" textAnchor="end" fill="#d6453a">
            limit
          </text>
        </g>
      </g>
      <circle cx="250" cy="24" r="4" fill="#2f6fd6" />

      {/* Sticky note */}
      <g transform="rotate(3 240 134)">
        <rect x="212" y="116" width="58" height="40" fill="#f7e27a" />
        <g fontFamily="'Caveat', cursive" fontSize="10.5" fill="#3a3214">
          <text x="218" y="132">Rev C ok</text>
          <text x="218" y="146">sign off Fri</text>
        </g>
      </g>
    </g>
  );
}

/**
 * The plain wall chart for a room that is not one of the three ready ones: the same pinned
 * sheets on the wall board, with a weekly line chart, a two-group bar chart and a sticky
 * note that fit any room. Made-up data.
 */
function PlainTestChart({ id }: Pick<TileArtProps, 'id'>) {
  return (
    <g>
      <defs>
        <linearGradient id={id('board')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#eef1f3" />
          <stop offset="100%" stopColor="#d9dee2" />
        </linearGradient>
        <linearGradient id={id('frame')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#c9d0d6" />
          <stop offset="100%" stopColor="#8f99a3" />
        </linearGradient>
        <filter id={id('paper-sh')} x="-10%" y="-10%" width="120%" height="125%">
          <feGaussianBlur stdDeviation="1.6" />
        </filter>
      </defs>

      {/* Board surface with faint marker ghosting, aluminium frame top and bottom */}
      <rect width="320" height="180" fill={`url(#${id('board')})`} />
      <path d="M200 140 Q230 128 266 146" fill="none" stroke="#9aa8b6" strokeOpacity="0.18" strokeWidth="3" />
      <rect width="320" height="6" fill={`url(#${id('frame')})`} />
      <rect y="173" width="320" height="7" fill={`url(#${id('frame')})`} />

      {/* Sheet 1: weekly line chart */}
      <g transform="rotate(-0.6 110 90)">
        <rect x="32" y="16" width="160" height="150" fill="#000000" fillOpacity="0.22" filter={`url(#${id('paper-sh')})`} transform="translate(1.5 2)" />
        <rect x="32" y="16" width="160" height="150" fill="#fdfdfb" />
        <g fontFamily="'Lato', system-ui, sans-serif">
          <text x="42" y="33" fontSize="10" fontWeight="700" fill="#1c2530">
            Results by week
          </text>
          <text x="42" y="43" fontSize="6.4" fill="#5a6673">
            Average per group · weeks 1 to 6
          </text>
        </g>

        {/* Plot area with a goal band */}
        <rect x="58" y="52" width="124" height="74" fill="#ffffff" stroke="#8b96a1" strokeWidth="0.8" />
        <rect x="58" y="52" width="124" height="22" fill="#27c468" fillOpacity="0.1" />
        <g stroke="#dfe4e9" strokeWidth="0.6">
          <path d="M82.8 52 V126 M107.6 52 V126 M132.4 52 V126 M157.2 52 V126 M58 89 H182" />
        </g>
        <path d="M58 74 H182" stroke="#1e9a55" strokeOpacity="0.7" strokeWidth="0.8" strokeDasharray="3 2" />
        {/* Group B */}
        <path d="M60 112 C72 108, 76 104, 82.8 104 C92 104, 98 98, 107.6 97 C118 96, 124 92, 132.4 90 C142 88, 150 86, 157.2 85 C166 84, 172 82, 180 80" fill="none" stroke="#e08a12" strokeWidth="1.5" strokeDasharray="4 2.5" />
        {/* Group A */}
        <path d="M60 104 C70 101, 76 96, 82.8 94 C92 91, 98 88, 107.6 84 C118 80, 124 80, 132.4 77 C142 74, 150 71, 157.2 69 C166 67, 172 65, 180 64" fill="none" stroke="#2563c9" strokeWidth="1.8" />
        <g fill="#2563c9">
          <circle cx="60" cy="104" r="1.9" />
          <circle cx="82.8" cy="94" r="1.9" />
          <circle cx="107.6" cy="84" r="1.9" />
          <circle cx="132.4" cy="77" r="1.9" />
          <circle cx="157.2" cy="69" r="1.9" />
          <circle cx="180" cy="64" r="1.9" />
        </g>
        <g fontFamily="'Lato', system-ui, sans-serif" fontSize="6" fill="#4d5966">
          <text x="55" y="56" textAnchor="end">100</text>
          <text x="55" y="91" textAnchor="end">50</text>
          <text x="55" y="127" textAnchor="end">0</text>
          <text x="60" y="134" textAnchor="middle">1</text>
          <text x="107.6" y="134" textAnchor="middle">3</text>
          <text x="180" y="134" textAnchor="middle">week 6</text>
          <text x="80" y="71" textAnchor="middle" fill="#1e9a55">
            goal
          </text>
        </g>
        {/* Legend */}
        <g fontFamily="'Lato', system-ui, sans-serif" fontSize="6.6" fill="#2d3742">
          <line x1="58" y1="146" x2="68" y2="146" stroke="#2563c9" strokeWidth="1.8" />
          <text x="71" y="148.3">Group A</text>
          <line x1="112" y1="146" x2="122" y2="146" stroke="#e08a12" strokeWidth="1.5" strokeDasharray="3 2" />
          <text x="125" y="148.3">Group B</text>
          <text x="42" y="160" fontSize="5.6" fill="#7a8591">
            Updated weekly
          </text>
        </g>
      </g>
      <circle cx="40" cy="22" r="4" fill="#d6453a" />
      <circle cx="186" cy="160" r="4" fill="#d6453a" />

      {/* Sheet 2: two-group bar chart */}
      <g transform="rotate(0.8 248 62)">
        <rect x="204" y="22" width="92" height="84" fill="#000000" fillOpacity="0.2" filter={`url(#${id('paper-sh')})`} transform="translate(1.5 2)" />
        <rect x="204" y="22" width="92" height="84" fill="#fdfdfb" />
        <text x="212" y="36" fontFamily="'Lato', system-ui, sans-serif" fontSize="8" fontWeight="700" fill="#1c2530">
          This week
        </text>
        <path d="M214 92 H288" stroke="#8b96a1" strokeWidth="0.8" />
        <path d="M214 54 H288" stroke="#1e9a55" strokeOpacity="0.7" strokeWidth="0.8" strokeDasharray="3 2" />
        <rect x="224" y="50" width="20" height="42" fill="#2563c9" fillOpacity="0.88" />
        <rect x="258" y="62" width="20" height="30" fill="#e08a12" fillOpacity="0.88" />
        <g fontFamily="'Lato', system-ui, sans-serif" fontSize="6.4" fill="#4d5966" textAnchor="middle">
          <text x="234" y="100.5">Group A</text>
          <text x="268" y="100.5">Group B</text>
          <text x="286" y="51" textAnchor="end" fill="#1e9a55">
            goal
          </text>
        </g>
      </g>
      <circle cx="250" cy="24" r="4" fill="#2f6fd6" />

      {/* Sticky note */}
      <g transform="rotate(3 240 134)">
        <rect x="212" y="116" width="58" height="40" fill="#f7e27a" />
        <g fontFamily="'Caveat', cursive" fontSize="10.5" fill="#3a3214">
          <text x="218" y="132">Review on</text>
          <text x="218" y="146">Friday</text>
        </g>
      </g>
    </g>
  );
}
