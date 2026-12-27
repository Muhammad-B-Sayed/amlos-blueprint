import type { TileArtProps } from '../types';

/**
 * Trainer: Camera B head-and-shoulders framing in Briefing mode.
 * Lit clinical room with shallow-depth background and a simplified figure wearing clinical scrubs.
 */
export function TrainerArt({ id, animated, source, deckHint, subject }: TileArtProps) {
  if (subject === 'neutral') return <PlainTrainer id={id} animated={animated} source={source} deckHint={deckHint} />;
  return (
    <g>
      <defs>
        <linearGradient id={id('room-bg')} x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#d7dfe5" />
          <stop offset="55%" stopColor="#b9c5ce" />
          <stop offset="100%" stopColor="#94a3ae" />
        </linearGradient>
        <radialGradient id={id('key-light')} cx="26%" cy="18%" r="72%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.48" />
          <stop offset="52%" stopColor="#edf4f9" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#586978" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id('scrubs')} x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0%" stopColor="#3c7aa8" />
          <stop offset="48%" stopColor="#285b84" />
          <stop offset="100%" stopColor="#193d5b" />
        </linearGradient>
        <linearGradient id={id('skin-head')} x1="0.2" y1="0.1" x2="0.9" y2="0.95">
          <stop offset="0%" stopColor="#e2bd9f" />
          <stop offset="56%" stopColor="#cfa280" />
          <stop offset="100%" stopColor="#ad7e5d" />
        </linearGradient>
        <linearGradient id={id('skin-neck')} x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#b78868" />
          <stop offset="45%" stopColor="#c99b7a" />
          <stop offset="100%" stopColor="#a47556" />
        </linearGradient>
        <linearGradient id={id('hair')} x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#46382d" />
          <stop offset="55%" stopColor="#2a2018" />
          <stop offset="100%" stopColor="#1b140f" />
        </linearGradient>
        <filter id={id('bg-blur')} x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation="2.6" />
        </filter>
      </defs>

      {/* Lit clinical room wall with depth-of-field background */}
      <rect width="320" height="180" fill={`url(#${id('room-bg')})`} />
      <rect width="320" height="180" fill={`url(#${id('key-light')})`} />

      {/* Softly out-of-focus room architecture & clinical shelves behind trainer */}
      <g filter={`url(#${id('bg-blur')})`} opacity="0.72">
        <rect x="0" y="102" width="320" height="3" fill="#8b99a5" />
        {/* Left wall shelf & clinical supply boxes */}
        <rect x="14" y="54" width="76" height="6" rx="1" fill="#7d8d9a" />
        <rect x="24" y="30" width="18" height="24" rx="2" fill="#e2e8ed" />
        <rect x="46" y="36" width="24" height="18" rx="2" fill="#6b91ad" />
        {/* Right blurred whiteboard frame & vertical wall mullion */}
        <rect x="228" y="20" width="84" height="66" rx="2" fill="#eef2f5" stroke="#9aa8b4" strokeWidth="2" />
        <path d="M242 40 H288 M242 52 H276" stroke="#7d95ae" strokeWidth="2.5" strokeOpacity="0.45" />
        <rect x="214" y="0" width="6" height="180" fill="#99a8b5" fillOpacity="0.4" />
      </g>

      {/* Trainer figure (head & shoulders centered in middle 70%) */}
      <g transform="translate(160 156)">
        <g className="sim-anim-breathe">
          <g transform="translate(-160 -156)">
            {/* Subtle shadow cast onto back wall */}
            <ellipse cx="166" cy="144" rx="64" ry="38" fill="#445462" fillOpacity="0.16" filter={`url(#${id('bg-blur')})`} />

            {/* Clinical scrubs shoulders & torso */}
            <path
              d="M84 182 C88 134, 114 118, 160 118 C206 118, 232 134, 236 182 Z"
              fill={`url(#${id('scrubs')})`}
            />
            {/* Soft directional rim light on left shoulder */}
            <path
              d="M90 162 C96 132, 118 121, 146 119"
              fill="none"
              stroke="#76b2de"
              strokeOpacity="0.42"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            {/* Undershirt V-neck & crisp scrubs collar folds */}
            <polygon points="140,120 160,148 180,120" fill="#edf2f7" />
            <path d="M137 120 L160 152 L183 120" fill="none" stroke="#1b4363" strokeWidth="3.2" strokeLinejoin="round" />
            <path d="M139 120 L160 149 L181 120" fill="none" stroke="#4f8ebe" strokeOpacity="0.5" strokeWidth="1" />

            {/* Hospital ID badge clipped to pocket area */}
            <rect x="190" y="146" width="16" height="22" rx="2" fill="#f3f6f9" stroke="#b5c2ce" strokeWidth="0.7" />
            <rect x="193" y="149" width="10" height="4" rx="0.8" fill="#2d6bff" />
            <rect x="193" y="156" width="10" height="2" rx="0.5" fill="#9aa8b6" />
            <rect x="193" y="160" width="7" height="2" rx="0.5" fill="#b4c0cc" />

            {/* Neck with subtle chin shadow */}
            <path d="M149 93 H171 V111 Q171 116 175 119 Q160 132 145 119 Q149 116 149 111Z" fill={`url(#${id('skin-neck')})`} />
            <path d="M149 96 H171 V106 Q161 116 149 109Z" fill="#704127" opacity=".26" />

            <Portrait id={id} />
          </g>
        </g>
      </g>
    </g>
  );
}

