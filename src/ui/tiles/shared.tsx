import type { IdFn } from './types';

type SharedDefsProps = {
  id: IdFn;
  isCamera: boolean;
  isBoard: boolean;
  blurry: boolean;
};

/**
 * Shared SVG <defs> for camera sensor grain, lens vignette, and low-pixel-count
 * blurry/blocky crop simulation. Every id is instance-scoped via `id()`.
 */
export function SharedTileDefs({ id, isCamera, isBoard, blurry }: SharedDefsProps) {
  return (
    <defs>
      {isCamera && (
        <>
          {/* Fine monochromatic camera-sensor noise pattern (zero per-frame filter cost) */}
          <pattern id={id('sensor-grain')} width="36" height="36" patternUnits="userSpaceOnUse">
            <rect x="2" y="3" width="1.2" height="1.2" fill="#ffffff" fillOpacity="0.06" />
            <rect x="9" y="1" width="1" height="1" fill="#000000" fillOpacity="0.07" />
            <rect x="17" y="6" width="1.3" height="1.1" fill="#ffffff" fillOpacity="0.05" />
            <rect x="26" y="4" width="1" height="1.2" fill="#000000" fillOpacity="0.06" />
            <rect x="33" y="9" width="1.1" height="1" fill="#ffffff" fillOpacity="0.05" />
            <rect x="5" y="13" width="1" height="1" fill="#000000" fillOpacity="0.06" />
            <rect x="14" y="15" width="1.2" height="1.2" fill="#ffffff" fillOpacity="0.055" />
            <rect x="22" y="12" width="1" height="1" fill="#000000" fillOpacity="0.07" />
            <rect x="30" y="17" width="1.2" height="1" fill="#ffffff" fillOpacity="0.05" />
            <rect x="3" y="23" width="1.1" height="1.2" fill="#ffffff" fillOpacity="0.05" />
            <rect x="11" y="21" width="1" height="1" fill="#000000" fillOpacity="0.065" />
            <rect x="19" y="25" width="1.2" height="1.1" fill="#ffffff" fillOpacity="0.055" />
            <rect x="28" y="23" width="1" height="1" fill="#000000" fillOpacity="0.06" />
            <rect x="34" y="28" width="1.1" height="1.1" fill="#ffffff" fillOpacity="0.05" />
            <rect x="7" y="31" width="1.2" height="1" fill="#000000" fillOpacity="0.06" />
            <rect x="16" y="33" width="1" height="1.2" fill="#ffffff" fillOpacity="0.05" />
            <rect x="24" y="30" width="1.1" height="1.1" fill="#000000" fillOpacity="0.06" />
            <rect x="31" y="34" width="1" height="1" fill="#ffffff" fillOpacity="0.05" />
          </pattern>

          {/* Natural optical lens falloff (gentler on perspective-corrected boards) */}
          <radialGradient id={id('vignette')} cx="50%" cy="48%" r="68%" fx="50%" fy="46%">
            <stop offset="58%" stopColor="#081018" stopOpacity="0" />
            <stop offset="86%" stopColor="#081018" stopOpacity={isBoard ? '0.07' : '0.16'} />
            <stop offset="100%" stopColor="#050a10" stopOpacity={isBoard ? '0.15' : '0.32'} />
          </radialGradient>
        </>
      )}

      {blurry && (
        <>
          {/* Simulates a heavily zoomed low-pixel crop (e.g. 185 px wide):
              softens edges, samples into 8x8 pixel blocks, upscales with smear, and reduces contrast */}
          <filter
            id={id('lowres')}
            x="0"
            y="0"
            width="320"
            height="180"
            filterUnits="userSpaceOnUse"
            colorInterpolationFilters="sRGB"
          >
            <feGaussianBlur in="SourceGraphic" stdDeviation="2.1" edgeMode="duplicate" result="pre" />
            <feFlood x="3" y="3" width="2" height="2" floodColor="#ffffff" result="dot" />
            <feComposite in="dot" in2="dot" operator="over" x="0" y="0" width="8" height="8" result="cell" />
            <feTile in="cell" x="0" y="0" width="320" height="180" result="grid" />
            <feComposite in="pre" in2="grid" operator="in" result="sampled" />
            <feMorphology in="sampled" operator="dilate" radius="3" result="blocks" />
            <feComposite in="blocks" in2="pre" operator="over" result="filled" />
            <feGaussianBlur in="filled" stdDeviation="1.3" edgeMode="duplicate" result="upscaled" />
            <feColorMatrix
              in="upscaled"
              type="matrix"
              values="0.88 0.05 0.05 0 0.01  0.05 0.88 0.05 0 0.01  0.05 0.05 0.88 0 0.01  0 0 0 1 0"
            />
          </filter>

          {/* Subtle macroblock mosaic overlay reinforcing low-resolution pixelation at all tile sizes */}
          <pattern id={id('macroblocks')} width="16" height="16" patternUnits="userSpaceOnUse">
            <rect x="0" y="0" width="8" height="8" fill="#ffffff" fillOpacity="0.06" />
            <rect x="8" y="8" width="8" height="8" fill="#000000" fillOpacity="0.08" />
            <path d="M0 8h16M8 0v16" stroke="#000000" strokeOpacity="0.11" strokeWidth="0.65" />
            <path d="M0 0h16v16H0Z" fill="none" stroke="#ffffff" strokeOpacity="0.05" strokeWidth="0.5" />
          </pattern>
        </>
      )}
    </defs>
  );
}

/** Applied over camera scenes for realistic sensor grain and subtle lens vignette. */
export function CameraOverlay({ id }: { id: IdFn }) {
  return (
    <g pointerEvents="none">
      <rect width="320" height="180" fill={`url(#${id('sensor-grain')})`} />
      <rect width="320" height="180" fill={`url(#${id('vignette')})`} />
    </g>
  );
}

/** Applied over blurry low-pixel crops to make blockiness unmistakably clear. */
export function BlurryOverlay({ id }: { id: IdFn }) {
  return <rect width="320" height="180" fill={`url(#${id('macroblocks')})`} pointerEvents="none" />;
}
