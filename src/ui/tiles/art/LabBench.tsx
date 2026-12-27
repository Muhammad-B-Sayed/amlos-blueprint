import type { TileArtProps } from '../types';

/**
 * Lab bench: the bench camera's wide view of the chemistry demo bench. A burette on a
 * stand drips into a flask on a stirrer, a small pH meter sits behind, reagent bottles
 * and a wash bottle stand to the sides. Made-up labels only.
 */
export function LabBenchArt({ id, subject }: TileArtProps) {
  if (subject === 'neutral') return <PlainBench id={id} />;
  return (
    <g>
      <defs>
        <pattern id={id('tiles')} width="20" height="20" patternUnits="userSpaceOnUse">
          <rect width="20" height="20" fill="#e2e7ea" />
          <path d="M0 0.5 H20 M0.5 0 V20" stroke="#c3cbd1" strokeWidth="1" />
        </pattern>
        <linearGradient id={id('bench-top')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#424a52" />
          <stop offset="100%" stopColor="#22282e" />
        </linearGradient>
        <radialGradient id={id('task-lamp')} cx="50%" cy="30%" r="62%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id('glass')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.55" />
          <stop offset="35%" stopColor="#ffffff" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.4" />
        </linearGradient>
        <linearGradient id={id('amber')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#6b3a10" />
          <stop offset="45%" stopColor="#a8621f" />
          <stop offset="100%" stopColor="#5a300c" />
        </linearGradient>
        <filter id={id('soft')} x="-20%" y="-50%" width="140%" height="200%">
          <feGaussianBlur stdDeviation="2.6" />
        </filter>
      </defs>

      {/* Tiled wall, splash rail, resin bench top */}
      <rect width="320" height="96" fill={`url(#${id('tiles')})`} />
      <rect y="92" width="320" height="6" fill="#98a2ab" />
      <rect y="98" width="320" height="82" fill={`url(#${id('bench-top')})`} />
      <rect width="320" height="180" fill={`url(#${id('task-lamp')})`} />

      {/* Shadows */}
      <g fill="#000000" fillOpacity="0.45" filter={`url(#${id('soft')})`}>
        <ellipse cx="86" cy="132" rx="34" ry="5" />
        <ellipse cx="298" cy="152" rx="18" ry="4" />
        <ellipse cx="170" cy="150" rx="46" ry="6" />
        <ellipse cx="252" cy="140" rx="34" ry="5" />
      </g>

      {/* Small pH meter at the back left, probe lead to the flask */}
      <rect x="60" y="100" width="52" height="32" rx="4" fill="#e8ecef" stroke="#9aa5b0" strokeWidth="0.8" />
      <rect x="66" y="105" width="40" height="15" rx="1.5" fill="#b8c9a6" stroke="#2f363d" strokeWidth="1.5" />
      <text x="99" y="117" fontFamily="'Lato', system-ui, sans-serif" fontSize="10" fontWeight="700" fill="#1e2a1a" textAnchor="end">
        6.84
      </text>
      <path d="M112 112 C130 110, 146 92, 160 112" fill="none" stroke="#1c2126" strokeWidth="1.4" />

      {/* Retort stand, clamp and burette */}
      <rect x="128" y="146" width="50" height="7" rx="2" fill="#4f5861" />
      <rect x="132" y="8" width="4" height="140" fill="#a9b2bb" />
      <rect x="132" y="40" width="44" height="4" rx="1.5" fill="#7d8791" />
      <rect x="170" y="10" width="8" height="98" rx="2" fill="#f6f9fb" fillOpacity="0.5" stroke="#a4b1bc" strokeWidth="0.8" />
      <rect x="171" y="34" width="6" height="73" fill="#cfe6f3" fillOpacity="0.75" />
      <g stroke="#6f7c88" strokeWidth="0.6">
        <path d="M170 20 H174 M170 30 H174 M170 40 H174 M170 50 H174 M170 60 H174 M170 70 H174 M170 80 H174 M170 90 H174 M170 100 H174" />
      </g>
      <rect x="166" y="108" width="16" height="5" rx="1.5" fill="#2f7fd6" />
      <path d="M172.5 113 L172.5 120 L175.5 120 L175.5 113 Z" fill="#dce8ef" stroke="#9aa7b2" strokeWidth="0.6" />
      <ellipse cx="174" cy="124" rx="1.3" ry="1.8" fill="#bfe0f3" className="sim-anim-drip" />

      {/* Stirrer and conical flask with indicator colour */}
      <rect x="140" y="140" width="68" height="12" rx="3" fill="#dfe4e8" stroke="#a6b0b9" strokeWidth="0.8" />
      <circle cx="200" cy="146" r="2.2" fill="#4ad07a" className="sim-anim-led" />
      <path d="M166 104 L182 104 L182 116 L200 138 Q202 141 198 141 L150 141 Q146 141 148 138 L166 116 Z" fill="none" stroke="#c5d0d8" strokeWidth="1.2" />
      <path d="M157 127 L191 127 L199 138 Q201 140 197 140 L151 140 Q147 140 149 138 Z" fill="#ee9ec0" fillOpacity="0.9" />
      <path d="M166 104 L182 104 L182 116 L200 138 Q202 141 198 141 L150 141 Q146 141 148 138 L166 116 Z" fill={`url(#${id('glass')})`} />
      <rect x="157" y="104" width="2" height="34" fill="#e9eef2" transform="rotate(14 158 120)" />

      {/* Reagent bottles: amber base, clear acid */}
      <rect x="226" y="94" width="24" height="44" rx="4" fill={`url(#${id('amber')})`} />
      <rect x="231" y="86" width="14" height="10" rx="1.5" fill="#2b2f33" />
      <rect x="228" y="108" width="20" height="16" fill="#f6f3e8" />
      <g fontFamily="'Lato', system-ui, sans-serif" fontWeight="700" textAnchor="middle" fill="#2a2a2a">
        <text x="238" y="115" fontSize="5.4">
          NaOH
        </text>
        <text x="238" y="121.5" fontSize="4.6">
          0.1 M
        </text>
      </g>
      <rect x="256" y="100" width="20" height="38" rx="3" fill="#e9f1f6" fillOpacity="0.75" stroke="#a4b1bc" strokeWidth="0.8" />
      <rect x="260" y="93" width="12" height="8" rx="1.5" fill="#3b6fb6" />
      <rect x="258" y="112" width="16" height="13" fill="#ffffff" />
      <text x="266" y="120.5" fontFamily="'Lato', system-ui, sans-serif" fontSize="5.4" fontWeight="700" fill="#2a2a2a" textAnchor="middle">
        HCl
      </text>

      {/* Wash bottle and goggles in the foreground */}
      <path d="M282 120 Q282 110 292 110 L304 110 Q314 110 314 120 L314 148 Q314 152 310 152 L286 152 Q282 152 282 148 Z" fill="#f1f4f6" fillOpacity="0.9" stroke="#b7c1ca" strokeWidth="0.8" />
      <path d="M298 110 L298 100 L284 92" fill="none" stroke="#e0e6ea" strokeWidth="2.2" strokeLinecap="round" />
      <g transform="translate(206 158)">
        <rect x="0" y="0" width="22" height="11" rx="5" fill="#9fd3e8" fillOpacity="0.6" stroke="#4d5a66" strokeWidth="1" />
        <rect x="24" y="0" width="22" height="11" rx="5" fill="#9fd3e8" fillOpacity="0.6" stroke="#4d5a66" strokeWidth="1" />
        <path d="M22 5 H24" stroke="#4d5a66" strokeWidth="1.4" />
      </g>
    </g>
  );
}

/**
 * Plain work bench for any room: a wide view of a work table under a desk lamp. A cutting mat
 * holds a small part, screws and two hand tools; a closed carry case sits to the right and a
 * pegboard of tools hangs on the wall. No glassware, no labels.
 */
function PlainBench({ id }: Pick<TileArtProps, 'id'>) {
  return (
    <g>
      <defs>
        <linearGradient id={id('wall')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#d9dcd6" />
          <stop offset="100%" stopColor="#c6cac4" />
        </linearGradient>
        <pattern id={id('peg')} width="8" height="8" patternUnits="userSpaceOnUse">
          <rect width="8" height="8" fill="#c9ad86" />
          <circle cx="4" cy="4" r="1" fill="#8d7556" />
        </pattern>
        <linearGradient id={id('top')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#b48f67" />
          <stop offset="100%" stopColor="#7f6143" />
        </linearGradient>
        <linearGradient id={id('mat')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3f7064" />
          <stop offset="100%" stopColor="#2c544a" />
        </linearGradient>
        <linearGradient id={id('case')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4d5b6b" />
          <stop offset="100%" stopColor="#2b3540" />
        </linearGradient>
        <linearGradient id={id('steel')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e4e9ed" />
          <stop offset="100%" stopColor="#98a3ad" />
        </linearGradient>
        <linearGradient id={id('beam')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff6dc" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#fff6dc" stopOpacity="0.04" />
        </linearGradient>
        <radialGradient id={id('pool')} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fff3d0" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#fff3d0" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id('room-light')} cx="45%" cy="30%" r="65%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <filter id={id('soft')} x="-20%" y="-50%" width="140%" height="200%">
          <feGaussianBlur stdDeviation="2.6" />
        </filter>
      </defs>

      {/* Painted wall, pegboard, back rail and wooden bench top */}
      <rect width="320" height="96" fill={`url(#${id('wall')})`} />
      <rect x="150" y="10" width="150" height="74" rx="2" fill={`url(#${id('peg')})`} stroke="#9c8463" strokeWidth="1" />
      <rect y="92" width="320" height="6" fill="#8d9296" />
      <rect y="98" width="320" height="82" fill={`url(#${id('top')})`} />
      <path d="M0 112 H320 M0 131 H320 M0 156 H320" stroke="#6d5238" strokeOpacity="0.28" strokeWidth="0.8" />

      {/* Tools hanging on the pegboard */}
      <g fill="#000000" fillOpacity="0.18" transform="translate(2 2)">
        <rect x="170" y="22" width="5" height="44" rx="2" />
        <rect x="196" y="20" width="6" height="40" rx="2" />
        <rect x="232" y="24" width="4" height="36" rx="1.5" />
        <rect x="262" y="22" width="22" height="30" rx="3" />
      </g>
      <rect x="170" y="22" width="5" height="44" rx="2" fill={`url(#${id('steel')})`} />
      <circle cx="172.5" cy="22" r="5" fill="none" stroke="#a7b1ba" strokeWidth="3" />
      <rect x="196" y="38" width="6" height="22" rx="2.5" fill="#d0662f" />
      <rect x="198" y="18" width="2" height="21" fill="#b9c2ca" />
      <path d="M218 20 L222 44 Q222 58 228 60 M230 20 L226 44 Q226 58 220 60" fill="none" stroke="#2f3a44" strokeWidth="2.4" strokeLinecap="round" />
      <rect x="232" y="24" width="4" height="36" rx="1.5" fill="#e8b23a" />
      <rect x="262" y="22" width="22" height="30" rx="3" fill="#5a6b7c" />
      <rect x="265" y="25" width="16" height="12" rx="1.5" fill="#435260" />
      <rect x="250" y="62" width="40" height="6" rx="2" fill="#7d8a96" />

      {/* Ambient room light */}
      <rect width="320" height="180" fill={`url(#${id('room-light')})`} />

      {/* Cutting mat in perspective */}
      <path d="M96 118 L238 118 L262 172 L70 172 Z" fill={`url(#${id('mat')})`} />
      <g stroke="#9fd0bf" strokeOpacity="0.28" strokeWidth="0.6">
        <path d="M91 130 H243 M85 143 H249 M78 157 H255" />
        <path d="M120 118 L102 172 M143 118 L134 172 M167 118 L166 172 M191 118 L198 172 M214 118 L230 172" />
      </g>

      {/* Shadows */}
      <g fill="#000000" fillOpacity="0.42" filter={`url(#${id('soft')})`}>
        <ellipse cx="56" cy="152" rx="26" ry="5" />
        <ellipse cx="282" cy="150" rx="34" ry="5" />
        <ellipse cx="168" cy="146" rx="20" ry="4" />
        <ellipse cx="212" cy="160" rx="26" ry="3" />
        <ellipse cx="122" cy="160" rx="22" ry="3" />
      </g>

      {/* Light falling from the lamp onto the mat */}
      <path d="M78 46 L104 40 L214 150 L118 160 Z" fill={`url(#${id('beam')})`} />
      <ellipse cx="164" cy="148" rx="58" ry="14" fill={`url(#${id('pool')})`} />

      {/* Closed carry case at the right */}
      <path d="M268 104 Q268 96 276 96 L292 96 Q300 96 300 104" fill="none" stroke="#202830" strokeWidth="3.4" />
      <rect x="250" y="102" width="66" height="48" rx="5" fill={`url(#${id('case')})`} />
      <rect x="250" y="116" width="66" height="3" fill="#1f272f" />
      <rect x="252" y="104" width="62" height="3" rx="1.5" fill="#ffffff" fillOpacity="0.12" />
      <rect x="262" y="113" width="8" height="9" rx="1.2" fill={`url(#${id('steel')})`} />
      <rect x="296" y="113" width="8" height="9" rx="1.2" fill={`url(#${id('steel')})`} />

      {/* Desk lamp clamped at the back left */}
      <ellipse cx="56" cy="150" rx="20" ry="5" fill="#2c3238" />
      <rect x="40" y="143" width="32" height="7" rx="3" fill="#3a434b" />
      <path d="M56 144 L44 86 L84 50" fill="none" stroke="#4a545d" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="44" cy="86" r="3.6" fill="#2f363d" />
      <path d="M72 40 L98 32 L108 52 Q96 60 80 58 Z" fill="#3d6e8f" />
      <path d="M80 58 Q96 60 108 52 L104 46 Q94 52 82 52 Z" fill="#fff4cf" className="sim-anim-led" />

      {/* Small boxy part with screw holes on the mat */}
      <path d="M150 128 L180 128 L188 134 L158 134 Z" fill="#c4ccd3" />
      <rect x="158" y="134" width="30" height="12" fill="#8f9aa4" />
      <path d="M150 128 L158 134 L158 146 L150 140 Z" fill="#6f7a84" />
      <circle cx="164" cy="131" r="1.2" fill="#4a535c" />
      <circle cx="175" cy="131" r="1.2" fill="#4a535c" />
      <rect x="162" y="137" width="10" height="2" rx="1" fill="#4ad07a" fillOpacity="0.85" />

      {/* Loose screws and a small parts dish */}
      <ellipse cx="216" cy="130" rx="14" ry="4.5" fill="#d7dde2" stroke="#9aa5b0" strokeWidth="0.8" />
      <ellipse cx="216" cy="129.5" rx="11" ry="3.2" fill="#b8c1c9" />
      <g fill="#6b7680">
        <circle cx="211" cy="129" r="1.3" />
        <circle cx="216" cy="130" r="1.3" />
        <circle cx="221" cy="128.6" r="1.3" />
        <circle cx="138" cy="150" r="1.4" />
        <circle cx="144" cy="153" r="1.4" />
      </g>

      {/* Screwdriver and pliers lying on the mat */}
      <g transform="rotate(-8 110 156)">
        <rect x="92" y="152" width="22" height="7" rx="3" fill="#d0662f" />
        <rect x="95" y="152.6" width="16" height="1.6" rx="0.8" fill="#ffffff" fillOpacity="0.3" />
        <rect x="114" y="154.6" width="24" height="1.8" fill={`url(#${id('steel')})`} />
      </g>
      <g transform="rotate(12 210 160)">
        <path d="M188 158 Q200 154 212 158 L232 157 L232 160 L212 160 Q200 163 188 161 Z" fill="#2f3a44" />
        <path d="M188 164 Q200 168 212 162 L232 163 L232 166 L212 164 Q200 170 188 167 Z" fill="#2f3a44" />
        <path d="M212 158 L226 160 L212 164 Z" fill={`url(#${id('steel')})`} />
      </g>
    </g>
  );
}
