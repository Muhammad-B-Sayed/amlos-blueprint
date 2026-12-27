import type { TileArtProps } from '../types';

/**
 * Bench hands: a tight crop on the lecturer's gloved hands during a titration. One hand
 * turns the burette tap, the other swirls the flask over a white tile; a drop falls between.
 */
export function BenchHandsArt({ id, subject }: TileArtProps) {
  if (subject === 'neutral') return <PlainHands id={id} />;
  return (
    <g>
      <defs>
        <pattern id={id('tiles')} width="30" height="30" patternUnits="userSpaceOnUse">
          <rect width="30" height="30" fill="#dfe5e9" />
          <path d="M0 0.5 H30 M0.5 0 V30" stroke="#c2cad0" strokeWidth="1.2" />
        </pattern>
        <linearGradient id={id('bench')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3e464e" />
          <stop offset="100%" stopColor="#1f2429" />
        </linearGradient>
        <linearGradient id={id('glove')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#8cb6ef" />
          <stop offset="60%" stopColor="#5d8fdc" />
          <stop offset="100%" stopColor="#3f6fbd" />
        </linearGradient>
        <linearGradient id={id('glass')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.6" />
          <stop offset="30%" stopColor="#ffffff" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.45" />
        </linearGradient>
        <linearGradient id={id('liquid')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f5b9d3" />
          <stop offset="100%" stopColor="#e584ad" />
        </linearGradient>
        <filter id={id('soft')} x="-20%" y="-50%" width="140%" height="200%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
      </defs>

      {/* Wall tiles behind, bench and white titration tile */}
      <rect width="320" height="92" fill={`url(#${id('tiles')})`} />
      <rect y="88" width="320" height="92" fill={`url(#${id('bench')})`} />
      <path d="M92 150 L236 150 L252 180 L76 180 Z" fill="#f4f6f7" />
      <ellipse cx="160" cy="168" rx="52" ry="7" fill="#000000" fillOpacity="0.25" filter={`url(#${id('soft')})`} />

      {/* Burette with blue tap */}
      <rect x="152" y="-4" width="16" height="70" fill="#f6f9fb" fillOpacity="0.45" stroke="#9fb0bc" strokeWidth="1" />
      <rect x="154" y="-4" width="12" height="68" fill="#cfe6f3" fillOpacity="0.7" />
      <g stroke="#6f7c88" strokeWidth="0.8">
        <path d="M152 10 H159 M152 22 H162 M152 34 H159 M152 46 H162 M152 58 H159" />
      </g>
      <text x="171" y="25" fontFamily="'Lato', system-ui, sans-serif" fontSize="7" fill="#4d5966">
        12
      </text>
      <rect x="146" y="64" width="28" height="8" rx="2" fill="#2f7fd6" />
      <path d="M157 72 L157 86 L163 86 L163 72 Z" fill="#e3edf3" stroke="#9aa7b2" strokeWidth="0.7" />
      <ellipse cx="160" cy="92" rx="2" ry="2.8" fill="#c7e4f5" className="sim-anim-drip" />

      {/* Left gloved hand turning the tap */}
      <g fill={`url(#${id('glove')})`} stroke="#2f5592" strokeWidth="0.9">
        <path d="M-10 92 C20 80, 60 70, 96 66 L138 62 Q148 62 148 68 Q148 74 138 75 L104 80 C80 86, 40 104, -10 118 Z" />
        <rect x="118" y="56" width="32" height="9" rx="4.5" />
        <rect x="120" y="73" width="26" height="8" rx="4" />
      </g>
      <path d="M-10 96 C18 86, 36 80, 50 78" fill="none" stroke="#ffffff" strokeOpacity="0.25" strokeWidth="2" />

      {/* Conical flask swirled by the right hand */}
      <g className="sim-anim-swirl">
        <path d="M148 98 L172 98 L172 116 L206 158 Q210 164 202 164 L118 164 Q110 164 114 158 L148 116 Z" fill="none" stroke="#bccad4" strokeWidth="1.4" />
        <path d="M134 135 L186 135 L205 159 Q207 163 202 163 L118 163 Q113 163 115 159 Z" fill={`url(#${id('liquid')})`} />
        <ellipse cx="160" cy="135" rx="26" ry="2.4" fill="#f9d2e3" />
        <path d="M148 98 L172 98 L172 116 L206 158 Q210 164 202 164 L118 164 Q110 164 114 158 L148 116 Z" fill={`url(#${id('glass')})`} />
        <g fill={`url(#${id('glove')})`} stroke="#2f5592" strokeWidth="0.9">
          <path d="M330 120 C300 118, 250 112, 214 108 L178 104 Q170 104 170 110 Q170 116 178 117 L206 122 C240 130, 290 146, 330 150 Z" />
          <rect x="166" y="98" width="30" height="9" rx="4.5" />
          <rect x="168" y="112" width="26" height="8" rx="4" />
        </g>
      </g>
    </g>
  );
}

/**
 * Plain hands at the bench for any room: seen from above, two gloved hands work on a small part
 * on a cutting mat. One hand steadies the part, the other touches a slim pen tool to it.
 */
function PlainHands({ id }: Pick<TileArtProps, 'id'>) {
  const grid = [];
  for (let x = 64; x < 268; x += 12) grid.push(`M${x} 14 V170`);
  for (let y = 26; y < 170; y += 12) grid.push(`M52 ${y} H268`);
  return (
    <g>
      <defs>
        <linearGradient id={id('wood')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#b8946b" />
          <stop offset="100%" stopColor="#8a6a49" />
        </linearGradient>
        <linearGradient id={id('mat')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3f7a68" />
          <stop offset="100%" stopColor="#2c5a4d" />
        </linearGradient>
        <linearGradient id={id('glove')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#4f82d0" />
          <stop offset="45%" stopColor="#7ba6e6" />
          <stop offset="100%" stopColor="#4a7bc6" />
        </linearGradient>
        <linearGradient id={id('sleeve')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#3a4654" />
          <stop offset="50%" stopColor="#56677a" />
          <stop offset="100%" stopColor="#36424f" />
        </linearGradient>
        <linearGradient id={id('part')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e3e8ec" />
          <stop offset="100%" stopColor="#b9c2ca" />
        </linearGradient>
        <linearGradient id={id('handle')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#a9461c" />
          <stop offset="45%" stopColor="#e47a40" />
          <stop offset="100%" stopColor="#9a3f18" />
        </linearGradient>
        <linearGradient id={id('steel')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#8c97a1" />
          <stop offset="50%" stopColor="#eef2f5" />
          <stop offset="100%" stopColor="#8c97a1" />
        </linearGradient>
        <radialGradient id={id('lamp')} cx="50%" cy="45%" r="60%">
          <stop offset="0%" stopColor="#fff3d0" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#fff3d0" stopOpacity="0" />
        </radialGradient>
        <filter id={id('soft')} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
      </defs>

      {/* Wooden bench top with a green cutting mat */}
      <rect width="320" height="180" fill={`url(#${id('wood')})`} />
      <path d="M0 44 H320 M0 92 H320 M0 140 H320" stroke="#5e4630" strokeOpacity="0.3" strokeWidth="1" />
      <path d="M20 20 C60 24, 90 16, 130 22 M190 112 C230 118, 270 108, 310 114" fill="none" stroke="#5e4630" strokeOpacity="0.14" strokeWidth="0.8" />
      <rect x="52" y="14" width="216" height="156" rx="6" fill={`url(#${id('mat')})`} />
      <path d={grid.join(' ')} stroke="#a7dcc9" strokeOpacity="0.16" strokeWidth="0.6" />
      <path d="M100 14 V170 M160 14 V170 M220 14 V170 M52 62 H268 M52 122 H268" stroke="#a7dcc9" strokeOpacity="0.28" strokeWidth="0.8" />
      <rect x="52" y="14" width="216" height="156" rx="6" fill="none" stroke="#1f4037" strokeWidth="1" />
      <rect width="320" height="180" fill={`url(#${id('lamp')})`} />

      {/* Small generic part in the middle of the mat */}
      <rect x="128" y="54" width="68" height="54" rx="7" fill="#000000" fillOpacity="0.3" filter={`url(#${id('soft')})`} />
      <rect x="126" y="52" width="68" height="54" rx="7" fill="#7d8892" />
      <rect x="126" y="49" width="68" height="52" rx="7" fill={`url(#${id('part')})`} stroke="#6c7782" strokeWidth="0.8" />
      <path d="M133 51 H187" stroke="#ffffff" strokeOpacity="0.7" strokeWidth="1" strokeLinecap="round" />
      <g fill="#9aa5af" stroke="#6c7782" strokeWidth="0.6">
        <circle cx="133" cy="56" r="2.2" />
        <circle cx="187" cy="56" r="2.2" />
        <circle cx="133" cy="94" r="2.2" />
        <circle cx="187" cy="94" r="2.2" />
      </g>
      <rect x="140" y="58" width="30" height="14" rx="2" fill="#3e4851" stroke="#2a3138" strokeWidth="0.6" />
      <path d="M143 61 H160" stroke="#ffffff" strokeOpacity="0.18" strokeWidth="1.2" strokeLinecap="round" />
      <circle cx="181" cy="65" r="2.6" fill="#4ad07a" className="sim-anim-led" />
      <circle cx="160" cy="84" r="4.4" fill="#c7cfd6" stroke="#6c7782" strokeWidth="0.8" />
      <path d="M157.6 84 H162.4 M160 81.6 V86.4" stroke="#59636c" strokeWidth="0.9" />

      {/* Left hand steadies the part from its lower left corner */}
      <g transform="translate(116 132) rotate(28) scale(-1 1)">
        <Glove id={id} />
      </g>

      {/* Right hand touches the pen tool to the part */}
      <g className="sim-anim-breathe">
        <g transform="translate(210 154) rotate(-30)">
          <Glove id={id} pen />
        </g>
      </g>
    </g>
  );
}

/**
 * One gloved hand seen from above, in its own frame: wrist at 0,0, fingers pointing up, thumb on
 * the left. With `pen`, a slim tool runs along the index finger, held under the thumb.
 */
function Glove({ id, pen = false }: Pick<TileArtProps, 'id'> & { pen?: boolean }) {
  const palm = 'M-10 2 C-11 -12, -11.5 -26, -11 -38 C-10.5 -50, -7 -56, -0.5 -56 C6 -56, 10.5 -50, 10.5 -38 C10.5 -26, 10.5 -12, 10 2 Z';
  const thumb = 'M-9.5 -8 C-15 -14, -18.5 -26, -18 -36 C-17.8 -42, -12.5 -42.5, -12 -37 C-11.5 -30, -10.5 -24, -8 -19 Z';
  return (
    <g>
      <g transform="translate(4 5)" fill="#000000" fillOpacity="0.28" filter={`url(#${id('soft')})`}>
        <path d={palm} />
        <path d={thumb} />
        <path d="M-13 4 L13 4 L16 110 L-16 110 Z" />
        {pen && <rect x="-12" y="-84" width="5" height="76" rx="2.5" />}
      </g>
      <path d="M-13 4 L13 4 L16 110 L-16 110 Z" fill={`url(#${id('sleeve')})`} />
      <path d="M-13 10 Q0 13 13 10" fill="none" stroke="#2a333d" strokeOpacity="0.6" strokeWidth="1" />
      <g fill={`url(#${id('glove')})`} stroke="#2f5592" strokeWidth="0.9" strokeLinejoin="round">
        <rect x="-12" y="-4" width="24" height="10" rx="3" />
        <path d={palm} />
      </g>
      <g fill="none" stroke="#2f5592" strokeLinecap="round">
        <path d="M-5 -53.5 V-41 M0.5 -55 V-41 M5.5 -53.5 V-41" strokeOpacity="0.45" strokeWidth="0.9" />
        <path d="M-10 -36 Q0 -39 10.5 -36" strokeOpacity="0.2" strokeWidth="0.9" />
      </g>
      <path d="M-6.5 -6 C-7.5 -18, -7 -32, -4 -46" fill="none" stroke="#ffffff" strokeOpacity="0.3" strokeWidth="2" strokeLinecap="round" />
      {pen && (
        <g>
          <path d="M-9.5 -78 L-8.5 -86 L-7.5 -78 Z" fill="#59636c" />
          <rect x="-10.5" y="-80" width="4" height="30" rx="1" fill={`url(#${id('steel')})`} />
          <rect x="-12.5" y="-52" width="8" height="44" rx="3.5" fill={`url(#${id('handle')})`} stroke="#7a3112" strokeWidth="0.6" />
          <path d="M-10.5 -48 V-14" stroke="#ffffff" strokeOpacity="0.3" strokeWidth="1.2" strokeLinecap="round" />
        </g>
      )}
      <path d={thumb} fill={`url(#${id('glove')})`} stroke="#2f5592" strokeWidth="0.9" strokeLinejoin="round" />
    </g>
  );
}
