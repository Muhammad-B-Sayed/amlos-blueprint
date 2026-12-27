import type { TileArtProps } from '../types';

/**
 * 3D model: Engineering CAD viewport showing the shaded + wireframe assembly
 * corresponding to the physical prototype mock-up, with datum callout and triad.
 */
export function Model3DArt({ id }: TileArtProps) {
  return (
    <g>
      <defs>
        <linearGradient id={id('cad-bg')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2b3747" />
          <stop offset="65%" stopColor="#1d2633" />
          <stop offset="100%" stopColor="#141b24" />
        </linearGradient>
        <linearGradient id={id('cad-top')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#8eb5d9" stopOpacity="0.82" />
          <stop offset="100%" stopColor="#5882ab" stopOpacity="0.72" />
        </linearGradient>
        <linearGradient id={id('cad-front')} x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#618cb5" stopOpacity="0.78" />
          <stop offset="100%" stopColor="#345678" stopOpacity="0.74" />
        </linearGradient>
        <linearGradient id={id('cad-left')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#44688c" stopOpacity="0.78" />
          <stop offset="100%" stopColor="#263e57" stopOpacity="0.76" />
        </linearGradient>
      </defs>

      {/* Engineering CAD viewport backdrop */}
      <rect width="320" height="180" fill={`url(#${id('cad-bg')})`} />

      {/* Isometric construction ground grid */}
      <g stroke="#5c7896" strokeOpacity="0.22" strokeWidth="0.7">
        <path d="M56 126 L160 90 L264 126 L160 162 Z" fill="none" />
        <line x1="82" y1="117" x2="186" y2="153" />
        <line x1="108" y1="108" x2="212" y2="144" />
        <line x1="134" y1="99" x2="238" y2="135" />
        <line x1="82" y1="135" x2="186" y2="99" />
        <line x1="108" y1="144" x2="212" y2="108" />
        <line x1="134" y1="153" x2="238" y2="117" />
      </g>

      {/* Shaded + wireframe 3D isometric assembly (matching MockupArt) inside middle 70% */}
      <g>
        {/* Subtle drop footprint on grid */}
        <polygon points="104,118 184,102 218,118 138,134" fill="#091018" fillOpacity="0.34" />

        {/* Hidden back wireframe edges (dashed) */}
        <g stroke="#6ed0ff" strokeOpacity="0.32" strokeWidth="0.7" strokeDasharray="2.5 2.5" fill="none">
          <path d="M184 50 V96 L104 112 M184 96 L218 112" />
        </g>

        {/* Shaded solid surfaces */}
        <polygon points="104,66 138,82 138,128 104,112" fill={`url(#${id('cad-left')})`} />
        <polygon points="138,82 218,66 218,112 138,128" fill={`url(#${id('cad-front')})`} />
        <polygon points="104,66 184,50 218,66 138,82" fill={`url(#${id('cad-top')})`} />

        {/* Highlighted machined collar & bore feature */}
        <ellipse cx="160" cy="99" rx="18" ry="20" fill="#f08c3a" fillOpacity="0.32" stroke="#ffb366" strokeWidth="1" />
        <ellipse cx="161" cy="99" rx="12.5" ry="14" fill="#16283b" fillOpacity="0.72" stroke="#78dbff" strokeWidth="0.9" />
        <ellipse cx="161" cy="99" rx="7" ry="8" fill="none" stroke="#78dbff" strokeOpacity="0.6" strokeWidth="0.7" strokeDasharray="2 2" />

        {/* Crisp CAD B-rep edge wireframe overlay */}
        <g fill="none" stroke="#85dfff" strokeWidth="0.9" strokeLinejoin="round">
          <polygon points="104,66 184,50 218,66 138,82" />
          <path d="M104 66 V112 L138 128 V82 M218 66 V112 L138 128" />
          {/* Internal elastomer band split lines */}
          <path d="M154 56 L188 72 V118 M176 51.6 L210 67.6 V113.6" strokeOpacity="0.65" />
        </g>

        {/* Animated translucent cross-section inspection plane */}
        <g className="sim-anim-cad-scan">
          <polygon
            points="148,44 188,62 188,126 148,108"
            fill="#47d7ff"
            fillOpacity="0.14"
            stroke="#73e4ff"
            strokeOpacity="0.75"
            strokeWidth="0.9"
          />
        </g>

        {/* Engineering dimension callout inside safe zone */}
        <g stroke="#9fd9f5" strokeOpacity="0.82" strokeWidth="0.8" fill="none">
          <path d="M174 84 L208 42 H256" />
          <circle cx="174" cy="84" r="1.8" fill="#9fd9f5" />
        </g>
        <text x="210" y="39" fontFamily="monospace" fontSize="7.4" fill="#d5eefc">Ø 48.0 ±0.05</text>
      </g>

      {/* Minimal CAD viewport metadata & RGB axis triad inside middle 70% */}
      <g fontFamily="monospace" fontSize="7.4" fill="#9cb5ce">
        <text x="52" y="38" fontWeight="700" fill="#dce8f5">ASM-402  Rev C</text>
        <text x="52" y="48">ISO · Shaded + Edges</text>
      </g>
      <g transform="translate(254 142)" strokeWidth="1.4" strokeLinecap="round" fontFamily="monospace" fontSize="6.5">
        <line x1="0" y1="0" x2="14" y2="5" stroke="#ff6666" />
        <text x="15" y="7" fill="#ff8585">X</text>
        <line x1="0" y1="0" x2="-13" y2="5" stroke="#4be084" />
        <text x="-20" y="7" fill="#6bf09d">Y</text>
        <line x1="0" y1="0" x2="0" y2="-15" stroke="#5caeff" />
        <text x="-2" y="-17" fill="#85c4ff">Z</text>
      </g>
    </g>
  );
}
