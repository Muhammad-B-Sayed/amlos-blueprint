// Pictures drawn on a canvas at run time: faint board writing, a simulated ultrasound picture, a slide,
// a test chart, and the soft shadow and corner shading textures. Seeded, so every run looks the same.
// None of it is real content or a real person.

type G = CanvasRenderingContext2D;

export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

/** Wavy pen strokes that read as handwriting from a distance. */
function scribble(g: G, x: number, y: number, w: number, size: number, r: () => number) {
  g.beginPath();
  let px = x;
  g.moveTo(px, y);
  while (px < x + w) {
    const word = size * (1.5 + r() * 4);
    const end = Math.min(x + w, px + word);
    for (let q = px; q < end; q += size * 0.35) g.lineTo(q, y + Math.sin(q * 0.9 + r() * 2) * size * 0.35 - (r() > 0.85 ? size * 0.5 : 0));
    px = end + size * (0.6 + r() * 0.6);
    g.moveTo(px, y);
  }
  g.stroke();
}

export function drawWhiteboard(g: G, w: number, h: number) {
  g.fillStyle = '#f7f8f8';
  g.fillRect(0, 0, w, h);
  const unit = Math.min(w / 2, h);
  const text = (value: string, x: number, y: number, scale: number, color: string) => {
    g.fillStyle = color;
    g.font = `${scale * unit}px sans-serif`;
    g.fillText(value, w * x, h * y, w * 0.43);
  };
  text('Session plan', 0.06, 0.2, 0.098, '#254b65');
  g.lineWidth = unit * 0.007;
  g.strokeStyle = '#527e89';
  g.beginPath();
  g.moveTo(w * 0.06, h * 0.245);
  g.lineTo(w * 0.45, h * 0.245);
  g.stroke();
  ['Set up', 'Demonstrate', 'Review'].forEach((label, i) => {
    text(label, 0.11, 0.43 + i * 0.17, 0.066, '#374b54');
    g.strokeRect(w * 0.063, h * (0.38 + i * 0.17), unit * 0.04, unit * 0.04);
  });
  // An elevation sketch with a dimension line under it.
  const x = w * 0.57, y = h * 0.36, width = w * 0.34, height = h * 0.30;
  g.strokeRect(x, y, width, height);
  g.strokeRect(x + width * 0.12, y + height * 0.19, width * 0.53, height * 0.39);
  g.strokeRect(x + width * 0.77, y + height * 0.17, width * 0.16, height * 0.83);
  g.beginPath();
  g.moveTo(x, h * 0.77); g.lineTo(x + width, h * 0.77);
  for (const end of [x, x + width]) {
    g.moveTo(end, h * 0.74); g.lineTo(end, h * 0.8);
  }
  g.stroke();
}

export function drawChalkboard(g: G, w: number, h: number) {
  const r = rng(11);
  g.fillStyle = '#26332d';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 14; i++) {
    g.fillStyle = `rgba(200,210,205,${0.02 + r() * 0.03})`;
    g.beginPath();
    g.ellipse(r() * w, r() * h, w * (0.05 + r() * 0.12), h * (0.05 + r() * 0.1), r(), 0, Math.PI * 2);
    g.fill();
  }
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(235,238,232,0.55)';
  const u = w / 100;
  g.lineWidth = u * 0.3;
  scribble(g, 5 * u, h * 0.16, 30 * u, u * 1.2, r);
  for (let i = 0; i < 5; i++) scribble(g, 5 * u, h * (0.32 + i * 0.12), (14 + r() * 26) * u, u * 0.9, r);
  // A plotted curve and axes.
  g.beginPath();
  g.moveTo(60 * u, h * 0.15);
  g.lineTo(60 * u, h * 0.8);
  g.lineTo(92 * u, h * 0.8);
  g.stroke();
  g.beginPath();
  for (let i = 0; i <= 30; i++) {
    const x = 60 * u + i * u;
    const y = h * 0.78 - Math.sin(i / 9) * h * 0.45;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.stroke();
}

export function drawChart(g: G, w: number, h: number) {
  g.fillStyle = '#f4f3ee';
  g.fillRect(0, 0, w, h);
  const unit = Math.min(w, h);
  g.fillStyle = '#24282a';
  g.font = `600 ${unit * 0.074}px sans-serif`;
  g.fillText('Test chart', 0.055 * w, 0.15 * h);
  // Square line-pair patches at increasing spatial frequencies, in both orientations.
  const patch = Math.min(w * 0.19, h * 0.27);
  for (let col = 0; col < 4; col++) {
    const pairs = 3 + col * 2;
    const stripe = patch / (pairs * 2);
    const x = w * (0.055 + 0.23 * col);
    for (let i = 0; i < pairs; i++) {
      g.fillRect(x + 2 * i * stripe, h * 0.22, stripe, patch);
      g.fillRect(x, h * 0.53 + 2 * i * stripe, patch, stripe);
    }
  }
  for (let i = 0; i < 10; i++) {
    const tone = Math.round(i * 25);
    g.fillStyle = `rgb(${tone},${tone},${tone})`;
    g.fillRect(w * (0.055 + i * 0.089), h * 0.85, w * 0.089, h * 0.08);
  }
}

