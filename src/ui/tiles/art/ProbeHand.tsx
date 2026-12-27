import type { TileArtProps } from '../types';

/**
 * Probe hand: Camera B tight crop on a gloved hand rocking a curvilinear
 * ultrasound probe slowly over a blue-teal silicone practice model on a draped exam bed.
 * Motion uses the same 5.6s cycle as ScanImage so both tiles stay in step.
 */
export function ProbeHandArt({ id }: TileArtProps) {
  return (
    <g>
      <defs>
        <linearGradient id={id('bg-wall')} x1="0" y1="0" x2="0.2" y2="1">
          <stop offset="0%" stopColor="#d5dfe6" />
          <stop offset="55%" stopColor="#bcc9d2" />
          <stop offset="100%" stopColor="#9aa9b4" />
        </linearGradient>
        <radialGradient id={id('overhead-light')} cx="48%" cy="6%" r="72%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.55" />
          <stop offset="55%" stopColor="#eef5fa" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#7a8c99" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id('sheet')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e8edf1" />
          <stop offset="45%" stopColor="#cfd7de" />
          <stop offset="100%" stopColor="#aeb9c2" />
        </linearGradient>
        <linearGradient id={id('tray')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#dde3e8" />
          <stop offset="100%" stopColor="#9aa4ae" />
        </linearGradient>
        <linearGradient id={id('gel-block')} x1="0.1" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#9cd0e0" />
          <stop offset="32%" stopColor="#6ea8bd" />
          <stop offset="76%" stopColor="#467c94" />
          <stop offset="100%" stopColor="#325d73" />
        </linearGradient>
        <radialGradient id={id('gel-subsurface')} cx="50%" cy="22%" r="58%">
          <stop offset="0%" stopColor="#d8f4ff" stopOpacity="0.55" />
          <stop offset="55%" stopColor="#7ec3d9" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#1e4254" stopOpacity="0.25" />
        </radialGradient>
        <linearGradient id={id('probe-body')} x1="0" y1="0" x2="1" y2="0.1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="35%" stopColor="#eef2f6" />
          <stop offset="78%" stopColor="#c5ced8" />
          <stop offset="100%" stopColor="#9aa5b2" />
        </linearGradient>
        <linearGradient id={id('probe-lens')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#5c6570" />
          <stop offset="45%" stopColor="#7c8794" />
          <stop offset="100%" stopColor="#3c434c" />
        </linearGradient>
        <linearGradient id={id('glove')} x1="0" y1="0" x2="1" y2="0.7">
          <stop offset="0%" stopColor="#5d9ef2" />
          <stop offset="48%" stopColor="#3978d1" />
          <stop offset="100%" stopColor="#23539d" />
        </linearGradient>
        <linearGradient id={id('glove-finger')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#6ba8f7" />
          <stop offset="55%" stopColor="#3d7dd6" />
          <stop offset="100%" stopColor="#25549c" />
        </linearGradient>
        <linearGradient id={id('sleeve')} x1="0" y1="0" x2="0.2" y2="1">
          <stop offset="0%" stopColor="#f5f8fb" />
          <stop offset="65%" stopColor="#dde4ec" />
          <stop offset="100%" stopColor="#b5c0cc" />
        </linearGradient>
        <filter id={id('soft-sh')} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3.5" />
        </filter>
      </defs>

      {/* Out-of-focus lit clinical room background */}
      <rect width="320" height="180" fill={`url(#${id('bg-wall')})`} />
      <rect x="0" y="0" width="320" height="122" fill={`url(#${id('overhead-light')})`} />
      {/* Subtle blurred wall rail & equipment hint in background for camera depth */}
      <rect x="0" y="42" width="320" height="5" fill="#9fb0bc" fillOpacity="0.4" />
      <rect x="18" y="18" width="58" height="44" rx="4" fill="#a8b7c3" fillOpacity="0.32" />
      <rect x="252" y="14" width="56" height="54" rx="5" fill="#8999a6" fillOpacity="0.26" />

      {/* Exam bed draped clinical sheet */}
      <path d="M0 118 Q160 110 320 119 L320 180 L0 180 Z" fill={`url(#${id('sheet')})`} />
      {/* Soft linen fold shadows */}
      <path d="M0 134 Q90 128 158 136 T320 132" fill="none" stroke="#9aa7b3" strokeOpacity="0.45" strokeWidth="2.5" />
      <path d="M0 158 Q112 152 214 162 T320 156" fill="none" stroke="#ffffff" strokeOpacity="0.42" strokeWidth="2" />

      {/* Practice model (abdominal ultrasound phantom) centered in middle 70% */}
      <g>
        {/* Grounded bed shadow */}
        <ellipse cx="160" cy="151" rx="95" ry="12" fill="#233240" fillOpacity="0.34" filter={`url(#${id('soft-sh')})`} />
        {/* Molded acrylic phantom housing base */}
        <path
          d="M72 132 L248 132 L244 148 Q242 153 236 153 L84 153 Q78 153 76 148 Z"
          fill={`url(#${id('tray')})`}
          stroke="#8895a1"
          strokeWidth="0.8"
        />
        <rect x="74" y="130" width="172" height="6" rx="3" fill="#eef3f7" />

        {/* Translucent blue-teal silicone tissue dome */}
        <path
          d="M80 131 Q82 100 106 96 L214 96 Q238 100 240 131 Z"
          fill={`url(#${id('gel-block')})`}
        />
        <path
          d="M80 131 Q82 100 106 96 L214 96 Q238 100 240 131 Z"
          fill={`url(#${id('gel-subsurface')})`}
        />
        {/* Subtle internal phantom target hints visible through silicone */}
        <ellipse cx="152" cy="118" rx="18" ry="6" fill="#1e4459" fillOpacity="0.24" />
        <circle cx="192" cy="114" r="5" fill="#1b3e52" fillOpacity="0.2" />
        {/* Specular overhead highlight along dome ridge */}
        <path d="M98 102 Q160 97 222 102" fill="none" stroke="#e4f8ff" strokeOpacity="0.52" strokeWidth="4" strokeLinecap="round" />
        <path d="M110 106 Q160 102 210 106" fill="none" stroke="#ffffff" strokeOpacity="0.22" strokeWidth="1.5" strokeLinecap="round" />

        {/* Acoustic contact shadow & glistening ultrasound gel bead tracking the probe */}
        <g className="sim-anim-probe-shadow">
          <ellipse cx="160" cy="105" rx="32" ry="6.5" fill="#143242" fillOpacity="0.34" filter={`url(#${id('soft-sh')})`} />
          <ellipse cx="160" cy="103" rx="22" ry="4.5" fill="#d9f4ff" fillOpacity="0.52" />
          <ellipse cx="155" cy="102" rx="11" ry="2" fill="#ffffff" fillOpacity="0.65" />
        </g>
      </g>

      {/* Probe, cable, gloved hand, and lab coat sleeve pivoting around contact point (160, 102) */}
      <g transform="translate(160 102)">
        <g className="sim-anim-probe">
          <g transform="translate(-160 -102)">
            {/* Flexible transducer cable curving up toward console */}
            <path
              d="M161 36 C162 12, 192 -10, 260 -18"
              fill="none"
              stroke="#242a32"
              strokeWidth="6.5"
              strokeLinecap="round"
            />
            <path
              d="M161 36 C162 12, 192 -10, 260 -18"
              fill="none"
              stroke="#515c69"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeOpacity="0.55"
            />

            {/* Lab coat sleeve & blue scrub cuff entering from upper-right */}
            <path
              d="M204 42 C242 24, 286 14, 332 10 L332 74 C290 74, 246 84, 208 98 Z"
              fill={`url(#${id('sleeve')})`}
            />
            <path
              d="M214 54 C252 38, 288 30, 326 26"
              fill="none"
              stroke="#b4c0cd"
              strokeOpacity="0.55"
              strokeWidth="2.5"
            />
            {/* Nitrile glove wrist & palm backing */}
            <path
              d="M137 63 Q139 49 153 46 L177 40 C198 34 214 41 231 34 L247 29 Q255 50 254 76 L226 79 C211 81 206 91 190 90 L171 86Z"
              fill={`url(#${id('glove')})`}
            />
            {/* Subtle wrist fold shadow */}
            <path d="M236 33 Q242 54 244 76" fill="none" stroke="#183d78" strokeOpacity="0.38" strokeWidth="2.2" />

            {/* Strain-relief boot at top of probe */}
            <path d="M154 29 L168 29 L170 40 L152 40 Z" fill="#353d47" />
            <path d="M155 33 H167 M155 37 H167" stroke="#5b6673" strokeWidth="1" />

            {/* Curvilinear ultrasound transducer barrel */}
            <path
              d="M148 40 Q160 37 172 40 L176 84 L182 94 Q160 105 138 94 L144 84 Z"
              fill={`url(#${id('probe-body')})`}
              stroke="#a8b4c0"
              strokeWidth="0.9"
            />
            {/* Probe orientation marker ridge on left ("Marker toward the head") */}
            <rect x="142.5" y="75" width="3.5" height="9" rx="1.5" fill="#2d6bff" />
            {/* Ergonomic grip seam */}
            <path d="M145 83 Q160 87 175 83" fill="none" stroke="#9eaab6" strokeWidth="1" />
            {/* Curvilinear acoustic lens array seated on the phantom */}
            <path
              d="M140 93 Q160 104 180 93 L178 99 Q160 108 142 99 Z"
              fill={`url(#${id('probe-lens')})`}
            />

            {/* Articulated gloved thumb bracing left side of probe */}
            <path
              d="M144 50 Q130 54 131 61 Q131 67 138 67 L153 67 C163 67 162 57 154 56 L142 56Z"
              fill={`url(#${id('glove-finger')})`}
              stroke="#1f4c91"
              strokeOpacity="0.35"
              strokeWidth="0.8"
            />

            {/* Four articulated gloved fingers gripping the probe barrel */}
            <g stroke="#1d498d" strokeOpacity="0.38" strokeWidth="0.8">
              <path d="M203 46 Q195 40 188 40 L169 41 C159 42 160 53 169 53 L190 52 Q197 53 204 57" fill={`url(#${id('glove-finger')})`} />
              <path d="M207 57 Q198 51 190 52 L166 53 C156 54 157 65 167 65 L192 64 Q201 65 206 68" fill={`url(#${id('glove-finger')})`} />
              <path d="M205 68 Q199 63 191 64 L169 65 C160 66 161 76 170 76 L193 75 Q200 76 202 78" fill={`url(#${id('glove-finger')})`} />
              <path d="M200 78 Q196 74 189 75 L173 76 C165 77 167 86 175 86 L191 87 Q196 87 199 84" fill={`url(#${id('glove-finger')})`} />
            </g>
            <path d="M181 44 l1 3 M180 56 l1 3 M183 68 l1 3 M185 79 l1 2" stroke="#204e96" strokeWidth=".9" opacity=".35" />
          </g>
        </g>
      </g>
    </g>
  );
}
