import type { TileArtProps } from '../types';

/**
 * Lecturer: University classroom camera framing a lecturer
 * standing behind a wooden lectern in a warm, softly lit lecture hall.
 */
export function LecturerArt({ id }: TileArtProps) {
  return (
    <g>
      <defs>
        <linearGradient id={id('hall-wall')} x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0%" stopColor="#cfc7bc" />
          <stop offset="58%" stopColor="#b0a698" />
          <stop offset="100%" stopColor="#857b6f" />
        </linearGradient>
        <radialGradient id={id('hall-spot')} cx="50%" cy="12%" r="74%">
          <stop offset="0%" stopColor="#fff6e6" stopOpacity="0.46" />
          <stop offset="55%" stopColor="#f5ead8" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id('wood-slat')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#7a5b3e" />
          <stop offset="50%" stopColor="#94714f" />
          <stop offset="100%" stopColor="#654930" />
        </linearGradient>
        <linearGradient id={id('lectern')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#9a724d" />
          <stop offset="40%" stopColor="#7b5838" />
          <stop offset="100%" stopColor="#563c24" />
        </linearGradient>
        <linearGradient id={id('jacket')} x1="0.1" y1="0" x2="0.9" y2="1">
          <stop offset="0%" stopColor="#465261" />
          <stop offset="55%" stopColor="#313b47" />
          <stop offset="100%" stopColor="#1e252e" />
        </linearGradient>
        <linearGradient id={id('skin-head')} x1="0.2" y1="0.1" x2="0.88" y2="0.95">
          <stop offset="0%" stopColor="#dfc0a4" />
          <stop offset="58%" stopColor="#c7a080" />
          <stop offset="100%" stopColor="#a37a5b" />
        </linearGradient>
        <filter id={id('depth-blur')} x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation="2.4" />
        </filter>
      </defs>

      {/* Warm lecture hall wall & overhead spotlight wash */}
      <rect width="320" height="180" fill={`url(#${id('hall-wall')})`} />
      <rect width="320" height="180" fill={`url(#${id('hall-spot')})`} />

      {/* Out-of-focus lecture hall acoustic paneling & slate board behind lecturer */}
      <g filter={`url(#${id('depth-blur')})`} opacity="0.78">
        {/* Left warm acoustic wood slats */}
        <rect x="0" y="0" width="52" height="180" fill={`url(#${id('wood-slat')})`} />
        <g stroke="#4b3522" strokeOpacity="0.45" strokeWidth="2">
          <line x1="12" y1="0" x2="12" y2="180" />
          <line x1="24" y1="0" x2="24" y2="180" />
          <line x1="36" y1="0" x2="36" y2="180" />
        </g>
        {/* Softly blurred green-slate classroom board behind */}
        <rect x="64" y="24" width="192" height="84" rx="2" fill="#23372e" stroke="#6d563f" strokeWidth="4" />
        <path d="M84 52 H136 M84 64 H120 M196 56 Q216 42 234 62" fill="none" stroke="#dbe7df" strokeOpacity="0.24" strokeWidth="2.2" />
        {/* Right blurred projection screen edge */}
        <rect x="272" y="16" width="48" height="96" fill="#ebeef0" fillOpacity="0.65" />
      </g>

      {/* Lecturer figure (middle 70%: x 104..216, y 34..144) */}
      <g transform="translate(160 140)">
        <g className="sim-anim-breathe">
          <g transform="translate(-160 -140)">
            {/* Blazer shoulders & torso */}
            <path d="M104 148 C108 112, 126 102, 160 102 C194 102, 212 112, 216 148 Z" fill={`url(#${id('jacket')})`} />
            {/* Crisp collared shirt & blazer lapels */}
            <polygon points="146,102 160,132 174,102" fill="#edf1f5" />
            <path d="M142 103 L156 132 L147 136 L136 112 Z" fill="#3a4554" />
            <path d="M178 103 L164 132 L173 136 L184 112 Z" fill="#262f3a" />
            {/* Neck & chin shadow */}
            <rect x="150" y="84" width="20" height="22" rx="7" fill="#b78e6e" />
            <ellipse cx="160" cy="94" rx="11" ry="5.5" fill="#77533b" fillOpacity="0.28" />
            {/* Sculpted head */}
            <ellipse cx="160" cy="68" rx="21" ry="25" fill={`url(#${id('skin-head')})`} />
            <g stroke="#49372e" strokeLinecap="round" fill="none">
              <path d="M147 64 Q151 62 155 64 M165 64 Q169 62 173 64 M156 81 Q160 83 164 81" strokeWidth="1.3" />
              <path d="M152 69 v.6 M168 69 v.6" strokeWidth="2.2" />
              <path d="M145 66 H157 Q158 74 152 74 Q145 74 145 66 M163 66 H175 Q175 74 168 74 Q162 74 163 66 M157 68 Q160 66 163 68" strokeWidth="1" />
            </g>
            {/* Sculpted short hair cap */}
            <path
              d="M139 65 C139 41, 149 37, 160 37 C171 37, 181 41, 181 65 Q178 59 175 48 Q167 55 149 51 Q143 52 139 65 Z"
              fill="#3d3834"
            />
          </g>
        </g>
      </g>

      {/* Wooden lecture lectern & gooseneck microphone in lower foreground */}
      <g>
        <path d="M92 138 L228 138 L236 180 L84 180 Z" fill={`url(#${id('lectern')})`} stroke="#4f3721" strokeWidth="1" />
        <polygon points="88,136 232,136 226,146 94,146" fill="#ad845d" />
        {/* Open lecture notes sheet resting on lectern */}
        <polygon points="134,136 188,136 194,144 128,144" fill="#f2f4f6" />
        <path d="M140 139 H178 M138 142 H172" stroke="#9aa4b0" strokeWidth="1" />
        {/* Slim gooseneck podium microphone */}
        <path d="M114 139 C112 126, 118 117, 129 115" fill="none" stroke="#1e2228" strokeWidth="2" strokeLinecap="round" />
        <ellipse cx="131" cy="115" rx="3.2" ry="2.2" fill="#2c323b" />
      </g>
    </g>
  );
}
