import type { TileArtProps } from '../types';

/**
 * Whiteboard: Perspective-corrected AMLOS board Source from Camera A.
 * Features dry-erase handwriting, probe-orientation diagram, realistic board
 * lighting/sheen, and a see-through faceless trainer standing in front so
 * viewers can read straight through the presenter.
 */
export function WhiteboardArt({ id, deckHint }: TileArtProps) {
  // The ultrasound notes unless the Design on screen is another kind of room.
  const probe = deckHint !== 'neutral';
  return (
    <g>
      <defs>
        <linearGradient id={id('board-surface')} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0%" stopColor="#fdfdf9" />
          <stop offset="52%" stopColor="#f5f6f1" />
          <stop offset="100%" stopColor="#e7eae4" />
        </linearGradient>
        {/* Subtle overhead fluorescent reflection across whiteboard enamel */}
        <radialGradient id={id('board-sheen')} cx="46%" cy="18%" r="58%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.68" />
          <stop offset="55%" stopColor="#ffffff" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#d8dee3" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id('tray-alum')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#d8dfe6" />
          <stop offset="55%" stopColor="#b4bec8" />
          <stop offset="100%" stopColor="#8d98a4" />
        </linearGradient>
        <linearGradient id={id('ghost-fill')} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0%" stopColor="#3c5266" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#26394a" stopOpacity="0.3" />
        </linearGradient>
      </defs>

      {/* Enamel whiteboard surface */}
      <rect width="320" height="180" fill={`url(#${id('board-surface')})`} />
      <rect width="320" height="180" fill={`url(#${id('board-sheen')})`} />

      {/* Subtle erased-marker ghosting streaks for real photographed-board feel */}
      <ellipse cx="105" cy="134" rx="44" ry="9" fill="#b8c4d0" fillOpacity="0.09" />
      <ellipse cx="222" cy="40" rx="34" ry="7" fill="#b8c4d0" fillOpacity="0.07" />

      {/* Thin top & bottom aluminum board bezel */}
      <rect x="0" y="0" width="320" height="5" fill={`url(#${id('tray-alum')})`} />
      <rect x="0" y="172" width="320" height="8" fill={`url(#${id('tray-alum')})`} />
      {/* Dry-erase markers & felt eraser resting on tray */}
      <rect x="114" y="168.5" width="24" height="3.5" rx="1.5" fill="#1d6fb8" />
      <rect x="142" y="168.5" width="24" height="3.5" rx="1.5" fill="#c0392b" />
      <rect x="172" y="166.5" width="22" height="5.5" rx="1" fill="#3a434d" />

      {probe ? (
        <>
        {/* Handwritten notes kept inside middle 70% (x: 48..272, y: 27..153) */}
        <g fontFamily="'Caveat', cursive" fill="#1b3456">
          <text x="50" y="49" fontSize="22" fontWeight="600">Probe orientation</text>
          <path d="M50 53 Q112 51 174 53" fill="none" stroke="#1b3456" strokeOpacity="0.55" strokeWidth="1.5" strokeLinecap="round" />

          <text x="52" y="78" fontSize="16.5" fontWeight="500">1. Marker toward the head</text>
          <text x="52" y="102" fontSize="16.5" fontWeight="500">2. Rock, don&apos;t slide</text>
          <text x="52" y="126" fontSize="16.5" fontWeight="500">3. Watch the wedge move</text>
          <text x="54" y="148" fontSize="13.5" fill="#3f5d7d" fontWeight="500">Depth: 12 cm · practice model</text>
        </g>

        {/* Hand-drawn dry-erase ultrasound wedge & rocking-angle diagram */}
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          {/* Curvilinear wedge sketch in dry-erase blue */}
          <path d="M234 49 L204 114 Q234 128 264 114 Z" stroke="#1d6fb8" strokeWidth="2.1" />
          {/* Center axis dashed line */}
          <path d="M234 49 L234 121" stroke="#1d6fb8" strokeOpacity="0.5" strokeWidth="1.3" strokeDasharray="3 3" />
          {/* Probe block sketched at apex */}
          <rect x="225" y="37" width="18" height="10" rx="3" stroke="#1d3557" strokeWidth="1.8" />
          {/* Marker indicator dot in red */}
          <circle cx="222" cy="43" r="2.6" fill="#c0392b" stroke="none" />
          {/* Curved rocking motion arrow in red */}
          <path d="M206 135 Q234 148 260 132" stroke="#c0392b" strokeWidth="2" />
          <path d="M254 129 L261 131.5 L258 139" stroke="#c0392b" strokeWidth="2" />
          <path d="M212 132 L205 135 L208 142" stroke="#c0392b" strokeWidth="2" />
        </g>

        </>
      ) : (
        <>
          {/* Plain session notes for any other room */}
          <g fontFamily="'Caveat', cursive" fill="#1b3456">
            <text x="50" y="49" fontSize="22" fontWeight="600">Today&apos;s session</text>
            <path d="M50 53 Q108 51 166 53" fill="none" stroke="#1b3456" strokeOpacity="0.55" strokeWidth="1.5" strokeLinecap="round" />
            <text x="52" y="78" fontSize="16.5" fontWeight="500">1. Watch the demonstration</text>
            <text x="52" y="102" fontSize="16.5" fontWeight="500">2. Ask as we go</text>
            <text x="52" y="126" fontSize="16.5" fontWeight="500">3. Then try it yourself</text>
            <text x="54" y="148" fontSize="13.5" fill="#3f5d7d" fontWeight="500">Questions at the end</text>
          </g>
          {/* Three steps in boxes, joined by arrows */}
          <g fill="none" strokeLinecap="round" strokeLinejoin="round" stroke="#1d6fb8" strokeWidth="2">
            <rect x="212" y="40" width="46" height="20" rx="3" />
            <rect x="212" y="76" width="46" height="20" rx="3" />
            <rect x="212" y="112" width="46" height="20" rx="3" stroke="#c0392b" />
            <path d="M235 61 L235 74 M231 70 L235 75 L239 70" stroke="#1d3557" strokeWidth="1.6" />
            <path d="M235 97 L235 110 M231 106 L235 111 L239 106" stroke="#1d3557" strokeWidth="1.6" />
          </g>
        </>
      )}

      {/* See-through faceless trainer silhouette in front of the right half of the board */}
      <g className="sim-anim-ghost">
        {/* Soft translucent torso, raised pointing arm, neck, and plain faceless head */}
        <g fill={`url(#${id('ghost-fill')})`} stroke="#2d4459" strokeOpacity="0.18" strokeWidth="1.2">
          {/* Shoulders & torso */}
          <path d="M174 182 C178 126, 200 112, 226 112 C252 112, 272 128, 276 182 Z" />
          {/* Raised arm gesturing subtly toward diagram */}
          <path d="M192 128 C184 112, 182 96, 188 86 C192 80, 198 83, 197 92 C196 102, 201 114, 208 122 Z" />
          {/* Neck */}
          <rect x="217" y="95" width="18" height="20" rx="7" />
          {/* Plain faceless head */}
          <ellipse cx="226" cy="77" rx="20" ry="24" />
        </g>
        {/* Subtle translucent outline halo (makes the AMLOS see-through effect legible) */}
        <ellipse cx="226" cy="77" rx="20" ry="24" fill="none" stroke="#ffffff" strokeOpacity="0.35" strokeWidth="1" />
      </g>
    </g>
  );
}
