import type { Template } from '../../contract';

// Small top-down-ish room sketches, one per template. Objects only, no people.
const BOARD = '#f7f8fa';
const WALL = '#3b3d43';
const WOOD = '#8a7356';
const CAM = '#2d6bff';

function Camera({ x, y, rot }: { x: number; y: number; rot: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot})`}>
      <path d="M0 0 L26 -9 L26 9 Z" fill={CAM} fillOpacity={0.18} />
      <rect x={-5} y={-4} width={9} height={8} rx={2} fill={CAM} />
    </g>
  );
}

export function TemplatePicture({ template }: { template: Template }) {
  return (
    <svg className="st-pic" viewBox="0 0 160 84" role="img" aria-label={`Sketch of a ${template} room`}>
      <rect x={4} y={4} width={152} height={76} rx={6} fill="#25272b" stroke={WALL} strokeWidth={2} />
      {template === 'hands-on-training' && (
        <>
          <rect x={56} y={10} width={48} height={5} rx={2} fill={BOARD} />
          <rect x={60} y={34} width={40} height={22} rx={4} fill="#5d7d8f" />
          <ellipse cx={80} cy={45} rx={12} ry={6} fill="#a9cbd9" />
          <rect x={106} y={38} width={12} height={14} rx={2} fill="#4a4d55" />
          <rect x={108} y={40} width={8} height={6} fill="#27c468" fillOpacity={0.7} />
          <Camera x={80} y={74} rot={-90} />
          <Camera x={10} y={45} rot={0} />
        </>
      )}
      {template === 'classroom' && (
        <>
          <rect x={40} y={10} width={80} height={6} rx={2} fill={BOARD} />
          <path d="M52 13h20M80 13h28" stroke="#1f2937" strokeWidth={1.2} />
          {[30, 44, 58].map((y) =>
            [36, 60, 84, 108].map((x) => <rect key={`${x}-${y}`} x={x} y={y} width={16} height={7} rx={1.5} fill={WOOD} />),
          )}
          <Camera x={80} y={76} rot={-90} />
        </>
      )}
      {template === 'design-review' && (
        <>
          <rect x={44} y={26} width={72} height={34} rx={14} fill={WOOD} />
          <path d="M72 50 L80 34 L92 38 L88 52 Z" fill="#c6d0d7" stroke="#e3e9ed" strokeWidth={1} />
          <path d="M80 34 L84 47 L72 50 M84 47 L88 52" stroke="#8a97a3" strokeWidth={1} fill="none" />
          <rect x={128} y={20} width={5} height={44} rx={2} fill={BOARD} />
          <Camera x={80} y={10} rot={90} />
          <Camera x={16} y={70} rot={-40} />
        </>
      )}
    </svg>
  );
}
