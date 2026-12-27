import type { TileArtProps } from '../types';

/**
 * Blackboard: Perspective-corrected classroom slate blackboard Source.
 * Deep slate-green chalkboard texture with faint erased chalk dust, handwritten
 * acid-base titration notes and a titration curve, and a see-through lecturer figure.
 */
export function BlackboardArt({ id, subject }: TileArtProps) {
  if (subject === 'neutral') return <PlainBlackboard id={id} />;
  return (
    <g>
      <defs>
        <linearGradient id={id('slate')} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0%" stopColor="#253b31" />
          <stop offset="52%" stopColor="#1c2f27" />
          <stop offset="100%" stopColor="#14231d" />
        </linearGradient>
        <radialGradient id={id('chalk-light')} cx="45%" cy="16%" r="65%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.11" />
          <stop offset="60%" stopColor="#d9ece2" stopOpacity="0.03" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id('wood-trim')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#8c6745" />
          <stop offset="55%" stopColor="#6e4e32" />
          <stop offset="100%" stopColor="#4f3721" />
        </linearGradient>
      </defs>

      {/* Slate chalkboard background & overhead fluorescent wash */}
      <rect width="320" height="180" fill={`url(#${id('slate')})`} />
      <rect width="320" height="180" fill={`url(#${id('chalk-light')})`} />

      {/* Subtle cloudy erased-chalk dust streaks */}
      <ellipse cx="118" cy="112" rx="64" ry="24" fill="#d9eae0" fillOpacity="0.045" />
      <ellipse cx="220" cy="64" rx="48" ry="18" fill="#d9eae0" fillOpacity="0.04" />

      {/* Top & bottom wooden chalk frame + tray with chalk sticks */}
      <rect x="0" y="0" width="320" height="6" fill={`url(#${id('wood-trim')})`} />
      <rect x="0" y="171" width="320" height="9" fill={`url(#${id('wood-trim')})`} />
      <rect x="116" y="168.5" width="18" height="2.8" rx="1" fill="#edf2ee" />
      <rect x="139" y="168.5" width="15" height="2.8" rx="1" fill="#f2df9b" />
      <rect x="164" y="165.5" width="24" height="5.8" rx="1" fill="#433830" stroke="#7d6c5d" strokeWidth="0.6" />

      {/* Chalk handwriting & titration curve inside middle 70% (x: 48..272, y: 27..153) */}
      <g fontFamily="'Caveat', cursive" fill="#eef4f0" fillOpacity="0.92">
        <text x="50" y="48" fontSize="20" fontWeight="600" fill="#f5e39e">Acid–base titration</text>
        <path d="M50 52 Q115 50 182 52" fill="none" stroke="#f5e39e" strokeOpacity="0.55" strokeWidth="1.3" strokeLinecap="round" />

        <text x="52" y="78" fontSize="14">HCl + NaOH → NaCl + H₂O</text>
        <text x="52" y="104" fontSize="16.5">pH = −log [H⁺]</text>
        <text x="52" y="130" fontSize="16">n = c × V</text>
        <text x="54" y="149" fontSize="12.5" fill="#bdd7c9">Endpoint: pH 7, pink stays</text>
      </g>

      {/* Chalk titration curve on the right half: pH against base added */}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M224 64 V138 H276" stroke="#c8dfd3" strokeOpacity="0.72" strokeWidth="1.3" />
        <path d="M224 101 H274" stroke="#f5e39e" strokeOpacity="0.5" strokeWidth="1.1" strokeDasharray="3 3" />
        <path d="M226 130 C236 128, 242 124, 246 114 C248 106, 248 96, 250 88 C254 78, 262 75, 274 74" stroke="#95e2ff" strokeWidth="2" />
        <circle cx="248" cy="101" r="2.6" stroke="#f2a6c8" strokeWidth="1.6" />
      </g>
      <g fontFamily="'Caveat', cursive" fontSize="12" fill="#c8dfd3">
        <text x="228" y="66">pH</text>
        <text x="236" y="150">mL NaOH</text>
        <text x="214" y="104" fill="#f5e39e">7</text>
      </g>

      {/* Subtle see-through lecturer silhouette in front of right board edge */}
      <g className="sim-anim-ghost" fill="#d9ece3" fillOpacity="0.14" stroke="#ffffff" strokeOpacity="0.14" strokeWidth="1">
        <path d="M188 182 C192 132, 210 120, 234 120 C258 120, 274 134, 278 182 Z" />
        <rect x="226" y="103" width="16" height="19" rx="6" />
        <ellipse cx="234" cy="87" rx="18" ry="22" />
      </g>
    </g>
  );
}