/**
 * Plain trainer for a room that is not one of the three ready ones: the same head-and-shoulders
 * framing, a figure in a crew-neck sweater over a collared shirt, and a plain room
 * behind (daylight window, low cabinet with a plant, a blank board).
 */
function PlainTrainer({ id }: TileArtProps) {
  return (
    <g>
      <defs>
        <linearGradient id={id('room-bg')} x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#e2ddd5" />
          <stop offset="55%" stopColor="#c8c2b8" />
          <stop offset="100%" stopColor="#a49e94" />
        </linearGradient>
        <radialGradient id={id('key-light')} cx="22%" cy="20%" r="72%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.5" />
          <stop offset="52%" stopColor="#f6f2ec" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#5f5a52" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id('window')} x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0%" stopColor="#fbfdfe" />
          <stop offset="100%" stopColor="#cfe0ea" />
        </linearGradient>
        <linearGradient id={id('sweater')} x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0%" stopColor="#6b8a80" />
          <stop offset="48%" stopColor="#4c6a61" />
          <stop offset="100%" stopColor="#334a44" />
        </linearGradient>
        <linearGradient id={id('skin-head')} x1="0.2" y1="0.1" x2="0.9" y2="0.95">
          <stop offset="0%" stopColor="#e2bd9f" />
          <stop offset="56%" stopColor="#cfa280" />
          <stop offset="100%" stopColor="#ad7e5d" />
        </linearGradient>
        <linearGradient id={id('skin-neck')} x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#b78868" />
          <stop offset="45%" stopColor="#c99b7a" />
          <stop offset="100%" stopColor="#a47556" />
        </linearGradient>
        <linearGradient id={id('hair')} x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#46382d" />
          <stop offset="55%" stopColor="#2a2018" />
          <stop offset="100%" stopColor="#1b140f" />
        </linearGradient>
        <filter id={id('bg-blur')} x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation="2.6" />
        </filter>
      </defs>

      {/* Plain painted wall with depth-of-field background */}
      <rect width="320" height="180" fill={`url(#${id('room-bg')})`} />
      <rect width="320" height="180" fill={`url(#${id('key-light')})`} />

      {/* Softly out-of-focus room behind the trainer */}
      <g filter={`url(#${id('bg-blur')})`} opacity="0.78">
        {/* Daylight window on the left */}
        <rect x="8" y="10" width="80" height="84" rx="2" fill={`url(#${id('window')})`} stroke="#a8a196" strokeWidth="3" />
        <rect x="46" y="10" width="4" height="84" fill="#aaa398" />
        <rect x="8" y="50" width="80" height="3" fill="#aaa398" />
        {/* Low cabinet with a plant */}
        <rect x="0" y="108" width="96" height="72" fill="#9c8a74" />
        <rect x="0" y="104" width="100" height="6" rx="1" fill="#b19e86" />
        <rect x="58" y="88" width="16" height="16" rx="2" fill="#d9d3c9" />
        <ellipse cx="62" cy="76" rx="6" ry="14" fill="#5d8a58" transform="rotate(-18 62 76)" />
        <ellipse cx="71" cy="78" rx="6" ry="13" fill="#4f7a4c" transform="rotate(22 71 78)" />
        <ellipse cx="66" cy="72" rx="5" ry="15" fill="#6c9a63" />
        {/* Blank board on the right wall */}
        <rect x="230" y="22" width="84" height="64" rx="2" fill="#f4f3ef" stroke="#a49d92" strokeWidth="2" />
        <rect x="238" y="86" width="68" height="3" rx="1" fill="#a49d92" />
        <rect x="214" y="0" width="6" height="180" fill="#a39c91" fillOpacity="0.35" />
      </g>

      {/* Trainer figure (head & shoulders centered in middle 70%) */}
      <g transform="translate(160 156)">
        <g className="sim-anim-breathe">
          <g transform="translate(-160 -156)">
            {/* Subtle shadow cast onto back wall */}
            <ellipse cx="166" cy="144" rx="64" ry="38" fill="#4d473f" fillOpacity="0.16" filter={`url(#${id('bg-blur')})`} />

            {/* Crew-neck sweater shoulders & torso */}
            <path
              d="M84 182 C88 134, 114 118, 160 118 C206 118, 232 134, 236 182 Z"
              fill={`url(#${id('sweater')})`}
            />
            {/* Raglan sleeve seams */}
            <path d="M136 122 C124 136 116 158 112 182" fill="none" stroke="#2c403a" strokeOpacity="0.35" strokeWidth="1.4" />
            <path d="M184 122 C196 136 204 158 208 182" fill="none" stroke="#2c403a" strokeOpacity="0.35" strokeWidth="1.4" />
            {/* Soft directional rim light on left shoulder */}
            <path
              d="M90 162 C96 132, 118 121, 146 119"
              fill="none"
              stroke="#a9cbbf"
              strokeOpacity="0.4"
              strokeWidth="2.2"
              strokeLinecap="round"
            />

            {/* Neck with subtle chin shadow */}
            <path d="M149 93 H171 V111 Q171 116 175 119 Q160 132 145 119 Q149 116 149 111Z" fill={`url(#${id('skin-neck')})`} />
            <path d="M149 96 H171 V106 Q161 116 149 109Z" fill="#704127" opacity=".26" />

            {/* Ribbed crew neckline */}
            <path d="M137 120 Q160 136 183 120" fill="none" stroke="#3b544d" strokeWidth="6" strokeLinecap="round" />
            <path d="M138 118.5 Q160 133.5 182 118.5" fill="none" stroke="#7d9b91" strokeOpacity="0.5" strokeWidth="1" />
            {/* Shirt collar points over the neckline */}
            <path d="M146 116 L159.5 125 L151 133 Z" fill="#f1f3f4" stroke="#c4cacd" strokeWidth="0.7" strokeLinejoin="round" />
            <path d="M174 116 L160.5 125 L169 133 Z" fill="#e6eaec" stroke="#c4cacd" strokeWidth="0.7" strokeLinejoin="round" />

            <Portrait id={id} />
          </g>
        </g>
      </g>
    </g>
  );
}

