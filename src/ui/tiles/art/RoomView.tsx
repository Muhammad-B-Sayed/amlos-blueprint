import type { TileArtProps } from '../types';

/**
 * Room view: Camera A mounted high on the rear wall (9 ft high) looking across
 * the ultrasound skills lab. Shows the far whiteboard, centered exam bed with
 * practice model, ultrasound console, faceless trainer figure, and Camera B on
 * the left wall. Trimmed so the corridor door Keep-out area stays out of frame.
 */
export function RoomViewArt({ id, animated, source, deckHint, subject }: TileArtProps) {
  if (subject === 'neutral') return <PlainRoomView id={id} animated={animated} source={source} deckHint={deckHint} />;
  return (
    <g>
      <defs>
        <linearGradient id={id('ceiling')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#cfd7de" />
          <stop offset="100%" stopColor="#dfe5ea" />
        </linearGradient>
        <linearGradient id={id('front-wall')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#eaedf0" />
          <stop offset="65%" stopColor="#dce2e7" />
          <stop offset="100%" stopColor="#c9d1d8" />
        </linearGradient>
        <linearGradient id={id('left-wall')} x1="0" y1="0" x2="1" y2="0.2">
          <stop offset="0%" stopColor="#bac3cc" />
          <stop offset="100%" stopColor="#d4dce2" />
        </linearGradient>
        <linearGradient id={id('right-wall')} x1="0" y1="0" x2="1" y2="0.2">
          <stop offset="0%" stopColor="#cfd7de" />
          <stop offset="100%" stopColor="#b0bac4" />
        </linearGradient>
        <linearGradient id={id('floor')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#b9ac9b" />
          <stop offset="55%" stopColor="#a79884" />
          <stop offset="100%" stopColor="#8d7e6c" />
        </linearGradient>
        <radialGradient id={id('light-pool')} cx="50%" cy="18%" r="62%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.42" />
          <stop offset="55%" stopColor="#f5f8fa" stopOpacity="0.1" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id('bed-sheet')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f7f9fb" />
          <stop offset="100%" stopColor="#dde4eb" />
        </linearGradient>
        <linearGradient id={id('console-body')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#edf1f5" />
          <stop offset="100%" stopColor="#bac4ce" />
        </linearGradient>
        <filter id={id('floor-sh')} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
      </defs>

      {/* Ceiling & recessed LED lighting troffers */}
      <polygon points="0,0 320,0 286,20 34,20" fill={`url(#${id('ceiling')})`} />
      <polygon points="74,4 134,4 130,13 80,13" fill="#ffffff" fillOpacity="0.88" />
      <polygon points="186,4 246,4 240,13 190,13" fill="#ffffff" fillOpacity="0.88" />

      {/* Front wall, angled side walls, and warm clinical vinyl floor */}
      <rect x="34" y="20" width="252" height="72" fill={`url(#${id('front-wall')})`} />
      <polygon points="0,0 34,20 34,92 0,164" fill={`url(#${id('left-wall')})`} />
      <polygon points="320,0 286,20 286,92 320,164" fill={`url(#${id('right-wall')})`} />
      <polygon points="34,92 286,92 320,180 0,180" fill={`url(#${id('floor')})`} />

      {/* Baseboard trim & subtle floor vinyl perspective seams */}
      <line x1="34" y1="91" x2="286" y2="91" stroke="#8f98a2" strokeWidth="2.2" />
      <line x1="0" y1="163" x2="34" y2="91" stroke="#858e98" strokeWidth="1.8" />
      <line x1="320" y1="163" x2="286" y2="91" stroke="#858e98" strokeWidth="1.8" />
      <g stroke="#928371" strokeOpacity="0.28" strokeWidth="0.8">
        <line x1="94" y1="92" x2="66" y2="180" />
        <line x1="160" y1="92" x2="160" y2="180" />
        <line x1="226" y1="92" x2="254" y2="180" />
        <line x1="18" y1="126" x2="302" y2="126" />
      </g>

      {/* Overhead ceiling light wash across wall and center floor */}
      <rect x="20" y="14" width="280" height="148" fill={`url(#${id('light-pool')})`} />

      {/* Camera B visibly mounted on left wall (x=0, y=8 ft, z=7 ft in room plan) */}
      <g>
        <path d="M12 52 L24 55 L24 61 L12 58 Z" fill="#8b95a0" />
        <ellipse cx="24" cy="56" rx="5.5" ry="4.5" fill="#f0f3f6" stroke="#7c8792" strokeWidth="0.7" />
        <circle cx="26.5" cy="56.5" r="2.2" fill="#1e242c" />
      </g>

      {/* Wall-mounted equipment cabinet left of whiteboard */}
      <rect x="46" y="42" width="32" height="24" rx="1.5" fill="#d3dbe2" stroke="#aab5bf" strokeWidth="0.8" />
      <line x1="62" y1="42" x2="62" y2="66" stroke="#aab5bf" strokeWidth="0.7" />

      {/* Far-wall whiteboard (centered in middle 70%) */}
      <g>
        <rect x="104" y="30" width="112" height="44" rx="1.5" fill="#0f1722" fillOpacity="0.14" transform="translate(0 2)" />
        <rect x="104" y="29" width="112" height="44" rx="1" fill="#fcfcf9" stroke="#9aa5b0" strokeWidth="1.3" />
        {/* Miniature writing & wedge matching the whiteboard Source */}
        <path d="M114 39 H156 M114 46 H168 M114 52 H152 M114 58 H162" stroke="#2d4c73" strokeOpacity="0.72" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M192 38 L181 58 Q192 63 203 58 Z" fill="none" stroke="#1d6fb8" strokeWidth="1.2" />
        {/* Marker tray */}
        <rect x="116" y="72.5" width="88" height="2.4" rx="0.8" fill="#aeb8c2" />
        <rect x="148" y="71.2" width="8" height="1.6" rx="0.6" fill="#1d6fb8" />
        <rect x="160" y="71.2" width="8" height="1.6" rx="0.6" fill="#c0392b" />
      </g>

      {/* Floor shadows beneath bed, trainer, and ultrasound console */}
      <ellipse cx="152" cy="146" rx="54" ry="11" fill="#2c241b" fillOpacity="0.34" filter={`url(#${id('floor-sh')})`} />
      <ellipse cx="235" cy="136" rx="24" ry="8" fill="#2c241b" fillOpacity="0.32" filter={`url(#${id('floor-sh')})`} />
      <ellipse cx="198" cy="142" rx="13" ry="5" fill="#2c241b" fillOpacity="0.3" filter={`url(#${id('floor-sh')})`} />

      {/* Exam bed seen from high rear angle */}
      <g>
        {/* Pedestal base */}
        <rect x="122" y="136" width="60" height="11" rx="2" fill="#4f5862" />
        <rect x="108" y="130" width="88" height="9" rx="2" fill="#bac3cc" />
        {/* Mattress top in perspective */}
        <polygon points="120,97 184,97 196,131 108,131" fill={`url(#${id('bed-sheet')})`} stroke="#b3bec9" strokeWidth="0.9" />
        {/* Head pillow */}
        <rect x="132" y="98.5" width="40" height="8" rx="3.5" fill="#ffffff" stroke="#cbd4dc" strokeWidth="0.7" />
        {/* Blue-teal ultrasound practice model on the bed */}
        <rect x="135" y="109" width="34" height="17" rx="5" fill="#6fa6bc" stroke="#487c93" strokeWidth="0.8" />
        <path d="M140 112 H164" stroke="#d5f2ff" strokeOpacity="0.6" strokeWidth="1.5" strokeLinecap="round" />
      </g>

      {/* Ultrasound console cart on the trainer's side (right of bed) */}
      <g>
        {/* Cart column & casters */}
        <rect x="220" y="114" width="30" height="22" rx="2.5" fill={`url(#${id('console-body')})`} stroke="#9ba6b2" strokeWidth="0.8" />
        <circle cx="224" cy="137" r="2.4" fill="#2f353d" />
        <circle cx="246" cy="137" r="2.4" fill="#2f353d" />
        {/* Keyboard / control deck */}
        <polygon points="214,106 254,106 250,115 218,115" fill="#d9e0e7" stroke="#9aa5b1" strokeWidth="0.7" />
        <circle cx="234" cy="110.5" r="2.2" fill="#7c8896" />
        {/* Monitor arm & live glowing ultrasound display */}
        <rect x="233" y="96" width="4" height="11" fill="#6f7a86" />
        <rect x="217" y="79" width="35" height="22" rx="2.5" fill="#182028" stroke="#44505d" strokeWidth="1.1" />
        {/* Miniature glowing ultrasound fan on console screen */}
        <path d="M234.5 82 L223 97 Q234.5 100 246 97 Z" fill="#65a8c9" fillOpacity="0.55" />
        <path d="M234.5 82 L225 95 Q234.5 98 244 95 Z" fill="#b7e2f8" fillOpacity="0.28" />
      </g>

      {/* Faceless plain trainer figure standing beside bed, reaching over practice model */}
      <g>
        {/* Legs / trousers */}
        <rect x="192" y="120" width="6.5" height="23" rx="3" fill="#213d57" />
        <rect x="200" y="120" width="6.5" height="23" rx="3" fill="#1c354c" />
        {/* Scrubs torso */}
        <path d="M189 96 Q199 91 209 96 L211 123 L188 123 Z" fill="#2c608a" />
        <path d="M190 96 Q199 92 208 96 L205 104 L193 104 Z" fill="#3a74a3" />
        {/* Arm extended toward practice model (subtle 5.6s probe motion) */}
        <g transform="translate(191 101)">
          <g className="sim-anim-room-arm">
            <g transform="translate(-191 -101)">
              <path d="M192 99 L170 112 L163 114" fill="none" stroke="#dce4ec" strokeWidth="5.2" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="162" cy="114" r="2.8" fill="#3b7cd6" />
            </g>
          </g>
        </g>
        {/* Plain faceless head & dark hair cap */}
        <ellipse cx="198" cy="86" rx="7.2" ry="8.2" fill="#cfa484" />
        <path d="M191 85 Q191 77 198 77 Q205 77 205 85 Q201 81 198 81 Q194 81 191 85 Z" fill="#2f251e" />
      </g>
    </g>
  );
}

/**
 * Plain room view for a room that is not one of the three ready ones: Camera A high on the rear
 * wall looking across a training room. Two rows of tables with empty chairs, a wall screen with
 * nothing readable on it, and one faceless presenter standing at the front pointing at the screen.
 */
function PlainRoomView({ id }: TileArtProps) {
  const shadow = `url(#${id('floor-sh')})`;
  return (
    <g>
      <defs>
        <linearGradient id={id('ceiling')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#d3d6d8" />
          <stop offset="100%" stopColor="#e2e4e5" />
        </linearGradient>
        <linearGradient id={id('front-wall')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#eeece8" />
          <stop offset="65%" stopColor="#e2dfd9" />
          <stop offset="100%" stopColor="#d1cdc5" />
        </linearGradient>
        <linearGradient id={id('left-wall')} x1="0" y1="0" x2="1" y2="0.2">
          <stop offset="0%" stopColor="#c3bfb8" />
          <stop offset="100%" stopColor="#d9d6d0" />
        </linearGradient>
        <linearGradient id={id('right-wall')} x1="0" y1="0" x2="1" y2="0.2">
          <stop offset="0%" stopColor="#d6d3cd" />
          <stop offset="100%" stopColor="#b9b5ad" />
        </linearGradient>
        <linearGradient id={id('floor')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#a4a8ab" />
          <stop offset="55%" stopColor="#92979b" />
          <stop offset="100%" stopColor="#7b8085" />
        </linearGradient>
        <radialGradient id={id('light-pool')} cx="50%" cy="18%" r="62%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.4" />
          <stop offset="55%" stopColor="#f7f7f5" stopOpacity="0.1" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id('screen')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#4f86b4" />
          <stop offset="100%" stopColor="#2b5479" />
        </linearGradient>
        <radialGradient id={id('screen-glow')} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#9cc6ea" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#9cc6ea" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id('window')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f4f9fc" />
          <stop offset="100%" stopColor="#c7dbe8" />
        </linearGradient>
        <linearGradient id={id('desk-top')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e4d6c2" />
          <stop offset="100%" stopColor="#cdbba2" />
        </linearGradient>
        <linearGradient id={id('door')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#9a7f63" />
          <stop offset="100%" stopColor="#b59a7c" />
        </linearGradient>
        <filter id={id('floor-sh')} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
      </defs>

      {/* Ceiling & recessed lighting panels */}
      <polygon points="0,0 320,0 286,20 34,20" fill={`url(#${id('ceiling')})`} />
      <polygon points="74,4 134,4 130,13 80,13" fill="#ffffff" fillOpacity="0.88" />
      <polygon points="186,4 246,4 240,13 190,13" fill="#ffffff" fillOpacity="0.88" />

      {/* Front wall, angled side walls, and grey carpet tile floor */}
      <rect x="34" y="20" width="252" height="72" fill={`url(#${id('front-wall')})`} />
      <polygon points="0,0 34,20 34,92 0,164" fill={`url(#${id('left-wall')})`} />
      <polygon points="320,0 286,20 286,92 320,164" fill={`url(#${id('right-wall')})`} />
      <polygon points="34,92 286,92 320,180 0,180" fill={`url(#${id('floor')})`} />

      {/* Baseboard trim & faint carpet tile seams */}
      <line x1="34" y1="91" x2="286" y2="91" stroke="#8d8c88" strokeWidth="2.2" />
      <line x1="0" y1="163" x2="34" y2="91" stroke="#86847f" strokeWidth="1.8" />
      <line x1="320" y1="163" x2="286" y2="91" stroke="#86847f" strokeWidth="1.8" />
      <g stroke="#6f7478" strokeOpacity="0.22" strokeWidth="0.8">
        <line x1="94" y1="92" x2="66" y2="180" />
        <line x1="160" y1="92" x2="160" y2="180" />
        <line x1="226" y1="92" x2="254" y2="180" />
        <line x1="22" y1="118" x2="298" y2="118" />
        <line x1="10" y1="146" x2="310" y2="146" />
      </g>

      {/* Daylight window on the right wall */}
      <g>
        <polygon points="292,30 314,20 314,98 292,84" fill={`url(#${id('window')})`} stroke="#9c9890" strokeWidth="1.2" />
        <line x1="303" y1="25" x2="303" y2="91" stroke="#a7a39b" strokeWidth="1" />
        <line x1="292" y1="57" x2="314" y2="58" stroke="#a7a39b" strokeWidth="1" />
        <polygon points="292,84 314,98 320,180 300,180" fill="#ffffff" fillOpacity="0.07" />
      </g>

      {/* Door on the left wall */}
      <g>
        <polygon points="10,52 26,59 26,109 10,143" fill={`url(#${id('door')})`} stroke="#7d6a56" strokeWidth="0.9" />
        <circle cx="22.5" cy="88" r="1.3" fill="#d8d4cc" />
      </g>

      {/* Wall screen at the front, showing an abstract slide with nothing readable */}
      <ellipse cx="152" cy="52" rx="74" ry="40" fill={`url(#${id('screen-glow')})`} />
      <g>
        <rect x="98" y="29" width="108" height="49" rx="1.5" fill="#0f1722" fillOpacity="0.16" transform="translate(0 2)" />
        <rect x="98" y="28" width="108" height="49" rx="1.5" fill="#1d232a" />
        <rect x="101" y="31" width="102" height="43" fill={`url(#${id('screen')})`} />
        <rect x="108" y="37" width="40" height="5" rx="2.5" fill="#e9f2fa" fillOpacity="0.85" />
        <rect x="108" y="48" width="30" height="20" rx="1.5" fill="#cfe2f1" fillOpacity="0.32" />
        <rect x="143" y="48" width="30" height="20" rx="1.5" fill="#cfe2f1" fillOpacity="0.22" />
        <circle cx="188" cy="57" r="9" fill="#f2c86b" fillOpacity="0.55" />
        <polygon points="101,31 150,31 118,74 101,74" fill="#ffffff" fillOpacity="0.06" />
        <rect x="150" y="77" width="4" height="3" fill="#5d646b" />
      </g>

      {/* Plain wall clock (no numerals) */}
      <g>
        <circle cx="262" cy="38" r="7.2" fill="#fbfbf9" stroke="#6d6a64" strokeWidth="1.4" />
        <path d="M262 38 L262 33.2 M262 38 L265.4 39.6" stroke="#3a3833" strokeWidth="1" strokeLinecap="round" />
      </g>

      {/* Potted plant in the front-left corner */}
      <g>
        <ellipse cx="48" cy="104" rx="9" ry="2.6" fill="#2c2a26" fillOpacity="0.28" filter={shadow} />
        <path d="M42 92 L54 92 L52 104 L44 104 Z" fill="#8a8178" />
        <ellipse cx="44" cy="82" rx="4.5" ry="9" fill="#4f7a4c" transform="rotate(-24 44 82)" />
        <ellipse cx="52" cy="80" rx="4.5" ry="10" fill="#5e8b57" transform="rotate(20 52 80)" />
        <ellipse cx="48" cy="78" rx="3.8" ry="11" fill="#6c9a63" />
      </g>

      {/* Overhead ceiling light wash across wall and center floor */}
      <rect x="20" y="14" width="280" height="148" fill={`url(#${id('light-pool')})`} />

      {/* Presenter standing at the front, right of the screen, pointing toward it */}
      <g>
        <ellipse cx="230" cy="105" rx="10" ry="2.6" fill="#2c2a26" fillOpacity="0.3" filter={shadow} />
        <rect x="225" y="89" width="4.6" height="16" rx="2" fill="#2f3540" />
        <rect x="230.6" y="89" width="4.6" height="16" rx="2" fill="#282d37" />
        <path d="M222 76 Q230 72 238 76 L239.5 92 L220.5 92 Z" fill="#5f7d74" />
        <path d="M223 76 Q230 73 237 76 L235 80 L225 80 Z" fill="#6f8f85" />
        <path d="M237 77 L240 90" stroke="#557067" strokeWidth="3.6" strokeLinecap="round" />
        <g transform="translate(224 78)">
          <g className="sim-anim-room-arm">
            <g transform="translate(-224 -78)">
              <path d="M224 78 L215 75 L209 70" fill="none" stroke="#5f7d74" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="208.5" cy="69.5" r="1.7" fill="#cfa484" />
            </g>
          </g>
        </g>
        <ellipse cx="230" cy="68" rx="5.2" ry="6" fill="#cfa484" />
        <path d="M224.8 67.5 Q224.8 61.5 230 61.5 Q235.2 61.5 235.2 67.5 Q232 64.6 230 64.6 Q227 64.6 224.8 67.5 Z" fill="#3a2d24" />
      </g>

      {/* Back row of tables (nearer the front wall) */}
      <ellipse cx="114" cy="126" rx="42" ry="5" fill="#2c2a26" fillOpacity="0.26" filter={shadow} />
      <ellipse cx="206" cy="126" rx="42" ry="5" fill="#2c2a26" fillOpacity="0.26" filter={shadow} />
      <g>
        <g fill="#5c6168">
          <rect x="77" y="118" width="2" height="10" />
          <rect x="150" y="118" width="2" height="10" />
          <rect x="168" y="118" width="2" height="10" />
          <rect x="241" y="118" width="2" height="10" />
        </g>
        <polygon points="80,108 154,108 154,116 74,116" fill={`url(#${id('desk-top')})`} stroke="#a8977f" strokeWidth="0.6" />
        <rect x="74" y="116" width="80" height="3" fill="#a48f74" />
        <polygon points="166,108 240,108 246,116 166,116" fill={`url(#${id('desk-top')})`} stroke="#a8977f" strokeWidth="0.6" />
        <rect x="166" y="116" width="80" height="3" fill="#a48f74" />
        {/* Open laptop lids seen from behind */}
        <rect x="96" y="104" width="12" height="7.5" rx="0.8" fill="#9aa1a8" stroke="#6f767d" strokeWidth="0.5" />
        <rect x="128" y="104" width="12" height="7.5" rx="0.8" fill="#9aa1a8" stroke="#6f767d" strokeWidth="0.5" />
        <rect x="204" y="104" width="12" height="7.5" rx="0.8" fill="#9aa1a8" stroke="#6f767d" strokeWidth="0.5" />
        <rect x="180" y="110" width="10" height="5" rx="0.6" fill="#f4f1ea" />
      </g>
      {/* Back row chairs, backs toward the camera */}
      <g fill="#46505c">
        <rect x="95" y="114" width="14" height="13" rx="3" />
        <rect x="127" y="114" width="14" height="13" rx="3" />
        <rect x="181" y="114" width="14" height="13" rx="3" />
        <rect x="212" y="114" width="14" height="13" rx="3" />
      </g>
      <g fill="#5a6572">
        <rect x="96.5" y="115" width="11" height="3" rx="1.5" />
        <rect x="128.5" y="115" width="11" height="3" rx="1.5" />
        <rect x="182.5" y="115" width="11" height="3" rx="1.5" />
        <rect x="213.5" y="115" width="11" height="3" rx="1.5" />
      </g>

      {/* Front row of tables (nearer the camera) */}
      <ellipse cx="98" cy="160" rx="56" ry="7" fill="#2c2a26" fillOpacity="0.3" filter={shadow} />
      <ellipse cx="222" cy="160" rx="56" ry="7" fill="#2c2a26" fillOpacity="0.3" filter={shadow} />
      <g>
        <g fill="#555a61">
          <rect x="46" y="146" width="2.6" height="16" />
          <rect x="147" y="146" width="2.6" height="16" />
          <rect x="170" y="146" width="2.6" height="16" />
          <rect x="271" y="146" width="2.6" height="16" />
        </g>
        <polygon points="56,130 150,130 150,142 44,142" fill={`url(#${id('desk-top')})`} stroke="#a8977f" strokeWidth="0.7" />
        <rect x="44" y="142" width="106" height="4" fill="#a48f74" />
        <polygon points="170,130 264,130 276,142 170,142" fill={`url(#${id('desk-top')})`} stroke="#a8977f" strokeWidth="0.7" />
        <rect x="170" y="142" width="106" height="4" fill="#a48f74" />
        {/* Laptop lids, a notebook and a mug */}
        <rect x="74" y="124" width="16" height="10" rx="1" fill="#9aa1a8" stroke="#6f767d" strokeWidth="0.6" />
        <rect x="224" y="124" width="16" height="10" rx="1" fill="#9aa1a8" stroke="#6f767d" strokeWidth="0.6" />
        <polygon points="116,133 132,133 133,139 115,139" fill="#f4f1ea" stroke="#cfc8bb" strokeWidth="0.5" />
        <rect x="190" y="131" width="5" height="6" rx="1" fill="#c45a45" />
      </g>
      {/* Front row chairs, backs toward the camera */}
      <g fill="#3f4955">
        <rect x="70" y="140" width="20" height="18" rx="4" />
        <rect x="112" y="140" width="20" height="18" rx="4" />
        <rect x="188" y="140" width="20" height="18" rx="4" />
        <rect x="230" y="140" width="20" height="18" rx="4" />
      </g>
      <g fill="#55616e">
        <rect x="72" y="141.5" width="16" height="4" rx="2" />
        <rect x="114" y="141.5" width="16" height="4" rx="2" />
        <rect x="190" y="141.5" width="16" height="4" rx="2" />
        <rect x="232" y="141.5" width="16" height="4" rx="2" />
      </g>
      <g stroke="#2e353e" strokeWidth="1.6" strokeLinecap="round">
        <line x1="80" y1="158" x2="80" y2="166" />
        <line x1="122" y1="158" x2="122" y2="166" />
        <line x1="198" y1="158" x2="198" y2="166" />
        <line x1="240" y1="158" x2="240" y2="166" />
      </g>
    </g>
  );
}