/** A dim slide on a screen. */
export function drawSlide(g: G, w: number, h: number) {
  g.fillStyle = '#f2f4f7';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#2f4f86';
  g.fillRect(0, 0, w, h * 0.16);
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.font = `500 ${Math.min(w * 0.07, h * 0.085)}px sans-serif`;
  g.fillText('Sample results', w * 0.05, h * 0.11);
  g.fillStyle = 'rgba(40,45,55,0.6)';
  g.font = `${Math.min(w * 0.047, h * 0.073)}px sans-serif`;
  g.fillText('Measurements', w * 0.06, h * 0.36, w * 0.43);
  g.font = `${Math.min(w * 0.038, h * 0.052)}px sans-serif`;
  g.fillText('Four sample points', w * 0.06, h * 0.51, w * 0.43);
  g.strokeStyle = 'rgba(40,45,55,0.6)';
  g.lineWidth = w / 300;
  g.strokeRect(w * 0.55, h * 0.26, w * 0.38, h * 0.6);
  g.beginPath();
  g.moveTo(w * 0.57, h * 0.8);
  g.lineTo(w * 0.66, h * 0.5);
  g.lineTo(w * 0.75, h * 0.62);
  g.lineTo(w * 0.9, h * 0.35);
  g.stroke();
}

/** A simulated ultrasound picture: a speckled fan on black, with a scale on the side. */
export function drawUltrasound(g: G, w: number, h: number) {
  const r = rng(13);
  g.fillStyle = '#050607';
  g.fillRect(0, 0, w, h);
  const cx = w * 0.45;
  const top = h * 0.08;
  const R = h * 0.85;
  g.save();
  g.beginPath();
  g.moveTo(cx, top);
  g.arc(cx, top, R, Math.PI / 2 + 0.6, Math.PI / 2 - 0.6, true);
  g.closePath();
  g.clip();
  g.fillStyle = '#1b1c1d';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) {
    const a = Math.PI / 2 + (r() - 0.5) * 1.2;
    const d = r() * R;
    const x = cx + Math.cos(a) * d;
    const y = top + Math.sin(a) * d;
    const band = Math.abs(d / R - 0.45) < 0.08 ? 0.5 : 0;
    const v = Math.floor(70 + r() * 120 + band * 80);
    g.fillStyle = `rgba(${v},${v},${v},${0.35 + r() * 0.4})`;
    g.fillRect(x, y, 1 + r() * 2.5, 1 + r() * 1.5);
  }
  // Three curved tissue interfaces across the field.
  for (let layer = 0; layer < 3; layer++) {
    const y = top + R * (0.33 + layer * 0.18);
    g.lineWidth = R * (0.008 + layer * 0.002);
    g.strokeStyle = ['#696f72', '#9b9fa0', '#5d6164'][layer];
    g.beginPath();
    g.moveTo(cx - R * 0.6, y);
    g.bezierCurveTo(cx - R * 0.18, y - R * 0.12, cx + R * 0.12, y + R * 0.16, cx + R * 0.6, y - R * 0.06);
    g.stroke();
  }
  // A dark oval, like a vessel in cross-section.
  g.fillStyle = 'rgba(5,5,6,0.85)';
  g.beginPath();
  g.ellipse(cx + w * 0.04, top + R * 0.6, w * 0.07, h * 0.06, 0.2, 0, Math.PI * 2);
  g.fill();
  g.restore();
  g.fillStyle = 'rgba(180,190,200,0.7)';
  for (let i = 0; i < 8; i++) g.fillRect(w * 0.86, top + i * R * 0.12, w * 0.02, 2);
  g.font = `${Math.min(h, w) * 0.036}px sans-serif`;
  g.fillText('Simulated scan', w * 0.035, h * 0.07);
}

/** A soft dark rectangle with blurred edges: the contact shadow under a piece of furniture. */
export function drawSoftShadow(g: G, w: number, h: number) {
  g.clearRect(0, 0, w, h);
  const pad = w * 0.22;
  g.filter = `blur(${Math.round(w * 0.09)}px)`;
  g.fillStyle = 'rgba(0,0,0,1)';
  g.fillRect(pad, pad, w - pad * 2, h - pad * 2);
  g.filter = 'none';
}

/** A gradient from dark at v = 0 to clear at v = 1: shading where two surfaces meet. */
export function drawCornerShade(g: G, w: number, h: number) {
  const grad = g.createLinearGradient(0, h, 0, 0); // canvas y runs down; texture v = 0 is the bottom row
  grad.addColorStop(0, 'rgba(0,0,0,1)');
  grad.addColorStop(0.35, 'rgba(0,0,0,0.4)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
}