// Same framing in the lab and general-purpose demos. Keep details readable in a small tile.
function Portrait({ id }: Pick<TileArtProps, 'id'>) {
  return (
    <g>
      <path d="M139 72 Q131 68 135 80 Q136 85 141 85 M181 72 Q189 68 185 80 Q184 85 179 85" fill="#bb8867" />
      <path d="M137 71 Q136 45 160 45 Q184 45 183 71 L181 88 C180 95 168 106 163 106 H157 C152 106 140 95 139 88Z" fill={`url(#${id('skin-head')})`} />
      <path d="M139 77 Q134 68 135 59 Q135 51 141 49 C143 39 161 34 176 41 Q181 44 185 43 L182 49 Q189 56 181 77 L179 63 Q176 60 174 54 Q165 61 146 57 L141 63Z" fill={`url(#${id('hair')})`} />
      <path d="M143 52 Q149 42 165 43 Q154 45 150 51Z" fill="#fff" opacity=".08" />
      <g fill="none" stroke="#5b3e30" strokeLinecap="round">
        <path d="M145 70 Q149 68 154 70 M166 70 Q171 68 175 70" strokeWidth="1.55" />
        <path d="M150 76 v1 M170 76 v1" strokeWidth="2.5" />
        <path d="M160 78 l-1.5 6 3 0.5" strokeWidth="1.15" opacity=".4" />
        <path d="M155 91 Q160 94 165 91" strokeWidth="1.45" opacity=".78" />
      </g>
    </g>
  );
}