/**
 * The plain board for a room that is not one of the three ready ones: the same slate,
 * frame and lecturer, with session notes and a two-box sketch that fit any class.
 */
function PlainBlackboard({ id }: Pick<TileArtProps, 'id'>) {
  return (
    <g>
      <defs>
        <linearGradient id={id('slate')} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0%" stopColor="#253b31" />
          <stop offset="52%" stopColor="#1c2f27" />
          <stop offset="100%" stopColor="#14231d" />
        </linearGradient>
        <radialGradient id={id('chalk-light')} cx="45%" cy="16%" r="65%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.11" />
          <stop offset="60%" stopColor="#d9ece2" stopOpacity="0.03" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id('wood-trim')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#8c6745" />
          <stop offset="55%" stopColor="#6e4e32" />
          <stop offset="100%" stopColor="#4f3721" />
        </linearGradient>
      </defs>

      {/* Slate chalkboard background & overhead fluorescent wash */}
      <rect width="320" height="180" fill={`url(#${id('slate')})`} />
      <rect width="320" height="180" fill={`url(#${id('chalk-light')})`} />

      {/* Subtle cloudy erased-chalk dust streaks */}
      <ellipse cx="118" cy="112" rx="64" ry="24" fill="#d9eae0" fillOpacity="0.045" />
      <ellipse cx="220" cy="64" rx="48" ry="18" fill="#d9eae0" fillOpacity="0.04" />
      <path d="M150 150 Q190 144 236 152" fill="none" stroke="#d9eae0" strokeOpacity="0.05" strokeWidth="7" strokeLinecap="round" />

      {/* Top & bottom wooden chalk frame + tray with chalk sticks */}
      <rect x="0" y="0" width="320" height="6" fill={`url(#${id('wood-trim')})`} />
      <rect x="0" y="171" width="320" height="9" fill={`url(#${id('wood-trim')})`} />
      <rect x="116" y="168.5" width="18" height="2.8" rx="1" fill="#edf2ee" />
      <rect x="139" y="168.5" width="15" height="2.8" rx="1" fill="#f2df9b" />
      <rect x="164" y="165.5" width="24" height="5.8" rx="1" fill="#433830" stroke="#7d6c5d" strokeWidth="0.6" />

      {/* Session notes in chalk inside middle 70% (x: 48..272, y: 27..153) */}
      <g fontFamily="'Caveat', cursive" fill="#eef4f0" fillOpacity="0.92">
        <text x="50" y="48" fontSize="22" fontWeight="600" fill="#f5e39e">Today</text>
        <path d="M50 53 Q76 51 104 53" fill="none" stroke="#f5e39e" strokeOpacity="0.55" strokeWidth="1.3" strokeLinecap="round" />

        <text x="52" y="80" fontSize="15">1. Recap from last week</text>
        <text x="52" y="106" fontSize="15">2. New material</text>
        <text x="52" y="132" fontSize="15">3. Practice in pairs</text>
        <text x="54" y="151" fontSize="12.5" fill="#bdd7c9">Questions at the end</text>
      </g>
      {/* Chalk sketch on the right half: two boxes joined by an arrow */}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round" transform="translate(10 0)">
        <path d="M221 59 L265 58.4 L266 82 L220.6 82.6 Z" stroke="#eef4f0" strokeOpacity="0.85" strokeWidth="1.5" />
        <path d="M228 67 H256 M228 74 H248" stroke="#c8dfd3" strokeOpacity="0.5" strokeWidth="1.2" />
        <path d="M243 86 C244 96, 242 104, 243 113" stroke="#95e2ff" strokeWidth="1.8" />
        <path d="M237.5 107 L243 114 L248.5 107" stroke="#95e2ff" strokeWidth="1.8" />
        <path d="M220 118.4 L266.4 118 L265.6 141.6 L220.4 142 Z" stroke="#f5e39e" strokeOpacity="0.8" strokeWidth="1.5" />
        <path d="M228 126 H258 M228 133.5 H250" stroke="#c8dfd3" strokeOpacity="0.5" strokeWidth="1.2" />
      </g>

      {/* Subtle see-through lecturer silhouette in front of right board edge */}
      <g className="sim-anim-ghost" fill="#d9ece3" fillOpacity="0.14" stroke="#ffffff" strokeOpacity="0.14" strokeWidth="1">
        <path d="M188 182 C192 132, 210 120, 234 120 C258 120, 274 134, 278 182 Z" />
        <rect x="226" y="103" width="16" height="19" rx="6" />
        <ellipse cx="234" cy="87" rx="18" ry="22" />
      </g>
    </g>
  );
}
