import type { IdFn, TileArtProps } from '../types';
import { instrumentFor } from '../variants';

/** Instrument: the label or target picks a bench pH meter or an oscilloscope feed. */
export function InstrumentArt({ id, source }: TileArtProps) {
  return instrumentFor(source) === 'ph-meter' ? <PhMeter id={id} /> : <Scope id={id} />;
}

/**
 * A bench camera crop of a pH meter: the meter's display drifts between two readings,
 * its probe hangs on a lead from a stand into a beaker on a stirrer plate.
 */
function PhMeter({ id }: { id: IdFn }) {
  return (
    <g>
      <defs>
        <pattern id={id('tiles')} width="22" height="22" patternUnits="userSpaceOnUse">
          <rect width="22" height="22" fill="#e4e9ec" />
          <path d="M0 0.5 H22 M0.5 0 V22" stroke="#c4ccd2" strokeWidth="1" />
        </pattern>
        <linearGradient id={id('bench')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3a4148" />
          <stop offset="100%" stopColor="#22272c" />
        </linearGradient>
        <linearGradient id={id('housing')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f4f6f8" />
          <stop offset="100%" stopColor="#c9d0d7" />
        </linearGradient>
        <linearGradient id={id('lcd')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#c9d8b8" />
          <stop offset="100%" stopColor="#aebf9b" />
        </linearGradient>
        <linearGradient id={id('glass')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.5" />
          <stop offset="30%" stopColor="#ffffff" stopOpacity="0.12" />
          <stop offset="80%" stopColor="#ffffff" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.4" />
        </linearGradient>
        <linearGradient id={id('liquid')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f3b6cf" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#e58fb4" stopOpacity="0.9" />
        </linearGradient>
        <filter id={id('soft')} x="-20%" y="-50%" width="140%" height="200%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
      </defs>

      {/* Tiled lab wall and dark resin bench top */}
      <rect width="320" height="112" fill={`url(#${id('tiles')})`} />
      <rect y="104" width="320" height="8" fill="#9aa4ad" />
      <rect y="112" width="320" height="68" fill={`url(#${id('bench')})`} />

      {/* Shadows on the bench */}
      <ellipse cx="122" cy="150" rx="62" ry="7" fill="#000000" fillOpacity="0.45" filter={`url(#${id('soft')})`} />
      <ellipse cx="236" cy="158" rx="46" ry="6" fill="#000000" fillOpacity="0.45" filter={`url(#${id('soft')})`} />

      {/* Probe stand: base, rod and arm */}
      <rect x="168" y="150" width="34" height="7" rx="2" fill="#5c656e" />
      <rect x="182" y="34" width="4" height="118" fill="#a9b2bb" />
      <rect x="180" y="44" width="58" height="5" rx="2" fill="#8d97a1" />
      <rect x="226" y="40" width="12" height="13" rx="2" fill="#4d565f" />

      {/* Lead from the probe back to the meter */}
      <path d="M232 40 C232 22, 196 18, 178 52 C168 72, 168 86, 162 92" fill="none" stroke="#1c2126" strokeWidth="2.4" strokeLinecap="round" />

      {/* Stirrer plate and beaker */}
      <rect x="196" y="146" width="80" height="12" rx="3" fill="#dfe4e8" stroke="#a6b0b9" strokeWidth="0.8" />
      <circle cx="268" cy="152" r="2.4" fill="#4ad07a" className="sim-anim-led" />
      <path d="M206 92 L206 142 Q206 146 210 146 L262 146 Q266 146 266 142 L266 92" fill="none" stroke="#c5d0d8" strokeWidth="1.4" />
      <path d="M207 112 L265 112 L265 142 Q265 145 262 145 L210 145 Q207 145 207 142 Z" fill={`url(#${id('liquid')})`} />
      <ellipse cx="236" cy="112" rx="29" ry="2.2" fill="#f7cadb" />
      <rect x="206" y="92" width="60" height="54" fill={`url(#${id('glass')})`} />
      <g stroke="#9fb0bc" strokeWidth="0.8">
        <path d="M252 102 H262 M255 112 H262 M252 122 H262 M255 132 H262" />
      </g>
      <text x="262" y="98.5" fontFamily="'Lato', system-ui, sans-serif" fontSize="5.5" fill="#7d8e9a" textAnchor="end">
        250 mL
      </text>

      {/* pH probe: cap, body and glass bulb in the liquid */}
      <rect x="228" y="50" width="8" height="10" rx="1.5" fill="#262c32" />
      <rect x="229" y="60" width="6" height="66" rx="2.5" fill="#e9eef2" fillOpacity="0.9" stroke="#9aa7b2" strokeWidth="0.8" />
      <ellipse cx="232" cy="128" rx="4" ry="5" fill="#dff1f7" fillOpacity="0.85" stroke="#9aa7b2" strokeWidth="0.8" />

      {/* Meter housing */}
      <path d="M66 70 Q66 64 72 64 L172 64 Q178 64 178 70 L182 146 Q182 150 178 150 L62 150 Q58 150 58 146 Z" fill={`url(#${id('housing')})`} stroke="#9aa5b0" strokeWidth="1" />
      <rect x="78" y="74" width="84" height="40" rx="3" fill="#2f363d" />
      <rect x="82" y="77" width="76" height="34" rx="2" fill={`url(#${id('lcd')})`} />

      {/* Reading: two values that cross-fade so the display drifts slightly */}
      <g fontFamily="'Lato', system-ui, sans-serif" fill="#1e2a1a">
        <text x="131" y="102" fontSize="22" fontWeight="700" textAnchor="end" className="sim-anim-ph-a">
          6.84
        </text>
        <text x="131" y="102" fontSize="22" fontWeight="700" textAnchor="end" opacity="0" className="sim-anim-ph-b">
          6.86
        </text>
        <text x="134" y="92" fontSize="8.5" fontWeight="700">
          pH
        </text>
        <text x="134" y="104" fontSize="6">
          25.1°C
        </text>
        <text x="86" y="85" fontSize="5.5">
          READ
        </text>
      </g>

      {/* Keys */}
      <g fontFamily="'Lato', system-ui, sans-serif" fontSize="6" fontWeight="700" fill="#44505c" textAnchor="middle">
        <rect x="80" y="122" width="22" height="12" rx="3" fill="#dfe5ea" stroke="#a3aeb8" strokeWidth="0.7" />
        <text x="91" y="130.2">CAL</text>
        <rect x="109" y="122" width="22" height="12" rx="3" fill="#dfe5ea" stroke="#a3aeb8" strokeWidth="0.7" />
        <text x="120" y="130.2">READ</text>
        <rect x="138" y="122" width="22" height="12" rx="3" fill="#dfe5ea" stroke="#a3aeb8" strokeWidth="0.7" />
        <text x="149" y="130.2">MODE</text>
      </g>
      {/* Bench label tape, no maker name */}
      <rect x="66" y="138" width="34" height="8" rx="1" fill="#f6e38c" />
      <text x="83" y="144" fontFamily="'Caveat', cursive" fontSize="7" fill="#4a3e12" textAnchor="middle">
        Bench 2
      </text>
    </g>
  );
}

/** Direct oscilloscope display feed with a graticule and two moving traces. */
function Scope({ id }: { id: IdFn }) {
  return (
    <g>
      <defs>
        <clipPath id={id('scope-grid-clip')}>
          <rect x="50" y="38" width="220" height="98" rx="2" />
        </clipPath>
        <linearGradient id={id('scope-bg')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0b121a" />
          <stop offset="100%" stopColor="#070c11" />
        </linearGradient>
        <filter id={id('trace-glow')} x="-10%" y="-20%" width="120%" height="140%">
          <feGaussianBlur stdDeviation="1.6" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Instrument display frame */}
      <rect width="320" height="180" fill="#06090e" />
      <rect x="46" y="26" width="228" height="128" rx="4" fill={`url(#${id('scope-bg')})`} stroke="#213142" strokeWidth="1" />

      {/* Top channel header bar (inside middle 70%) */}
      <g fontFamily="monospace" fontSize="7.2" fontWeight="700">
        <rect x="50" y="29" width="54" height="8" rx="1.5" fill="#2b2410" />
        <text x="53" y="35.3" fill="#f5c842">CH1 2.0V/d</text>

        <rect x="108" y="29" width="54" height="8" rx="1.5" fill="#0f2530" />
        <text x="111" y="35.3" fill="#3dd5f3">CH2 1.0V/d</text>

        <text x="172" y="35.3" fill="#9db2c7" fontWeight="400">500 µs/d</text>
        <text x="268" y="35.3" fill="#f5c842" textAnchor="end">T↑ 1.2V</text>
      </g>

      {/* Oscilloscope 10x6 graticule */}
      <rect x="50" y="38" width="220" height="98" fill="#080e14" stroke="#223647" strokeWidth="0.9" />
      <g stroke="#1b3040" strokeWidth="0.7">
        {/* Vertical divisions (every 22 units) */}
        <path d="M72 38 V136 M94 38 V136 M116 38 V136 M138 38 V136 M160 38 V136 M182 38 V136 M204 38 V136 M226 38 V136 M248 38 V136" />
        {/* Horizontal divisions */}
        <path d="M50 54.3 H270 M50 70.6 H270 M50 87 H270 M50 103.3 H270 M50 119.6 H270" />
      </g>
      {/* Center axis brighter hairline + trigger cursor */}
      <path d="M50 87 H270 M160 38 V136" stroke="#294860" strokeWidth="0.9" />
      <path d="M50 76 H270" stroke="#f5c842" strokeOpacity="0.35" strokeWidth="0.7" strokeDasharray="3 3" />

      {/* Animated dual-channel waveforms clipped to graticule (44px exact periodic shift) */}
      <g clipPath={`url(#${id('scope-grid-clip')})`} filter={`url(#${id('trace-glow')})`}>
        <g className="sim-anim-wave">
          {/* Channel 1 (Gold): Smooth sinusoidal / harmonic signal spanning 7 periods for seamless loop */}
          <path
            d="M44 87 C51 54, 59 54, 66 87 C73 120, 81 120, 88 87 C95 54, 103 54, 110 87 C117 120, 125 120, 132 87 C139 54, 147 54, 154 87 C161 120, 169 120, 176 87 C183 54, 191 54, 198 87 C205 120, 213 120, 220 87 C227 54, 235 54, 242 87 C249 120, 257 120, 264 87 C271 54, 279 54, 286 87 C293 120, 301 120, 308 87 C315 54, 323 54, 330 87"
            fill="none"
            stroke="#f5c842"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
          {/* Channel 2 (Cyan): Phase-locked digital clock reference */}
          <path
            d="M44 114 H55 V98 H77 V114 H99 V98 H121 V114 H143 V98 H165 V114 H187 V98 H209 V114 H231 V98 H253 V114 H275 V98 H297 V114 H319 V98 H330"
            fill="none"
            stroke="#3dd5f3"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        </g>
      </g>

      {/* Bottom measurement readout strip */}
      <g fontFamily="monospace" fontSize="7" fill="#9fb5c9">
        <text x="52" y="147">Freq <tspan fill="#e8f1f8">1.00 kHz</tspan></text>
        <text x="128" y="147">Vpp <tspan fill="#f5c842">4.82 V</tspan></text>
        <text x="196" y="147">Duty <tspan fill="#3dd5f3">50.0%</tspan></text>
        <circle cx="264" cy="144.5" r="2.2" fill="#27c468" className="sim-anim-led" />
      </g>
    </g>
  );
}
