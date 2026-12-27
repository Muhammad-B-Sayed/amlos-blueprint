import type { IdFn, TileArtProps } from '../types';
import { mockupViewFor } from '../variants';

/**
 * Mock-up: a camera view of the physical pump prototype on the review table.
 * The Source's label or target picks the framing: the whole pump on its turntable,
 * a close-up of the shaft seal, or a close-up of the discharge flange. In any other room
 * (`subject` neutral) it shows a plain product prototype on the same turntable instead.
 */
export function MockupArt({ id, source, subject }: TileArtProps) {
  if (subject === 'neutral') return <PlainPrototype id={id} />;
  const view = mockupViewFor(source);
  if (view === 'seal') return <SealCloseUp id={id} />;
  if (view === 'connector') return <FlangeCloseUp id={id} />;
  return <WholePump id={id} />;
}

/** Bolt head with washer, seen face-on. */
function Bolt({ x, y, r = 5 }: { x: number; y: number; r?: number }) {
  const pts = [0, 60, 120, 180, 240, 300]
    .map((a) => `${(x + r * Math.cos((a * Math.PI) / 180)).toFixed(2)},${(y + r * Math.sin((a * Math.PI) / 180)).toFixed(2)}`)
    .join(' ');
  return (
    <g>
      <circle cx={x} cy={y} r={r * 1.45} fill="#b8c2cb" stroke="#6f7b87" strokeWidth="0.7" />
      <polygon points={pts} fill="#8e99a4" stroke="#55606b" strokeWidth="0.8" />
      <circle cx={x - r * 0.25} cy={y - r * 0.25} r={r * 0.35} fill="#ffffff" fillOpacity="0.35" />
    </g>
  );
}

