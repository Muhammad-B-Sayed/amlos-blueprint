import type { TileArtProps } from '../types';

/**
 * Scan image: Direct console UVC capture showing a B-mode greyscale curvilinear
 * ultrasound fan with moving acoustic speckle and internal practice-model targets
 * locked to the same 5.6s sweep cycle as ProbeHandArt.
 */
export function ScanImageArt({ id }: TileArtProps) {
  return (
    <g>
      <defs>
        {/* Curvilinear sector clipping region squarely inside the middle 70% safe zone */}
        <clipPath id={id('fan-clip')}>
          <path d="M137 26 Q160 32 183 26 L254 134 Q160 166 66 134 Z" />
        </clipPath>

        {/* Radial B-mode depth brightness & attenuation */}
        <radialGradient id={id('fan-base')} cx="50%" cy="10%" r="82%">
          <stop offset="0%" stopColor="#35404b" />
          <stop offset="28%" stopColor="#26303a" />
          <stop offset="68%" stopColor="#171e25" />
          <stop offset="100%" stopColor="#090d11" />
        </radialGradient>

        {/* Depth fade along far field */}
        <linearGradient id={id('depth-fade')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#000000" stopOpacity="0.18" />
          <stop offset="18%" stopColor="#000000" stopOpacity="0" />
          <stop offset="76%" stopColor="#000000" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.72" />
        </linearGradient>

        {/* Bright posterior acoustic enhancement beneath the anechoic cyst */}
        <linearGradient id={id('post-enhance')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#d7e4ef" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#d7e4ef" stopOpacity="0" />
        </linearGradient>

        {/* Greyscale LUT vertical wedge */}
        <linearGradient id={id('lut-bar')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#eef4f9" />
          <stop offset="50%" stopColor="#6f7b86" />
          <stop offset="100%" stopColor="#0d1217" />
        </linearGradient>

        {/* Fine granular ultrasound parenchyma speckle pattern A (static tile, GPU-drifted) */}
        <pattern id={id('speckle-a')} width="28" height="24" patternUnits="userSpaceOnUse">
          <rect x="1" y="2" width="2.2" height="1.1" fill="#dbe6ef" fillOpacity="0.36" />
          <rect x="6" y="1" width="1.6" height="1.2" fill="#0b0f14" fillOpacity="0.55" />
          <rect x="11" y="4" width="2.6" height="1.1" fill="#c7d5e2" fillOpacity="0.32" />
          <rect x="18" y="2" width="1.8" height="1.3" fill="#eef5fa" fillOpacity="0.28" />
          <rect x="23" y="5" width="2.4" height="1" fill="#090d12" fillOpacity="0.5" />
          <rect x="3" y="8" width="2.8" height="1.2" fill="#b9c8d6" fillOpacity="0.3" />
          <rect x="9" y="10" width="1.9" height="1.1" fill="#e5eff7" fillOpacity="0.34" />
          <rect x="15" y="9" width="2.2" height="1.4" fill="#080c10" fillOpacity="0.58" />
          <rect x="21" y="11" width="2.5" height="1.1" fill="#d0dde8" fillOpacity="0.32" />
          <rect x="2" y="15" width="2.1" height="1.2" fill="#0a0e13" fillOpacity="0.5" />
          <rect x="7" y="16" width="2.7" height="1.1" fill="#dce7f0" fillOpacity="0.35" />
          <rect x="14" y="14" width="1.8" height="1.1" fill="#c3d1de" fillOpacity="0.28" />
          <rect x="19" y="17" width="2.4" height="1.2" fill="#0c1117" fillOpacity="0.52" />
          <rect x="25" y="15" width="2.2" height="1.1" fill="#e2ecf5" fillOpacity="0.3" />
          <rect x="4" y="21" width="2.5" height="1.1" fill="#cbd8e4" fillOpacity="0.32" />
          <rect x="12" y="20" width="2.1" height="1.2" fill="#070a0e" fillOpacity="0.55" />
          <rect x="18" y="22" width="2.8" height="1" fill="#d8e4ee" fillOpacity="0.3" />
          <rect x="24" y="20" width="1.7" height="1.2" fill="#b4c4d2" fillOpacity="0.28" />
        </pattern>

        {/* Secondary offset acoustic speckle pattern B for shimmering depth */}
        <pattern id={id('speckle-b')} width="22" height="18" patternUnits="userSpaceOnUse">
          <rect x="2" y="1" width="1.8" height="1" fill="#e8f1f8" fillOpacity="0.34" />
          <rect x="8" y="4" width="2.4" height="1.2" fill="#06090c" fillOpacity="0.48" />
          <rect x="15" y="2" width="2.1" height="1.1" fill="#d2dfe9" fillOpacity="0.3" />
          <rect x="4" y="8" width="2.6" height="1" fill="#c6d4e0" fillOpacity="0.28" />
          <rect x="11" y="9" width="1.9" height="1.2" fill="#f0f6fb" fillOpacity="0.32" />
          <rect x="18" y="7" width="2" height="1.1" fill="#080c10" fillOpacity="0.5" />
          <rect x="1" y="13" width="2.2" height="1.1" fill="#090d12" fillOpacity="0.45" />
          <rect x="7" y="14" width="2.4" height="1.1" fill="#dbe6f0" fillOpacity="0.34" />
          <rect x="14" y="15" width="2.1" height="1" fill="#c2d0dc" fillOpacity="0.3" />
          <rect x="19" y="13" width="1.8" height="1.2" fill="#e4eef7" fillOpacity="0.3" />
        </pattern>

        <filter id={id('echo-soft')} x="-15%" y="-15%" width="130%" height="130%">
          <feGaussianBlur stdDeviation="2.8" />
        </filter>
      </defs>

      {/* Deep clinical monitor screen background */}
      <rect width="320" height="180" fill="#05070a" />

      {/* Active curvilinear ultrasound sector */}
      <g clipPath={`url(#${id('fan-clip')})`}>
        <rect x="60" y="22" width="200" height="145" fill={`url(#${id('fan-base')})`} />

        {/* Subtle radial scan lines from transducer crystal array */}
        <g stroke="#9bb0c2" strokeOpacity="0.06" strokeWidth="0.7">
          <path d="M160 0 L84 156 M160 0 L108 160 M160 0 L134 162 M160 0 L160 164 M160 0 L186 162 M160 0 L212 160 M160 0 L236 156" />
        </g>

        {/* Near-field skin/gel reverberation arc */}
        <path
          d="M124 41 Q160 49 196 41"
          fill="none"
          stroke="#dfe9f2"
          strokeOpacity="0.42"
          strokeWidth="3.2"
          filter={`url(#${id('echo-soft')})`}
        />

        {/* Shallow tissue layer & hyperechoic interface moving in step with probe */}
        <g transform="translate(160 88)">
          <g className="sim-anim-scan-shallow">
            <g transform="translate(-160 -88)">
              {/* Bright curved fascial / diaphragm echo band */}
              <path
                d="M78 82 Q158 58 242 84"
                fill="none"
                stroke="#edf4fa"
                strokeOpacity="0.62"
                strokeWidth="4.8"
                filter={`url(#${id('echo-soft')})`}
              />
              <path
                d="M90 88 Q160 68 232 90"
                fill="none"
                stroke="#b7c6d4"
                strokeOpacity="0.34"
                strokeWidth="2.4"
                filter={`url(#${id('echo-soft')})`}
              />
              {/* Smaller shallow hypoechoic vessel cross-section */}
              <ellipse
                cx="198"
                cy="74"
                rx="10"
                ry="6.5"
                fill="#06080b"
                fillOpacity="0.76"
                filter={`url(#${id('echo-soft')})`}
              />
            </g>
          </g>
        </g>

        {/* Deeper phantom target structures with realistic parallax & posterior enhancement */}
        <g className="sim-anim-scan-deep">
          {/* Posterior acoustic enhancement glow below primary cyst */}
          <path
            d="M134 114 L182 114 L196 154 L120 154 Z"
            fill={`url(#${id('post-enhance')})`}
            filter={`url(#${id('echo-soft')})`}
          />
          {/* Primary anechoic phantom cyst / vessel */}
          <ellipse
            cx="158"
            cy="108"
            rx="23"
            ry="13"
            fill="#030507"
            fillOpacity="0.88"
            filter={`url(#${id('echo-soft')})`}
          />
          {/* Bright specular anterior & posterior wall reflections */}
          <path
            d="M142 97 Q158 93 174 97"
            fill="none"
            stroke="#eef5fc"
            strokeOpacity="0.58"
            strokeWidth="2.2"
            filter={`url(#${id('echo-soft')})`}
          />
          <path
            d="M144 120 Q158 123 172 120"
            fill="none"
            stroke="#e4eef8"
            strokeOpacity="0.48"
            strokeWidth="2"
            filter={`url(#${id('echo-soft')})`}
          />
          {/* Echogenic calibration pin target */}
          <circle cx="114" cy="116" r="3" fill="#f0f7fd" fillOpacity="0.72" filter={`url(#${id('echo-soft')})`} />
        </g>

        {/* Moving acoustic speckle layers (GPU-composited pattern drift + subtle shimmer) */}
        <g className="sim-anim-scan-speckle">
          <rect x="44" y="18" width="232" height="154" fill={`url(#${id('speckle-a')})`} />
          <g className="sim-anim-scan-shimmer">
            <rect x="44" y="18" width="232" height="154" fill={`url(#${id('speckle-b')})`} />
          </g>
        </g>

        {/* Natural depth attenuation fade */}
        <rect x="60" y="22" width="200" height="145" fill={`url(#${id('depth-fade')})`} />
      </g>

      {/* Subtle curvilinear sector frame outline & orientation dot */}
      <path
        d="M137 26 Q160 32 183 26 L254 134 Q160 166 66 134 Z"
        fill="none"
        stroke="#4f6c82"
        strokeOpacity="0.42"
        strokeWidth="0.9"
      />
      <circle cx="134" cy="30" r="2.2" fill="#7fd1ff" />

      {/* Clinical console telemetry kept cleanly inside middle-safe zone (x: 48..272, y: 27..153) */}
      <g fill="#83cef5" fontFamily="'Lato', system-ui, sans-serif" fontSize="8">
        <text x="50" y="38" fontWeight="700">C5-2  Abdomen</text>
        <text x="50" y="48" fillOpacity="0.82">Depth 12 cm</text>
        <text x="50" y="58" fillOpacity="0.72">MI 0.8  30 Hz</text>
        <text x="270" y="150" textAnchor="end" fillOpacity="0.78">Practice model</text>
      </g>

      {/* Left greyscale LUT bar */}
      <rect x="50" y="74" width="4.5" height="44" rx="1" fill={`url(#${id('lut-bar')})`} stroke="#455869" strokeWidth="0.6" />

      {/* Right depth scale ruler & focal zone indicator */}
      <g stroke="#7fd1ff" strokeOpacity="0.68" strokeWidth="0.9">
        <path d="M266 34 V138" />
        <path d="M262 34 H266 M263 51 H266 M261 68 H266 M263 86 H266 M261 103 H266 M263 121 H266 M261 138 H266" />
      </g>
      <polygon points="260,86 255,83 255,89" fill="#7fd1ff" fillOpacity="0.85" />
      <g fill="#7fd1ff" fillOpacity="0.82" fontFamily="'Lato', system-ui, sans-serif" fontSize="7.5" textAnchor="end">
        <text x="258" y="71">4</text>
        <text x="258" y="106">8</text>
        <text x="258" y="140">12</text>
      </g>
    </g>
  );
}