function WholePump({ id }: { id: IdFn }) {
  return (
    <g>
      <defs>
        <linearGradient id={id('studio-wall')} x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0%" stopColor="#d2d9e0" />
          <stop offset="58%" stopColor="#b2bdc7" />
          <stop offset="100%" stopColor="#8d9aa6" />
        </linearGradient>
        <radialGradient id={id('softbox')} cx="46%" cy="10%" r="68%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.56" />
          <stop offset="52%" stopColor="#eef4fa" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id('bench')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4c5560" />
          <stop offset="100%" stopColor="#2c333b" />
        </linearGradient>
        <linearGradient id={id('platter')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#9aa5b0" />
          <stop offset="35%" stopColor="#dde4eb" />
          <stop offset="72%" stopColor="#aeb8c3" />
          <stop offset="100%" stopColor="#77828e" />
        </linearGradient>
        <linearGradient id={id('motor')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#7d98b3" />
          <stop offset="35%" stopColor="#5a7894" />
          <stop offset="100%" stopColor="#334a60" />
        </linearGradient>
        <radialGradient id={id('casing')} cx="38%" cy="32%" r="75%">
          <stop offset="0%" stopColor="#f4f7fa" />
          <stop offset="55%" stopColor="#c6d0d9" />
          <stop offset="100%" stopColor="#8794a1" />
        </radialGradient>
        <linearGradient id={id('steel')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#c3ccd4" />
          <stop offset="100%" stopColor="#7b8792" />
        </linearGradient>
        <linearGradient id={id('glint-band')} x1="0" y1="0" x2="1" y2="0.4">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="50%" stopColor="#ffffff" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={id('casing-clip')}>
          <circle cx="110" cy="92" r="30" />
        </clipPath>
        <filter id={id('studio-sh')} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3.4" />
        </filter>
      </defs>

      {/* Studio wall, softbox wash, faint shelving */}
      <rect width="320" height="122" fill={`url(#${id('studio-wall')})`} />
      <rect x="20" y="28" width="64" height="5" fill="#96a3af" fillOpacity="0.4" />
      <rect x="236" y="34" width="64" height="5" fill="#96a3af" fillOpacity="0.4" />
      <rect width="320" height="122" fill={`url(#${id('softbox')})`} />

      {/* Review table */}
      <rect x="0" y="114" width="320" height="66" fill={`url(#${id('bench')})`} />
      <g stroke="#7a8999" strokeOpacity="0.18" strokeWidth="0.7">
        <line x1="0" y1="130" x2="320" y2="130" />
        <line x1="0" y1="150" x2="320" y2="150" />
        <line x1="88" y1="114" x2="54" y2="180" />
        <line x1="232" y1="114" x2="266" y2="180" />
      </g>

      {/* Turntable */}
      <ellipse cx="160" cy="144" rx="90" ry="15" fill="#0c1015" fillOpacity="0.48" filter={`url(#${id('studio-sh')})`} />
      <path d="M78 132 L78 141 A82 14 0 0 0 242 141 L242 132 Z" fill={`url(#${id('platter')})`} />
      <ellipse cx="160" cy="132" rx="82" ry="14" fill="#d7dfe7" stroke="#9aa6b2" strokeWidth="0.9" />

      {/* Baseplate and feet */}
      <ellipse cx="160" cy="128" rx="74" ry="7" fill="#182028" fillOpacity="0.4" filter={`url(#${id('studio-sh')})`} />
      <path d="M86 120 L234 120 L238 128 L82 128 Z" fill="#3b444e" stroke="#262d35" strokeWidth="0.8" />
      <rect x="96" y="116" width="28" height="6" fill="#56606b" />
      <rect x="176" y="112" width="12" height="10" fill="#465260" />
      <rect x="214" y="112" width="12" height="10" fill="#465260" />

      {/* Motor: ribbed body, end cap, terminal box */}
      <rect x="160" y="66" width="70" height="48" rx="4" fill={`url(#${id('motor')})`} />
      <g stroke="#2c3e50" strokeOpacity="0.55" strokeWidth="1.2">
        <path d="M168 68 V112 M175 68 V112 M182 68 V112 M189 68 V112 M196 68 V112 M203 68 V112 M210 68 V112 M217 68 V112" />
      </g>
      <ellipse cx="231" cy="90" rx="7" ry="24" fill="#4b6580" stroke="#2f4357" strokeWidth="0.9" />
      <rect x="184" y="54" width="26" height="13" rx="2" fill="#5a7894" stroke="#2f4357" strokeWidth="0.8" />
      <rect x="208" y="58" width="7" height="5" rx="1" fill="#2a2f35" />

      {/* Bearing bracket and the shaft seal ring (orange) */}
      <path d="M140 76 L160 72 L160 108 L140 104 Z" fill={`url(#${id('steel')})`} stroke="#66727e" strokeWidth="0.8" />
      <rect x="136" y="84" width="8" height="12" fill="#a8b2bc" />
      <rect x="134" y="82" width="4" height="16" rx="1" fill="#e07b2a" stroke="#9c4f14" strokeWidth="0.6" />

      {/* Volute casing with suction flange facing the camera */}
      <path d="M110 62 A30 30 0 1 0 140 92 L140 70 Q132 60 118 60 Z" fill={`url(#${id('casing')})`} stroke="#7f8b97" strokeWidth="0.9" />
      {/* Discharge neck and top flange */}
      <rect x="114" y="44" width="20" height="20" fill={`url(#${id('casing')})`} stroke="#7f8b97" strokeWidth="0.8" />
      <rect x="108" y="38" width="32" height="7" rx="1" fill="#d5dce3" stroke="#7f8b97" strokeWidth="0.8" />
      <circle cx="113" cy="41.5" r="1.6" fill="#55606b" />
      <circle cx="135" cy="41.5" r="1.6" fill="#55606b" />
      {/* Suction flange */}
      <circle cx="108" cy="94" r="18" fill="#dfe5eb" stroke="#7f8b97" strokeWidth="1" />
      <circle cx="108" cy="94" r="10" fill="#1d242b" stroke="#55606b" strokeWidth="1" />
      <circle cx="105" cy="91" r="3.5" fill="#ffffff" fillOpacity="0.08" />
      <Bolt x={108} y={79.5} r={2.2} />
      <Bolt x={122.5} y={94} r={2.2} />
      <Bolt x={108} y={108.5} r={2.2} />
      <Bolt x={93.5} y={94} r={2.2} />
      {/* Prototype tag */}
      <rect x="84" y="66" width="16" height="9" rx="1" fill="#f0b429" stroke="#b38214" strokeWidth="0.6" transform="rotate(-18 92 70)" />

      {/* Softbox glint sweeping across the casing */}
      <g clipPath={`url(#${id('casing-clip')})`}>
        <rect x="86" y="58" width="30" height="70" fill={`url(#${id('glint-band')})`} className="sim-anim-glint" />
      </g>
    </g>
  );
}

/** Macro framing of the shaft leaving the casing through the new face seal. */
function SealCloseUp({ id }: { id: IdFn }) {
  return (
    <g>
      <defs>
        <linearGradient id={id('seal-bg')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#5c6670" />
          <stop offset="100%" stopColor="#2a3138" />
        </linearGradient>
        <filter id={id('dof')} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
        <linearGradient id={id('back-plate')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#9aa6b1" />
          <stop offset="70%" stopColor="#d9e0e6" />
          <stop offset="100%" stopColor="#b3bdc6" />
        </linearGradient>
        <linearGradient id={id('shaft')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#6f7b86" />
          <stop offset="28%" stopColor="#eef2f5" />
          <stop offset="55%" stopColor="#a9b4be" />
          <stop offset="100%" stopColor="#4c5761" />
        </linearGradient>
        <linearGradient id={id('collar')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f39a52" />
          <stop offset="40%" stopColor="#e07b2a" />
          <stop offset="100%" stopColor="#8c4510" />
        </linearGradient>
        <linearGradient id={id('carbon')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4a5058" />
          <stop offset="45%" stopColor="#262a30" />
          <stop offset="100%" stopColor="#14171b" />
        </linearGradient>
        <linearGradient id={id('glint-band')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="50%" stopColor="#ffffff" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={id('shaft-clip')}>
          <rect x="150" y="76" width="170" height="28" />
        </clipPath>
      </defs>

      {/* Out-of-focus background: studio wall and the motor behind */}
      <rect width="320" height="180" fill={`url(#${id('seal-bg')})`} />
      <g filter={`url(#${id('dof')})`}>
        <rect x="258" y="30" width="80" height="120" rx="10" fill="#4f6d8a" />
        <rect x="-10" y="140" width="340" height="50" fill="#262d35" />
      </g>

      {/* Casing back plate with turning marks */}
      <path d="M0 18 L96 18 Q112 18 112 34 L112 146 Q112 162 96 162 L0 162 Z" fill={`url(#${id('back-plate')})`} />
      <g fill="none" stroke="#7d8994" strokeOpacity="0.25" strokeWidth="0.7">
        <path d="M112 50 A60 60 0 0 0 112 130" />
        <path d="M112 40 A72 72 0 0 0 112 140" />
        <path d="M112 30 A84 84 0 0 0 112 150" />
      </g>
      <Bolt x={84} y={36} r={6} />
      <Bolt x={84} y={144} r={6} />

      {/* Seal housing boss */}
      <rect x="108" y="56" width="22" height="68" rx="3" fill="#c3ccd4" stroke="#6f7b87" strokeWidth="0.9" />

      {/* Shaft */}
      <rect x="128" y="76" width="192" height="28" fill={`url(#${id('shaft')})`} />
      {/* Stationary seat, carbon face, spring and orange retaining collar */}
      <rect x="128" y="62" width="10" height="56" rx="2" fill="#e8ecef" stroke="#7a8691" strokeWidth="0.8" />
      <rect x="138" y="66" width="9" height="48" rx="1.5" fill={`url(#${id('carbon')})`} />
      <path
        d="M148 70 L152 110 L156 70 L160 110 L164 70 L168 110 L172 70 L176 110 L180 70"
        fill="none"
        stroke="#b9c3cc"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <rect x="180" y="62" width="24" height="56" rx="3" fill={`url(#${id('collar')})`} stroke="#7a3a0c" strokeWidth="0.8" />
      <circle cx="192" cy="68" r="2.4" fill="#2a2f35" />
      {/* Paint-pen witness mark across collar and shaft */}
      <path d="M196 72 L196 108 M196 104 L214 104" stroke="#f2e14c" strokeWidth="1.6" strokeLinecap="round" />

      {/* Glint along the shaft */}
      <g clipPath={`url(#${id('shaft-clip')})`}>
        <rect x="220" y="70" width="34" height="40" fill={`url(#${id('glint-band')})`} className="sim-anim-glint" />
      </g>
    </g>
  );
}

/** Macro framing of the discharge flange: raised face, gasket, bore and four bolts. */
function FlangeCloseUp({ id }: { id: IdFn }) {
  return (
    <g>
      <defs>
        <linearGradient id={id('flange-bg')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#b8c2cc" />
          <stop offset="100%" stopColor="#6a7682" />
        </linearGradient>
        <filter id={id('dof')} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
        <radialGradient id={id('flange-face')} cx="40%" cy="34%" r="70%">
          <stop offset="0%" stopColor="#f3f6f9" />
          <stop offset="60%" stopColor="#c5ced7" />
          <stop offset="100%" stopColor="#8a97a3" />
        </radialGradient>
        <radialGradient id={id('bore')} cx="50%" cy="45%" r="55%">
          <stop offset="0%" stopColor="#050709" />
          <stop offset="75%" stopColor="#1a2027" />
          <stop offset="100%" stopColor="#39424b" />
        </radialGradient>
        <linearGradient id={id('neck')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#7f8b97" />
          <stop offset="45%" stopColor="#dfe5eb" />
          <stop offset="100%" stopColor="#7f8b97" />
        </linearGradient>
        <linearGradient id={id('glint-band')} x1="0" y1="0" x2="1" y2="0.3">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="50%" stopColor="#ffffff" stopOpacity="0.4" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={id('flange-clip')}>
          <ellipse cx="160" cy="84" rx="72" ry="58" />
        </clipPath>
      </defs>

      {/* Out-of-focus studio and the casing below */}
      <rect width="320" height="180" fill={`url(#${id('flange-bg')})`} />
      <g filter={`url(#${id('dof')})`}>
        <ellipse cx="160" cy="200" rx="150" ry="50" fill="#9aa6b1" />
        <rect x="250" y="20" width="60" height="8" fill="#e8edf2" />
      </g>

      {/* Neck under the flange */}
      <path d="M128 120 L192 120 L198 180 L122 180 Z" fill={`url(#${id('neck')})`} />
      <ellipse cx="160" cy="92" rx="72" ry="58" fill="#56616c" />

      {/* Flange face, raised face, gasket and bore */}
      <ellipse cx="160" cy="84" rx="72" ry="58" fill={`url(#${id('flange-face')})`} stroke="#6f7b87" strokeWidth="1" />
      <ellipse cx="160" cy="84" rx="44" ry="35" fill="#d4dbe2" stroke="#8592a0" strokeWidth="0.9" />
      <g fill="none" stroke="#8592a0" strokeOpacity="0.35" strokeWidth="0.6">
        <ellipse cx="160" cy="84" rx="40" ry="32" />
        <ellipse cx="160" cy="84" rx="36" ry="29" />
      </g>
      <ellipse cx="160" cy="84" rx="32" ry="26" fill="#1c1f22" />
      <ellipse cx="160" cy="84" rx="26" ry="21" fill={`url(#${id('bore')})`} />

      {/* Four bolts on the bolt circle */}
      <Bolt x={114} y={62} r={7} />
      <Bolt x={206} y={62} r={7} />
      <Bolt x={114} y={110} r={7} />
      <Bolt x={206} y={110} r={7} />

      {/* Engraved size mark and a reviewer's paint dot */}
      <text x="160" y="136" fontFamily="'Lato', system-ui, sans-serif" fontSize="7" fontWeight="700" fill="#6f7b87" textAnchor="middle" letterSpacing="1">
        DN40 · PN16
      </text>
      <circle cx="226" cy="86" r="3" fill="#e0402a" />

      <g clipPath={`url(#${id('flange-clip')})`}>
        <rect x="110" y="20" width="40" height="130" fill={`url(#${id('glint-band')})`} className="sim-anim-glint" />
      </g>
    </g>
  );
}

/**
 * Plain version for any other room: a generic hand-built product prototype (a rounded
 * case with a screen, a dial, two buttons and a carry handle) on the same review turntable.
 * One view only, and nothing on it names a product or a subject.
 */
function PlainPrototype({ id }: { id: IdFn }) {
  return (
    <g>
      <defs>
        <linearGradient id={id('studio-wall')} x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0%" stopColor="#d2d9e0" />
          <stop offset="58%" stopColor="#b2bdc7" />
          <stop offset="100%" stopColor="#8d9aa6" />
        </linearGradient>
        <radialGradient id={id('softbox')} cx="46%" cy="10%" r="68%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.56" />
          <stop offset="52%" stopColor="#eef4fa" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id('bench')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4c5560" />
          <stop offset="100%" stopColor="#2c333b" />
        </linearGradient>
        <linearGradient id={id('platter')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#9aa5b0" />
          <stop offset="35%" stopColor="#dde4eb" />
          <stop offset="72%" stopColor="#aeb8c3" />
          <stop offset="100%" stopColor="#77828e" />
        </linearGradient>
        {/* Off-white moulded case: lit front, cooler top, shaded right side */}
        <linearGradient id={id('case-front')} x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0%" stopColor="#f6f7f8" />
          <stop offset="60%" stopColor="#dde2e6" />
          <stop offset="100%" stopColor="#b9c1c8" />
        </linearGradient>
        <linearGradient id={id('case-top')} x1="0" y1="1" x2="0.4" y2="0">
          <stop offset="0%" stopColor="#e9edf0" />
          <stop offset="100%" stopColor="#fbfcfd" />
        </linearGradient>
        <linearGradient id={id('case-side')} x1="0" y1="0" x2="1" y2="0.2">
          <stop offset="0%" stopColor="#a9b3bc" />
          <stop offset="100%" stopColor="#7c8893" />
        </linearGradient>
        <linearGradient id={id('screen')} x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0%" stopColor="#24313d" />
          <stop offset="100%" stopColor="#0f161d" />
        </linearGradient>
        <radialGradient id={id('dial')} cx="38%" cy="32%" r="72%">
          <stop offset="0%" stopColor="#f2f5f8" />
          <stop offset="55%" stopColor="#b7c1ca" />
          <stop offset="100%" stopColor="#6f7b87" />
        </radialGradient>
        <linearGradient id={id('handle')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#5a6470" />
          <stop offset="100%" stopColor="#2b323a" />
        </linearGradient>
        <linearGradient id={id('glint-band')} x1="0" y1="0" x2="1" y2="0.4">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="50%" stopColor="#ffffff" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={id('case-clip')}>
          <rect x="106" y="72" width="98" height="58" rx="7" />
        </clipPath>
        <filter id={id('studio-sh')} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3.4" />
        </filter>
      </defs>

      {/* Studio wall, softbox wash, faint shelving */}
      <rect width="320" height="122" fill={`url(#${id('studio-wall')})`} />
      <rect x="20" y="28" width="64" height="5" fill="#96a3af" fillOpacity="0.4" />
      <rect x="236" y="34" width="64" height="5" fill="#96a3af" fillOpacity="0.4" />
      <rect width="320" height="122" fill={`url(#${id('softbox')})`} />

      {/* Review table */}
      <rect x="0" y="114" width="320" height="66" fill={`url(#${id('bench')})`} />
      <g stroke="#7a8999" strokeOpacity="0.18" strokeWidth="0.7">
        <line x1="0" y1="130" x2="320" y2="130" />
        <line x1="0" y1="150" x2="320" y2="150" />
        <line x1="88" y1="114" x2="54" y2="180" />
        <line x1="232" y1="114" x2="266" y2="180" />
      </g>

      {/* Turntable */}
      <ellipse cx="160" cy="144" rx="90" ry="15" fill="#0c1015" fillOpacity="0.48" filter={`url(#${id('studio-sh')})`} />
      <path d="M78 132 L78 141 A82 14 0 0 0 242 141 L242 132 Z" fill={`url(#${id('platter')})`} />
      <ellipse cx="160" cy="132" rx="82" ry="14" fill="#d7dfe7" stroke="#9aa6b2" strokeWidth="0.9" />

      {/* Contact shadow of the case on the platter */}
      <ellipse cx="170" cy="131" rx="66" ry="7" fill="#182028" fillOpacity="0.42" filter={`url(#${id('studio-sh')})`} />
      {/* Rubber feet */}
      <rect x="114" y="128" width="12" height="4" rx="1.5" fill="#262d35" />
      <rect x="184" y="128" width="12" height="4" rx="1.5" fill="#262d35" />

      {/* Case: top and right side (behind), then the front face */}
      <path
        d="M110 74 L132 62 Q134 61 137 61 L222 61 Q227 61 224 64 L204 75 Z"
        fill={`url(#${id('case-top')})`}
        stroke="#a3adb7"
        strokeWidth="0.8"
        strokeLinejoin="round"
      />
      <path
        d="M202 75 L224 63 Q228 61 228 66 L228 114 Q228 118 224 120 L202 130 Z"
        fill={`url(#${id('case-side')})`}
        stroke="#6f7b86"
        strokeWidth="0.8"
        strokeLinejoin="round"
      />
      {/* Vent slots moulded into the side */}
      <g stroke="#55616c" strokeOpacity="0.7" strokeWidth="1.6" strokeLinecap="round">
        <line x1="210" y1="84" x2="220" y2="79" />
        <line x1="210" y1="90" x2="220" y2="85" />
        <line x1="210" y1="96" x2="220" y2="91" />
        <line x1="210" y1="102" x2="220" y2="97" />
      </g>
      <rect x="106" y="72" width="98" height="58" rx="7" fill={`url(#${id('case-front')})`} stroke="#8c97a2" strokeWidth="0.9" />
      {/* Seam line where the two case halves meet */}
      <path d="M108 120 H202" stroke="#9aa5af" strokeOpacity="0.7" strokeWidth="0.7" />

      {/* Carry handle on the top face */}
      <rect x="140" y="62" width="8" height="5" rx="1.5" fill="#3b444e" />
      <rect x="190" y="62" width="8" height="5" rx="1.5" fill="#3b444e" />
      <path d="M144 64 Q144 44 169 44 Q194 44 194 64" fill="none" stroke={`url(#${id('handle')})`} strokeWidth="6" strokeLinecap="round" />
      <path d="M147 60 Q148 47 169 47 Q186 47 189 55" fill="none" stroke="#ffffff" strokeOpacity="0.25" strokeWidth="1.3" strokeLinecap="round" />

      {/* Recessed front panel with a small screen showing level bars */}
      <rect x="114" y="80" width="50" height="32" rx="3.5" fill="#c3cbd2" stroke="#97a2ac" strokeWidth="0.7" />
      <rect x="118" y="84" width="42" height="24" rx="2" fill={`url(#${id('screen')})`} />
      <g fill="#5fd0e8">
        <rect x="123" y="98" width="4" height="6" rx="0.6" fillOpacity="0.85" />
        <rect x="130" y="94" width="4" height="10" rx="0.6" fillOpacity="0.85" />
        <rect x="137" y="90" width="4" height="14" rx="0.6" fillOpacity="0.85" />
        <rect x="144" y="95" width="4" height="9" rx="0.6" fillOpacity="0.85" />
        <rect x="151" y="99" width="4" height="5" rx="0.6" fillOpacity="0.85" />
      </g>
      <path d="M120 86 L134 86 L122 98 Z" fill="#ffffff" fillOpacity="0.07" />

      {/* Two push buttons under the screen */}
      <rect x="117" y="115" width="14" height="4.5" rx="2" fill="#4d5862" stroke="#2f3740" strokeWidth="0.5" />
      <rect x="135" y="115" width="14" height="4.5" rx="2" fill="#4d5862" stroke="#2f3740" strokeWidth="0.5" />

      {/* Rotary dial with tick ring */}
      <g stroke="#6d7883" strokeWidth="1" strokeLinecap="round">
        <line x1="184" y1="79" x2="184" y2="82" />
        <line x1="196" y1="84" x2="194" y2="86" />
        <line x1="200" y1="96" x2="197" y2="96" />
        <line x1="172" y1="84" x2="174" y2="86" />
        <line x1="168" y1="96" x2="171" y2="96" />
      </g>
      <circle cx="184" cy="96" r="12" fill="#2f3740" fillOpacity="0.25" />
      <circle cx="184" cy="95" r="11" fill={`url(#${id('dial')})`} stroke="#5f6b76" strokeWidth="0.9" />
      <circle cx="184" cy="95" r="7" fill="none" stroke="#ffffff" strokeOpacity="0.35" strokeWidth="0.8" />
      <line x1="184" y1="95" x2="190" y2="88" stroke="#e07b2a" strokeWidth="1.8" strokeLinecap="round" />

      {/* Power LED */}
      <circle cx="193" cy="117" r="2.2" fill="#4ad07a" className="sim-anim-led" />
      <circle cx="193" cy="117" r="4" fill="#4ad07a" fillOpacity="0.18" />

      {/* Blank prototype tag tied to the handle */}
      <path d="M194 58 Q206 60 212 54" fill="none" stroke="#8a6a1e" strokeWidth="0.6" />
      <rect x="210" y="46" width="16" height="9" rx="1" fill="#f0b429" stroke="#b38214" strokeWidth="0.6" transform="rotate(14 218 50)" />

      {/* Softbox glint sweeping across the front face */}
      <g clipPath={`url(#${id('case-clip')})`}>
        <rect x="100" y="66" width="30" height="70" fill={`url(#${id('glint-band')})`} className="sim-anim-glint" />
      </g>
    </g>
  );
}
