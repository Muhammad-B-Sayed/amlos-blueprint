// The Leipzig council chamber in the Model look, built from chamberPlan.ts and COUNCIL_CHAMBER. Every
// shape and texture is drawn here in code: herringbone parquet, dark carved wainscot, a damask wall
// covering, the coffered and painted ceiling with its cove, leaded windows in deep bays, the stone door
// surround, two fireplaces with paintings, glazed bookcases, the loop of desks, instanced chairs, two
// ring chandeliers and the screens on stands. No photograph is used.
//
// Geometry is merged by material, one bucket per wall, so Overview can hide each wall (with its
// windows, door, fireplace and panelling) as one unit, and the ceiling and chandeliers as another.
// Sunlight through the windows is drawn as soft patches on the floor, projected from each window along
// the drawing's sun (chamberPlan.sunPatches). The shadow-mapped light is a soft one from overhead, so
// cutting walls away in Overview never changes the light, and no roof has to block the sky.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Wall } from '../types';
import type { Kit } from './assets';
import { drawSlide, rng } from './drawn';
import * as P from './chamberPlan';

export type ChamberBuild = {
  root: THREE.Group;
  /** Each wall with everything on it, hidden as one in Overview when its outside faces the eye. */
  walls: Map<Wall, THREE.Group>;
  /** The ceiling, its cove and the chandeliers: hidden in Overview. */
  ceiling: THREE.Group;
  /** Hide council and visitor chairs whose seat is within reach of these plan points (seated people bring their own chair). */
  hideChairsNear(points: P.PlanPt[]): boolean;
};

type Pt3 = [number, number, number];
const D2R = Math.PI / 180;
/** Design feet to three.js: [x, z, y]. */
const T = (xFt: number, yFt: number, zFt: number): Pt3 => [xFt, zFt, yFt];

/** Wall slabs are this thick, except the rear wall, which is as deep as its window bays. */
const WALL_FT = 1.2;
const WAINSCOT_D = 0.22;
const PARQUET_TILE_FT = 8 * (4 / 12) * Math.SQRT2; // 8 plank widths of 4 in, on the diagonal (see drawParquet)
const PAPER_TILE = { u: 1.9, v: 2.4 };


// ---------- geometry helpers ----------

/** Texture positions from world position, on the plane each face mostly lies in, in feet / tile. */
function worldUV(g: THREE.BufferGeometry, tile: number): THREE.BufferGeometry {
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i));
    const ay = Math.abs(n.getY(i));
    const az = Math.abs(n.getZ(i));
    const [u, v] = ay >= ax && ay >= az ? [p.getX(i), p.getZ(i)] : ax >= az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)];
    uv[i * 2] = u / tile;
    uv[i * 2 + 1] = v / tile;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** An axis-aligned box between two Design corners (any order). */
function box(a: Pt3, b: Pt3, tile = 2): THREE.BufferGeometry {
  const lo = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])];
  const hi = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])];
  const g = new THREE.BoxGeometry(Math.max(1e-3, hi[0] - lo[0]), Math.max(1e-3, hi[2] - lo[2]), Math.max(1e-3, hi[1] - lo[1]));
  g.translate(...T((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2));
  return worldUV(g, tile);
}

/** A flat four-cornered face from Design points with given texture positions (p00, p10, p11, p01). */
function quad(p: [Pt3, Pt3, Pt3, Pt3], uv: [number, number, number, number]): THREE.BufferGeometry {
  const [s0, t0, s1, t1] = uv;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p.flatMap((q) => T(...q)), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([s0, t0, s1, t0, s1, t1, s0, t1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return g;
}

/** A surface sampled on an nu x nv grid; f gives a Design point and a texture position. */
function grid(nu: number, nv: number, f: (u: number, v: number) => { p: Pt3; s: number; t: number }): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const r = f(i / nu, j / nv);
      pos.push(...T(...r.p));
      uv.push(r.s, r.t);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      idx.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A plan polygon pushed up from z0 to z1. */
function prism(poly: P.PlanPt[], z0: number, z1: number, tile = 2): THREE.BufferGeometry {
  const shape = new THREE.Shape(poly.map((p) => new THREE.Vector2(p.xFt, -p.yFt)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: z1 - z0, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, z0, 0);
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return worldUV(g, tile);
}

/** A profile drawn in a wall's (u, z) plane, pushed out from the wall face d0 to d1. */
function wallProfile(at: (u: number, d: number, z: number) => Pt3, poly: [number, number][], d0: number, d1: number, tile = 2): THREE.BufferGeometry {
  const shape = new THREE.Shape(poly.map(([u, z]) => new THREE.Vector2(u, z)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: d1 - d0, bevelEnabled: false, curveSegments: 1 });
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...T(...at(p.getX(i), d0 + p.getZ(i), p.getY(i))));
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g.computeVertexNormals();
  return worldUV(g, tile);
}

/** Geometry collected per material, merged into one mesh each when flushed. */
class Bucket {
  private parts = new Map<string, THREE.BufferGeometry[]>();
  add(key: string, g: THREE.BufferGeometry | null | undefined): void {
    if (!g) return;
    const list = this.parts.get(key) ?? [];
    list.push(g);
    this.parts.set(key, list);
  }
  flush(into: THREE.Group, mats: Record<string, THREE.Material>, cast: (key: string) => boolean, receive = true): void {
    for (const [key, list] of this.parts) {
      const ready = list.map((g) => {
        for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
        if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
        return g;
      });
      const merged = mergeGeometries(ready);
      for (const g of list) g.dispose();
      if (!merged) continue;
      const m = new THREE.Mesh(merged, mats[key]);
      m.name = `chamber-${key}`;
      m.castShadow = cast(key);
      m.receiveShadow = receive;
      into.add(m);
    }
    this.parts.clear();
  }
}

// ---------- canvases ----------

type G = CanvasRenderingContext2D;

/**
 * Herringbone oak parquet. Planks of 4 x 16 in laid in the "staircase" form, then turned 45 degrees so
 * the zigzag runs along the room. The tile is 8 plank widths on the diagonal, so the texture repeats.
 * Each plank's tone is hashed from its position modulo the tile, so copies across the seam match.
 */
function drawParquet(g: G, w: number, h: number) {
  const tile = PARQUET_TILE_FT;
  const px = w / tile;
  const pw = 4 / 12;
  const pl = 4 * pw;
  g.fillStyle = '#4a2e16';
  g.fillRect(0, 0, w, h);
  const r = rng(3);
  const tones = Array.from({ length: 97 }, () => r());
  const tone = (cx: number, cy: number) => {
    const ix = Math.round((((cx % w) + w) % w) / 4);
    const iy = Math.round((((cy % h) + h) % h) / 4);
    return tones[(ix * 31 + iy * 17) % 97];
  };
  const plank = (x: number, y: number, sx: number, sy: number) => {
    // Corners in staircase feet, turned 45 degrees about the canvas origin, in pixels.
    const rot = (a: number, b: number) => [((a - b) / Math.SQRT2) * px, ((a + b) / Math.SQRT2) * px] as const;
    const c = [rot(x, y), rot(x + sx, y), rot(x + sx, y + sy), rot(x, y + sy)];
    const cx = (c[0][0] + c[2][0]) / 2;
    const cy = (c[0][1] + c[2][1]) / 2;
    const t = tone(cx, cy);
    for (const ox of [-w, 0, w])
      for (const oy of [-h, 0, h]) {
        const mx = cx + ox;
        const my = cy + oy;
        if (mx < -pl * px || mx > w + pl * px || my < -pl * px || my > h + pl * px) continue;
        g.beginPath();
        c.forEach(([a, b], i) => (i ? g.lineTo(a + ox, b + oy) : g.moveTo(a + ox, b + oy)));
        g.closePath();
        g.fillStyle = `hsl(${27 + t * 9}, ${38 + t * 14}%, ${27 + t * 17}%)`;
        g.fill();
        // A little grain along the plank.
        g.save();
        g.clip();
        const along = sx > sy ? [c[1][0] - c[0][0], c[1][1] - c[0][1]] : [c[3][0] - c[0][0], c[3][1] - c[0][1]];
        g.strokeStyle = `rgba(40,20,5,${0.12 + t * 0.1})`;
        g.lineWidth = 1;
        for (let k = 1; k < 5; k++) {
          const f = k / 5 + (t - 0.5) * 0.08;
          const across = sx > sy ? [c[3][0] - c[0][0], c[3][1] - c[0][1]] : [c[1][0] - c[0][0], c[1][1] - c[0][1]];
          g.beginPath();
          g.moveTo(c[0][0] + across[0] * f + ox, c[0][1] + across[1] * f + oy);
          g.lineTo(c[0][0] + across[0] * f + along[0] + ox, c[0][1] + across[1] * f + along[1] + oy);
          g.stroke();
        }
        g.restore();
        g.strokeStyle = 'rgba(30,15,4,0.7)';
        g.lineWidth = 1.2;
        g.stroke();
      }
  };
  // Staircase bands: plank k of a band sits at (k w, k w); bands repeat every 2 plank lengths across.
  const n = Math.ceil((tile * 2) / pw) + 8;
  for (let band = -6; band <= 6; band++)
    for (let k = -n; k <= n; k++) {
      const x = k * pw;
      const y = k * pw + band * 2 * pl;
      plank(x, y, pl, pw);
      plank(x, y + pw, pw, pl);
    }
}

/** A pale damask wall covering: an ogee repeat of grey-green leaves on warm off-white. */
function drawDamask(g: G, w: number, h: number) {
  g.fillStyle = '#d9d9cd';
  g.fillRect(0, 0, w, h);
  const r = rng(5);
  for (let i = 0; i < 1500; i++) {
    g.fillStyle = `rgba(120,120,100,${r() * 0.05})`;
    g.fillRect(r() * w, r() * h, 2, 2);
  }
  const motif = (cx: number, cy: number, s: number) => {
    g.fillStyle = 'rgba(112,128,136,0.42)';
    for (const side of [-1, 1]) {
      g.beginPath();
      g.moveTo(cx, cy - s);
      g.bezierCurveTo(cx + side * s * 0.75, cy - s * 0.55, cx + side * s * 0.55, cy + s * 0.2, cx + side * s * 0.12, cy + s * 0.45);
      g.bezierCurveTo(cx + side * s * 0.4, cy + s * 0.55, cx + side * s * 0.3, cy + s * 0.9, cx, cy + s);
      g.lineTo(cx, cy - s);
      g.fill();
    }
    g.fillStyle = 'rgba(236,236,228,0.8)';
    g.beginPath();
    g.ellipse(cx, cy - s * 0.15, s * 0.16, s * 0.34, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(112,128,136,0.4)';
    g.lineWidth = s * 0.04;
    for (const side of [-1, 1]) {
      g.beginPath();
      g.moveTo(cx, cy + s * 0.45);
      g.quadraticCurveTo(cx + side * s * 0.6, cy + s * 0.3, cx + side * s * 0.7, cy - s * 0.2);
      g.stroke();
    }
  };
  const s = h * 0.22;
  for (const [fx, fy] of [[0.5, 0.25], [0, 0.75], [1, 0.75], [0, -0.25], [1, -0.25], [0.5, 1.25]]) motif(fx * w, fy * h, s);
  // The ogee lattice between the motifs.
  g.strokeStyle = 'rgba(112,128,136,0.35)';
  g.lineWidth = w * 0.014;
  for (const ox of [0, w / 2, w, -w / 2])
    for (const oy of [0, h / 2, h, -h / 2]) {
      g.beginPath();
      g.moveTo(ox, oy);
      g.bezierCurveTo(ox + w * 0.25, oy + h * 0.05, ox + w * 0.25, oy + h * 0.45, ox + w * 0.5, oy + h * 0.5);
      g.stroke();
      g.beginPath();
      g.moveTo(ox + w * 0.5, oy);
      g.bezierCurveTo(ox + w * 0.25, oy + h * 0.05, ox + w * 0.25, oy + h * 0.45, ox, oy + h * 0.5);
      g.stroke();
    }
}

/** Dark wood grain on a rectangle. */
function grain(g: G, x: number, y: number, w: number, h: number, base: string, seed: number, vertical = true) {
  const r = rng(seed);
  g.fillStyle = base;
  g.fillRect(x, y, w, h);
  for (let i = 0; i < 40; i++) {
    g.strokeStyle = `rgba(${r() > 0.5 ? '20,10,2' : '120,80,40'},${0.06 + r() * 0.08})`;
    g.lineWidth = 1 + r() * 2;
    g.beginPath();
    if (vertical) {
      const gx = x + r() * w;
      g.moveTo(gx, y);
      g.bezierCurveTo(gx + (r() - 0.5) * 10, y + h * 0.3, gx + (r() - 0.5) * 10, y + h * 0.7, gx + (r() - 0.5) * 6, y + h);
    } else {
      const gy = y + r() * h;
      g.moveTo(x, gy);
      g.bezierCurveTo(x + w * 0.3, gy + (r() - 0.5) * 8, x + w * 0.7, gy + (r() - 0.5) * 8, x + w, gy);
    }
    g.stroke();
  }
}

/** A raised, moulded panel: lit top-left edge, shaded bottom-right edge. */
function raisedPanel(g: G, x: number, y: number, w: number, h: number, base: string, seed: number, bevel: number) {
  grain(g, x, y, w, h, base, seed);
  g.fillStyle = 'rgba(255,220,170,0.12)';
  g.fillRect(x, y, w, bevel);
  g.fillRect(x, y, bevel, h);
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.fillRect(x, y + h - bevel, w, bevel);
  g.fillRect(x + w - bevel, y, bevel, h);
}

/** One wainscot panel bay: frame, a short lower panel, a tall upper panel with a carved boss. */
function drawWainscot(g: G, w: number, h: number) {
  grain(g, 0, 0, w, h, '#64391a', 11);
  const m = w * 0.1;
  raisedPanel(g, m, h * 0.08, w - 2 * m, h * 0.2, '#7c4b24', 12, w * 0.03);
  raisedPanel(g, m, h * 0.34, w - 2 * m, h * 0.58, '#7c4b24', 13, w * 0.03);
  // The carving: a lozenge with a rosette, picked out in dull gold.
  const cx = w / 2;
  const cy = h * 0.63;
  g.strokeStyle = 'rgba(176,138,72,0.65)';
  g.lineWidth = w * 0.018;
  g.beginPath();
  g.moveTo(cx, cy - h * 0.18);
  g.lineTo(cx + w * 0.24, cy);
  g.lineTo(cx, cy + h * 0.18);
  g.lineTo(cx - w * 0.24, cy);
  g.closePath();
  g.stroke();
  g.fillStyle = 'rgba(176,138,72,0.55)';
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    g.beginPath();
    g.ellipse(cx + Math.cos(a) * w * 0.05, cy + Math.sin(a) * w * 0.05, w * 0.035, w * 0.015, a, 0, Math.PI * 2);
    g.fill();
  }
  // Frame shading between the panels.
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.fillRect(0, 0, w * 0.02, h);
  g.fillRect(w * 0.98, 0, w * 0.02, h);
}

/** The panel below a window sill: dark wood with a gilded carved fan, as under the real windows. */
function drawSillPanel(g: G, w: number, h: number) {
  grain(g, 0, 0, w, h, '#4a2e18', 21, false);
  const cols = 3;
  for (let i = 0; i < cols; i++) {
    const x = (i / cols) * w + w * 0.04;
    const pw = w / cols - w * 0.08;
    raisedPanel(g, x, h * 0.12, pw, h * 0.72, '#563620', 22 + i, w * 0.008);
    const cx = x + pw / 2;
    const cy = h * 0.72;
    g.strokeStyle = 'rgba(205,165,85,0.85)';
    g.lineWidth = w * 0.006;
    for (let k = 0; k <= 8; k++) {
      const a = Math.PI + (k / 8) * Math.PI;
      g.beginPath();
      g.moveTo(cx, cy);
      g.quadraticCurveTo(cx + Math.cos(a) * pw * 0.2, cy + Math.sin(a) * h * 0.2 - h * 0.08, cx + Math.cos(a) * pw * 0.38, cy + Math.sin(a) * h * 0.48);
      g.stroke();
    }
  }
}

/**
 * The flat ceiling, drawn to its size in feet: a grid of small gilded coffers, with large dark green
 * fields of gold strapwork. A long field down the middle with a crest at its centre, and one at each end.
 */
function drawCeiling(wFt: number, hFt: number) {
  return (g: G, w: number, h: number) => {
    const sx = w / wFt;
    const sy = h / hFt;
    g.fillStyle = '#6b4a25';
    g.fillRect(0, 0, w, h);
    const cell = 2;
    const nx = Math.max(1, Math.round(wFt / cell));
    const ny = Math.max(1, Math.round(hFt / cell));
    const cw = w / nx;
    const ch = h / ny;
    const r = rng(31);
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++) {
        const x = i * cw;
        const y = j * ch;
        // Gilded rib, then a stepped well, then a dark centre with a small rosette.
        g.fillStyle = '#b48a45';
        g.fillRect(x, y, cw, ch);
        g.fillStyle = '#7a5229';
        g.fillRect(x + cw * 0.12, y + ch * 0.12, cw * 0.76, ch * 0.76);
        g.fillStyle = '#3e2a17';
        g.fillRect(x + cw * 0.2, y + ch * 0.2, cw * 0.6, ch * 0.6);
        g.fillStyle = 'rgba(0,0,0,0.3)';
        g.fillRect(x + cw * 0.12, y + ch * 0.12, cw * 0.76, ch * 0.05);
        g.fillStyle = `rgba(214,170,90,${0.6 + r() * 0.2})`;
        g.beginPath();
        g.arc(x + cw / 2, y + ch / 2, Math.min(cw, ch) * 0.1, 0, Math.PI * 2);
        g.fill();
      }
    // The painted fields.
    /** A dark green field with gold strapwork, mirrored four ways about (fx, fy), as the painted fields are. */
    const field = (path: () => void, fx: number, fy: number, rx: number, ry: number, seed: number) => {
      g.save();
      path();
      g.fillStyle = '#1f2d26';
      g.fill();
      g.lineWidth = Math.min(w, h) * 0.012;
      g.strokeStyle = '#c9a053';
      g.stroke();
      g.clip();
      const rr = rng(seed);
      const loops = Array.from({ length: 9 }, () => ({ x: 0.15 + rr() * 0.8, y: 0.1 + rr() * 0.8, s: 0.08 + rr() * 0.12, e: 0.35 + rr() * 0.5, a: rr() * Math.PI }));
      g.lineCap = 'round';
      for (const [mx, my] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        g.save();
        g.translate(fx, fy);
        g.scale(mx * rx, my * ry);
        g.lineWidth = (Math.min(w, h) * 0.007) / Math.min(rx, ry);
        g.strokeStyle = 'rgba(214,174,92,0.9)';
        // Scrolls: loops joined by S-curves running out from the middle.
        for (const l of loops) {
          g.beginPath();
          g.ellipse(l.x, l.y, l.s, l.s * l.e, l.a, 0, Math.PI * 2);
          g.stroke();
        }
        g.beginPath();
        g.moveTo(0, 0);
        loops.forEach((l, i) => {
          const prev = i ? loops[i - 1] : { x: 0, y: 0 };
          g.bezierCurveTo(prev.x + 0.15, prev.y, l.x - 0.15, l.y, l.x, l.y);
        });
        g.stroke();
        g.restore();
      }
      g.restore();
    };
    const cx = w / 2;
    const cy = h / 2;
    const fw = wFt * 0.3 * sx;
    const fh = hFt * 0.42 * sy;
    // A lozenge with rounded lobes down the middle.
    field(() => {
      g.beginPath();
      g.moveTo(cx - fw, cy);
      g.quadraticCurveTo(cx - fw * 0.55, cy - fh * 0.2, cx - fw * 0.4, cy - fh);
      g.quadraticCurveTo(cx, cy - fh * 0.75, cx + fw * 0.4, cy - fh);
      g.quadraticCurveTo(cx + fw * 0.55, cy - fh * 0.2, cx + fw, cy);
      g.quadraticCurveTo(cx + fw * 0.55, cy + fh * 0.2, cx + fw * 0.4, cy + fh);
      g.quadraticCurveTo(cx, cy + fh * 0.75, cx - fw * 0.4, cy + fh);
      g.quadraticCurveTo(cx - fw * 0.55, cy + fh * 0.2, cx - fw, cy);
      g.closePath();
    }, cx, cy, fw, fh, 41);
    for (const side of [-1, 1]) {
      const ex = cx + side * wFt * 0.38 * sx;
      field(() => {
        g.beginPath();
        g.ellipse(ex, cy, wFt * 0.075 * sx, hFt * 0.3 * sy, 0, 0, Math.PI * 2);
      }, ex, cy, wFt * 0.075 * sx, hFt * 0.3 * sy, 43);
    }
    // The crest at the centre: a gold oval with a dark shield.
    g.fillStyle = '#c9a053';
    g.beginPath();
    g.ellipse(cx, cy, 2.6 * sx, 2.0 * sy, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#3a2a18';
    g.beginPath();
    g.moveTo(cx - 1.2 * sx, cy - 1.2 * sy);
    g.lineTo(cx + 1.2 * sx, cy - 1.2 * sy);
    g.lineTo(cx + 1.2 * sx, cy + 0.3 * sy);
    g.quadraticCurveTo(cx, cy + 1.5 * sy, cx - 1.2 * sx, cy + 0.3 * sy);
    g.closePath();
    g.fill();
  };
}

/** A strip of coffers for the cove: two rows across, repeating along. */
function drawCoveCoffers(g: G, w: number, h: number) {
  g.fillStyle = '#b48a45';
  g.fillRect(0, 0, w, h);
  const n = 4;
  const rows = 2;
  const cw = w / n;
  const ch = h / rows;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < rows; j++) {
      const x = i * cw;
      const y = j * ch;
      g.fillStyle = '#7a5229';
      g.fillRect(x + cw * 0.12, y + ch * 0.12, cw * 0.76, ch * 0.76);
      g.fillStyle = '#3e2a17';
      g.fillRect(x + cw * 0.22, y + ch * 0.22, cw * 0.56, ch * 0.56);
      g.fillStyle = '#d1a85a';
      g.beginPath();
      g.arc(x + cw / 2, y + ch / 2, Math.min(cw, ch) * 0.1, 0, Math.PI * 2);
      g.fill();
    }
}

/** Grey-scale relief of the coffers for the bump map: ribs high, wells low. */
function drawCofferBump(nx: number, ny: number) {
  return (g: G, w: number, h: number) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);
    const cw = w / nx;
    const ch = h / ny;
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++) {
        g.fillStyle = '#9a9a9a';
        g.fillRect(i * cw + cw * 0.12, j * ch + ch * 0.12, cw * 0.76, ch * 0.76);
        g.fillStyle = '#4a4a4a';
        g.fillRect(i * cw + cw * 0.2, j * ch + ch * 0.2, cw * 0.6, ch * 0.6);
      }
  };
}

/** A leaded window seen from inside: pale panes, a coloured border and a band of amber leaves at the foot. */
function drawWindow(g: G, w: number, h: number) {
  const r = rng(17);
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#eef3f6');
  grad.addColorStop(0.6, '#dde8ee');
  grad.addColorStop(1, '#cfdde4');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  // Pane tints.
  const cols = 6;
  const rows = 12;
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      g.fillStyle = `rgba(${150 + r() * 60},${180 + r() * 40},${200 + r() * 40},${0.1 + r() * 0.15})`;
      g.fillRect((i / cols) * w, (j / rows) * h, w / cols, h / rows);
    }
  // The coloured border round each half.
  const bw = w * 0.07;
  g.fillStyle = 'rgba(226,206,140,0.85)';
  for (const [x0, x1] of [[0, w / 2], [w / 2, w]]) {
    g.fillRect(x0 + bw * 0.3, 0, bw, h);
    g.fillRect(x1 - bw * 1.3, 0, bw, h);
  }
  g.fillRect(0, h * 0.02, w, bw * 0.6);
  // Amber leaves along the bottom.
  const band = h * 0.2;
  g.fillStyle = 'rgba(214,170,70,0.9)';
  g.fillRect(0, h - band, w, band * 0.15);
  for (let k = 0; k < 12; k++) {
    const x = ((k + 0.5) / 12) * w;
    const y = h - band * 0.5;
    g.fillStyle = k % 2 ? 'rgba(196,150,60,0.9)' : 'rgba(120,150,80,0.85)';
    g.beginPath();
    g.ellipse(x, y, w * 0.03, band * 0.32, ((k % 2 ? 1 : -1) * Math.PI) / 5, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = 'rgba(214,170,70,0.9)';
  for (const fx of [0.25, 0.75]) {
    g.beginPath();
    g.arc(fx * w, h - band * 0.5, band * 0.22, 0, Math.PI * 2);
    g.fill();
  }
  // Lead lines.
  g.strokeStyle = 'rgba(60,62,66,0.85)';
  g.lineWidth = Math.max(1, w / 220);
  for (let i = 1; i < cols; i++) {
    g.beginPath();
    g.moveTo((i / cols) * w, 0);
    g.lineTo((i / cols) * w, h);
    g.stroke();
  }
  for (let j = 1; j < rows; j++) {
    g.beginPath();
    g.moveTo(0, (j / rows) * h);
    g.lineTo(w, (j / rows) * h);
    g.stroke();
  }
}

/** One window's light on the floor: soft edges, darker bars where the frame, mullion and transom stand. */
function drawSunPatch(g: G, w: number, h: number) {
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  const grad = (x0: number, y0: number, x1: number, y1: number) => {
    const s = w * 0.05;
    for (let k = 0; k < 6; k++) {
      g.fillStyle = `rgba(255,255,255,${0.17})`;
      g.fillRect(x0 + s * (k / 6), y0 + s * (k / 6), x1 - x0 - 2 * s * (k / 6), y1 - y0 - 2 * s * (k / 6));
    }
  };
  // The canvas's top row is the window's head (texture v = 1 at the head).
  const fr = 0.05;
  const tz = 1 - 0.66;
  for (const [x0, x1] of [[fr, 0.5 - fr / 2], [0.5 + fr / 2, 1 - fr]])
    for (const [y0, y1] of [[fr, tz - fr / 2], [tz + fr / 2, 1 - fr]]) grad(x0 * w, y0 * h, x1 * w, y1 * h);
}

/**
 * A dark old oil painting, not a copy of the real ones: a sky over a low horizon with dark masses below
 * (seed odd), or a dim interior with a warm window of light (seed even). No people are drawn.
 */
function drawPainting(seed: number) {
  return (g: G, w: number, h: number) => {
    const r = rng(seed);
    const outdoor = seed % 2 === 1;
    const sky = g.createLinearGradient(0, 0, 0, h);
    if (outdoor) {
      sky.addColorStop(0, '#6d7a80');
      sky.addColorStop(0.45, '#c9b68a');
      sky.addColorStop(0.55, '#6a5838');
      sky.addColorStop(1, '#2a1f14');
    } else {
      sky.addColorStop(0, '#2e2419');
      sky.addColorStop(0.6, '#4a3822');
      sky.addColorStop(1, '#1f170f');
    }
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    if (outdoor) {
      for (let i = 0; i < 14; i++) {
        g.fillStyle = `rgba(235,225,200,${0.08 + r() * 0.12})`;
        g.beginPath();
        g.ellipse(r() * w, h * (0.08 + r() * 0.3), w * (0.06 + r() * 0.12), h * (0.03 + r() * 0.06), 0, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = '#3d3424';
      g.beginPath();
      g.moveTo(0, h * 0.55);
      for (let x = 0; x <= w; x += w / 16) g.lineTo(x, h * (0.5 + r() * 0.06));
      g.lineTo(w, h);
      g.lineTo(0, h);
      g.fill();
    } else {
      const lx = w * (0.55 + r() * 0.2);
      const glow = g.createRadialGradient(lx, h * 0.3, 0, lx, h * 0.3, w * 0.45);
      glow.addColorStop(0, 'rgba(230,190,120,0.65)');
      glow.addColorStop(1, 'rgba(230,190,120,0)');
      g.fillStyle = glow;
      g.fillRect(0, 0, w, h);
    }
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `rgba(${r() > 0.7 ? '170,140,90' : '25,18,10'},${0.2 + r() * 0.35})`;
      g.beginPath();
      g.ellipse(r() * w, h * (0.6 + r() * 0.35), w * (0.01 + r() * 0.05), h * (0.04 + r() * 0.1), 0, 0, Math.PI * 2);
      g.fill();
    }
    const v = g.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, w * 0.7);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.55)');
    g.fillStyle = v;
    g.fillRect(0, 0, w, h);
  };
}

/** The desk fronts: pale oak with a row of recessed panels. */
function drawDeskFront(g: G, w: number, h: number) {
  drawOak(g, w, h);
  for (let i = 0; i < 2; i++) {
    const x = (i / 2) * w + w * 0.05;
    const pw = w / 2 - w * 0.1;
    g.fillStyle = 'rgba(90,55,25,0.35)';
    g.fillRect(x, h * 0.12, pw, h * 0.76);
    g.fillStyle = 'rgba(255,230,190,0.2)';
    g.fillRect(x + pw * 0.04, h * 0.17, pw * 0.92, h * 0.66);
  }
}

/** Pale oak with long grain, for the council desks. */
function drawOak(g: G, w: number, h: number) {
  const r = rng(81);
  g.fillStyle = '#c99d6c';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 160; i++) {
    const y = r() * h;
    g.strokeStyle = `rgba(${r() > 0.5 ? '120,80,40' : '235,200,150'},${0.06 + r() * 0.1})`;
    g.lineWidth = 1 + r() * 2.5;
    g.beginPath();
    g.moveTo(0, y);
    g.bezierCurveTo(w * 0.33, y + (r() - 0.5) * 10, w * 0.66, y + (r() - 0.5) * 10, w, y);
    g.stroke();
  }
}

/** A pair of panelled wooden door leaves. */
function drawDoor(g: G, w: number, h: number) {
  grain(g, 0, 0, w, h, '#9a5a24', 51);
  for (const x0 of [0, w / 2]) {
    const lw = w / 2;
    raisedPanel(g, x0 + lw * 0.14, h * 0.06, lw * 0.72, h * 0.34, '#a8652a', 52, lw * 0.03);
    raisedPanel(g, x0 + lw * 0.14, h * 0.45, lw * 0.72, h * 0.08, '#a8652a', 53, lw * 0.02);
    raisedPanel(g, x0 + lw * 0.14, h * 0.58, lw * 0.72, h * 0.36, '#a8652a', 54, lw * 0.03);
  }
  g.fillStyle = 'rgba(0,0,0,0.6)';
  g.fillRect(w / 2 - 2, 0, 4, h);
  g.fillStyle = '#c9a053';
  g.fillRect(w / 2 - w * 0.05, h * 0.5, w * 0.03, h * 0.012);
  g.fillRect(w / 2 + w * 0.02, h * 0.5, w * 0.03, h * 0.012);
}

/** Glazed bookcase doors: dark glass over shelves of books, with glazing bars. */
function drawCabinetGlass(g: G, w: number, h: number) {
  g.fillStyle = '#4a3220';
  g.fillRect(0, 0, w, h);
  const r = rng(61);
  const shelves = 4;
  for (let s = 0; s < shelves; s++) {
    const y0 = (s / shelves) * h;
    const sh = h / shelves;
    // Plates stood up and small pieces of china, pale against the wood.
    for (let k = 0; k < 5; k++) {
      const cx = ((k + 0.5) / 5) * w + (r() - 0.5) * w * 0.04;
      g.fillStyle = `rgba(${225 + r() * 25},${225 + r() * 25},${220 + r() * 25},0.85)`;
      g.beginPath();
      if (r() > 0.4) g.arc(cx, y0 + sh * 0.55, sh * 0.3, 0, Math.PI * 2);
      else g.ellipse(cx, y0 + sh * 0.72, sh * 0.14, sh * 0.2, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(60,90,140,0.5)';
      g.lineWidth = 2;
      g.stroke();
    }
    g.fillStyle = '#2e1e12';
    g.fillRect(0, y0 + sh - h * 0.015, w, h * 0.015);
  }
  g.strokeStyle = '#5a3a20';
  g.lineWidth = w * 0.025;
  for (const fx of [0, 0.5, 1]) {
    g.beginPath();
    g.moveTo(fx * w, 0);
    g.lineTo(fx * w, h);
    g.stroke();
  }
  g.lineWidth = w * 0.012;
  for (const fx of [0.25, 0.75]) {
    g.beginPath();
    g.moveTo(fx * w, 0);
    g.lineTo(fx * w, h);
    g.stroke();
  }
  for (let j = 1; j < 4; j++) {
    g.beginPath();
    g.moveTo(0, (j / 4) * h);
    g.lineTo(w, (j / 4) * h);
    g.stroke();
  }
}

// ---------- the build ----------

export function buildChamber(kit: Kit): ChamberBuild {
  const S = P.CHAMBER;
  const { widthFt: W, depthFt: D, ceilingFt: C } = S.box;
  const top = P.wallTopFt(S);
  const root = new THREE.Group();
  root.name = 'chamber';
  const side = THREE.DoubleSide;

  const tex = (key: string, w: number, h: number, draw: (g: G, w: number, h: number) => void, wrap = true) => {
    const t = kit.drawnTexture(key, w, h, draw);
    if (wrap) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.needsUpdate = true;
    }
    return t;
  };
  const flat = P.flatCeiling(S);
  const fW = flat.x1 - flat.x0;
  const fD = flat.y1 - flat.y0;
  const parquet = tex('chamber-parquet', 1024, 1024, drawParquet);
  const damask = tex('chamber-damask', 256, 320, drawDamask);
  const wainscot = tex('chamber-wainscot', 192, Math.round((192 * S.wainscotFt) / P.PANEL_FT), drawWainscot);
  const sillPanel = tex('chamber-sill-panel', 512, 256, drawSillPanel);
  const ceilW = 2048;
  const ceilH = Math.max(256, Math.min(2048, Math.round((ceilW * fD) / Math.max(1, fW))));
  const ceilKey = `chamber-ceiling-${fW.toFixed(2)}x${fD.toFixed(2)}`;
  const ceilingTex = tex(ceilKey, ceilW, ceilH, drawCeiling(fW, fD), false);
  const ceilingBump = tex(`${ceilKey}-bump`, ceilW / 2, Math.round(ceilH / 2), drawCofferBump(Math.max(1, Math.round(fW / 2)), Math.max(1, Math.round(fD / 2))), false);
  const cove = tex('chamber-cove', 512, 256, drawCoveCoffers);
  const coveBump = tex('chamber-cove-bump', 256, 128, drawCofferBump(4, 2));
  const glass = tex('chamber-window', 512, 768, drawWindow, false);
  const door = tex('chamber-door', 512, 512, drawDoor, false);
  const cabinetGlass = tex('chamber-cabinet-glass', 512, 512, drawCabinetGlass, false);
  const paintings = [tex('chamber-painting-0', 512, 320, drawPainting(71), false), tex('chamber-painting-1', 512, 320, drawPainting(72), false)];

  const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ side, ...p });
  const mats: Record<string, THREE.Material> = {
    floor: std({ map: parquet, roughness: 0.42, metalness: 0 }),
    paper: std({ map: damask, roughness: 0.85 }),
    reveal: std({ color: 0xb9a888, roughness: 0.85 }), // plaster and sandstone in the window bays and wall ends
    wainscot: std({ map: wainscot, roughness: 0.55 }),
    sillPanel: std({ map: sillPanel, roughness: 0.55 }),
    darkWood: std({ color: 0x4a2c15, roughness: 0.5 }),
    wood: std({ color: 0x6f4422, roughness: 0.55 }),
    gilt: std({ color: 0xc49a4c, roughness: 0.38, metalness: 0.6 }),
    stone: std({ color: 0x6f797e, roughness: 0.6 }), // the grey stone of the door surround and the fireplaces
    stoneDark: std({ color: 0x4d5559, roughness: 0.55 }),
    firebox: std({ color: 0x141210, roughness: 0.95 }),
    ceiling: std({ map: ceilingTex, bumpMap: ceilingBump, bumpScale: 2, roughness: 0.6, metalness: 0.15 }),
    cove: std({ map: cove, bumpMap: coveBump, bumpScale: 2, roughness: 0.6, metalness: 0.15 }),
    glass: new THREE.MeshStandardMaterial({ color: 0xffffff, map: glass, emissive: 0xffffff, emissiveMap: glass, emissiveIntensity: 1.25, roughness: 0.3, side }),
    frame: std({ color: 0x3a2a1e, roughness: 0.5 }),
    door: std({ map: door, roughness: 0.45 }),
    cabinetGlass: std({ map: cabinetGlass, roughness: 0.12, metalness: 0.3, envMapIntensity: 1.4 }),
    sun: new THREE.MeshBasicMaterial({ color: 0xffd9a0, map: tex('chamber-sun', 256, 256, drawSunPatch, false), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    painting0: std({ map: paintings[0], roughness: 0.5 }),
    painting1: std({ map: paintings[1], roughness: 0.5 }),
    desk: std({ map: tex('chamber-oak', 512, 256, drawOak), roughness: 0.36 }), // the pale oak desks
    deskEdge: std({ color: 0xa97a4a, roughness: 0.45 }),
    deskFront: std({ map: tex('chamber-desk-front', 512, 256, drawDeskFront), roughness: 0.45 }),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfff3dc, emissive: 0xffe2b0, emissiveIntensity: 2.2, roughness: 0.3 }),
    crystal: new THREE.MeshStandardMaterial({ color: 0xf0d49a, emissive: 0xe0a956, emissiveIntensity: 0.8, roughness: 0.15, metalness: 0.35, flatShading: true }),
    black: std({ color: 0x111214, roughness: 0.35, metalness: 0.2 }),
    // The screens show the sample slide, lit, so a camera zoomed on one has lettering to read.
    screen: std({ color: 0x000000, emissive: 0xffffff, emissiveMap: tex('chamber-slide', 1024, 576, drawSlide, false), emissiveIntensity: 0.6, roughness: 0.18, metalness: 0.2 }),
    steel: std({ color: 0x8c9096, roughness: 0.4, metalness: 0.7 }),
  };
  for (const m of Object.values(mats)) m.userData.tint = false;
  const noCast = () => false;

  // ---------- the floor, always drawn ----------
  const floorGroup = new THREE.Group();
  floorGroup.name = 'chamber-floor';
  const fb = new Bucket();
  fb.add('floor', quad([[0, 0, 0], [W, 0, 0], [W, D, 0], [0, D, 0]], [0, 0, W / PARQUET_TILE_FT, D / PARQUET_TILE_FT]));

  // ---------- the walls ----------
  const walls = new Map<Wall, THREE.Group>();
  const wallIds: Wall[] = ['front', 'rear', 'left', 'right'];
  for (const wall of wallIds) {
    const group = new THREE.Group();
    group.name = `chamber-wall-${wall}`;
    const b = new Bucket();
    const { lengthFt: L, at } = P.wallFrame(wall, S);
    const thick = wall === 'rear' ? P.WINDOW_BAY_FT : WALL_FT;
    // Openings: windows on the rear wall (whole bay, floor to head), the door on the front wall.
    const holes: P.WallRect[] = [];
    if (wall === 'rear') for (const o of P.windowOpenings(S)) holes.push({ u0: o.x0, u1: o.x1, z0: 0, z1: o.headFt });
    if (wall === 'front') holes.push({ u0: S.door.centerXFt - S.door.widthFt / 2, u1: S.door.centerXFt + S.door.widthFt / 2, z0: 0, z1: S.door.heightFt });
    const rects = P.wallRects(L, top, holes);
    for (const r of rects) {
      // The slab.
      b.add('reveal', box(at(r.u0, -thick, r.z0), at(r.u1, 0, r.z1)));
      // Wall covering above the panelling.
      const pz0 = Math.max(r.z0, S.wainscotFt);
      if (r.z1 > pz0) b.add('paper', quad([at(r.u0, 0.01, pz0), at(r.u1, 0.01, pz0), at(r.u1, 0.01, r.z1), at(r.u0, 0.01, r.z1)], [r.u0 / PAPER_TILE.u, pz0 / PAPER_TILE.v, r.u1 / PAPER_TILE.u, r.z1 / PAPER_TILE.v]));
      // Panelling: a shallow box with a panelled face, whole panels across each piece of wall.
      const wz1 = Math.min(r.z1, S.wainscotFt);
      if (r.z0 < S.wainscotFt && wz1 > r.z0 && r.u1 - r.u0 > 0.3) {
        b.add('wood', box(at(r.u0, 0, r.z0), at(r.u1, WAINSCOT_D, wz1)));
        const n = Math.max(1, Math.round((r.u1 - r.u0) / P.PANEL_FT));
        b.add('wainscot', quad([at(r.u0, WAINSCOT_D + 0.01, r.z0), at(r.u1, WAINSCOT_D + 0.01, r.z0), at(r.u1, WAINSCOT_D + 0.01, wz1), at(r.u0, WAINSCOT_D + 0.01, wz1)], [0, r.z0 / S.wainscotFt, n, wz1 / S.wainscotFt]));
        if (wz1 >= S.wainscotFt - 1e-6) {
          b.add('darkWood', box(at(r.u0, 0, S.wainscotFt - 0.08), at(r.u1, WAINSCOT_D + 0.22, S.wainscotFt + 0.12)));
          b.add('gilt', box(at(r.u0, WAINSCOT_D + 0.02, S.wainscotFt - 0.22), at(r.u1, WAINSCOT_D + 0.08, S.wainscotFt - 0.16)));
        }
        if (r.z0 < 0.01) b.add('darkWood', box(at(r.u0, 0, 0), at(r.u1, WAINSCOT_D + 0.12, 0.55)));
      }
    }
    // The cornice where the wall meets the cove: a dark moulding with a gilt line.
    b.add('darkWood', box(at(0, 0, top - 0.7), at(L, 0.45, top)));
    b.add('gilt', box(at(0, 0.45, top - 0.5), at(L, 0.55, top - 0.3)));

    if (wall === 'rear') buildWindows(b, at, thick);
    if (wall === 'front') {
      buildDoor(b, at, thick);
      for (const c of S.cabinets) buildCabinet(b, at, c);
    }
    for (const [i, f] of S.fireplaces.entries()) if (f.wall === wall) buildFireplace(b, at, f, i);

    // Walls cast no shadow: the overhead light would only darken their own foot.
    b.flush(group, mats, noCast);
    walls.set(wall, group);
    root.add(group);
  }
  // ---------- the council table, the screens ----------
  for (const r of P.deskRuns(S)) {
    const t = S.table.topFt;
    fb.add('desk', prism(r.quad, t - 0.12, t, 4));
    fb.add('deskEdge', prism(r.quad, t - 0.2, t - 0.12));
    // A front panel on the inside of the loop, down near the floor, and square legs at the outer corners.
    const inA = r.quad[3];
    const inB = r.quad[2];
    const inner = [inA, inB, { xFt: inB.xFt + r.out.xFt * 0.12, yFt: inB.yFt + r.out.yFt * 0.12 }, { xFt: inA.xFt + r.out.xFt * 0.12, yFt: inA.yFt + r.out.yFt * 0.12 }];
    fb.add('deskFront', prism(inner, 0.25, t - 0.2, 2.6));
    const n = Math.max(1, Math.round(r.lengthFt / 6));
    for (let k = 0; k <= n; k++) {
      const f = k / n;
      const e = { xFt: r.quad[0].xFt + (r.quad[1].xFt - r.quad[0].xFt) * f - r.out.xFt * 0.25, yFt: r.quad[0].yFt + (r.quad[1].yFt - r.quad[0].yFt) * f - r.out.yFt * 0.25 };
      const ux = r.dir.xFt * (k === 0 ? 0.2 : k === n ? -0.2 : 0);
      const uy = r.dir.yFt * (k === 0 ? 0.2 : k === n ? -0.2 : 0);
      fb.add('deskEdge', box([e.xFt + ux - 0.1, e.yFt + uy - 0.1, 0], [e.xFt + ux + 0.1, e.yFt + uy + 0.1, t - 0.2]));
    }
  }
  for (const s of S.screens) {
    const f = P.planDir(s.faceDeg);
    const across = { xFt: -f.yFt, yFt: f.xFt };
    const c = { xFt: s.xFt, yFt: s.yFt };
    const pt = (l: number, back: number, z: number): Pt3 => [c.xFt + across.xFt * l - f.xFt * back, c.yFt + across.yFt * l - f.yFt * back, z];
    const hw = s.widthFt / 2;
    const hh = s.heightFt / 2;
    // The screen: a black body with the sample slide on its face. u runs right to left along `across`, so the slide reads the right way round from the front.
    const corners: [Pt3, Pt3, Pt3, Pt3] = [pt(-hw, 0, s.centreFt - hh), pt(hw, 0, s.centreFt - hh), pt(hw, 0, s.centreFt + hh), pt(-hw, 0, s.centreFt + hh)];
    fb.add('screen', quad(corners, [1, 0, 0, 1]));
    fb.add('black', wallProfile((u, d, z) => pt(u, d, z), [[-hw - 0.06, s.centreFt - hh - 0.06], [hw + 0.06, s.centreFt - hh - 0.06], [hw + 0.06, s.centreFt + hh + 0.06], [-hw - 0.06, s.centreFt + hh + 0.06]], 0.01, 0.25));
    // The rolling stand: a column, a foot with four castors.
    fb.add('steel', wallProfile((u, d, z) => pt(u, d, z), [[-0.25, 0.25], [0.25, 0.25], [0.25, s.centreFt], [-0.25, s.centreFt]], 0.26, 0.42));
    fb.add('steel', wallProfile((u, d, z) => pt(u, d, z), [[-1.4, 0.12], [1.4, 0.12], [1.4, 0.3], [-1.4, 0.3]], -0.6, 1.2));
    for (const l of [-1.25, 1.25]) for (const bk of [-0.5, 1.1]) fb.add('black', box(pt(l - 0.08, bk - 0.08, 0), pt(l + 0.08, bk + 0.08, 0.13)));
  }
  // Sun patches: the window light on the floor, added on top of it.
  {
    const d = P.sunDir();
    const glassY = D + P.WINDOW_BAY_FT - 0.12;
    const ops = P.windowOpenings(S);
    P.sunPatches(S).forEach((poly, i) => {
      const o = ops[i];
      // Texture position: where on the glass the ray through this floor point came in.
      const uvOf = (p: P.PlanPt) => {
        const z = ((glassY - p.yFt) * d.zFt) / d.yFt;
        const x = p.xFt + (d.xFt * z) / d.zFt;
        return [(x - o.x0) / (o.x1 - o.x0), (z - o.sillFt) / (o.headFt - o.sillFt)];
      };
      const pos: number[] = [];
      const uv: number[] = [];
      for (const p of poly) {
        pos.push(...T(p.xFt, p.yFt, 0.02));
        uv.push(...uvOf(p));
      }
      const idx: number[] = [];
      for (let k = 1; k < poly.length - 1; k++) idx.push(0, k, k + 1);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      fb.add('sun', g);
    });
  }
  fb.flush(floorGroup, mats, (k) => k !== 'floor' && k !== 'sun');
  root.add(floorGroup);

  // ---------- chairs: one instanced mesh ----------
  const chairs = P.chamberChairs(S);
  const chairMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  chairMat.userData.tint = false;
  const chairMesh = new THREE.InstancedMesh(chairGeometry(), chairMat, Math.max(1, chairs.length));
  chairMesh.name = 'chamber-chairs';
  chairMesh.count = chairs.length;
  const Y = new THREE.Vector3(0, 1, 0);
  const placeChairs = (hidden: Set<number>) => {
    const q = new THREE.Quaternion();
    const m4 = new THREE.Matrix4();
    chairs.forEach((c, i) => {
      q.setFromAxisAngle(Y, -c.facingDeg * D2R);
      const s = hidden.has(i) ? 0 : 1;
      chairMesh.setMatrixAt(i, m4.compose(new THREE.Vector3(...T(c.xFt, c.yFt, 0)), q, new THREE.Vector3(s, s, s)));
    });
    chairMesh.instanceMatrix.needsUpdate = true;
    chairMesh.computeBoundingSphere();
  };
  placeChairs(new Set());
  chairMesh.castShadow = true;
  chairMesh.receiveShadow = true;
  floorGroup.add(chairMesh);
  let hiddenKey = '';

  // ---------- the ceiling, the cove and the chandeliers ----------
  const ceiling = new THREE.Group();
  ceiling.name = 'chamber-ceiling';
  const cb = new Bucket();
  cb.add('ceiling', quad([[flat.x0, flat.y0, C], [flat.x1, flat.y0, C], [flat.x1, flat.y1, C], [flat.x0, flat.y1, C]], [0, 1, 1, 0]));
  // The cove: one curved strip per wall, mitred at the corners, coffers running along it.
  for (const wall of wallIds) {
    const { lengthFt: L, at } = P.wallFrame(wall, S);
    const nu = Math.max(2, Math.round(L / 2));
    // The texture holds 4 coffers along by 2 across the curve: keep them square.
    const rowFt = (Math.PI / 2) * S.coveFt / 2;
    cb.add('cove', grid(nu, 6, (u, v) => {
      const { insetFt, zFt } = P.coveAt(v, S);
      const x = insetFt + (L - 2 * insetFt) * u;
      return { p: at(x, insetFt, zFt), s: x / (4 * rowFt), t: v };
    }));
    // A gilt band where the cove meets the flat ceiling.
    const c = S.coveFt;
    cb.add('gilt', box(at(c - 0.3, c - 0.3, C - 0.25), at(L - c + 0.3, c + 0.05, C)));
  }
  for (const ch of S.chandeliers) buildChandelier(cb, ch);
  cb.flush(ceiling, mats, noCast, true);
  root.add(ceiling);

  // Nothing here is ever picked: skip it in the pointer's ray test.
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.raycast = () => {};
  });

  return {
    root,
    walls,
    ceiling,
    hideChairsNear(points) {
      const hidden = new Set<number>();
      chairs.forEach((c, i) => {
        if (points.some((p) => Math.hypot(p.xFt - c.xFt, p.yFt - c.yFt) < P.CHAIR.widthFt * 0.85)) hidden.add(i);
      });
      const key = [...hidden].join(',');
      if (key === hiddenKey) return false;
      hiddenKey = key;
      placeChairs(hidden);
      return true;
    },
  };

  // ---------- pieces used above ----------

  function buildWindows(b: Bucket, at: (u: number, d: number, z: number) => Pt3, thick: number): void {
    const back = -thick;
    for (const o of P.windowOpenings(S)) {
      const w = o.x1 - o.x0;
      // The bay's floor, the panelled back below the sill, a stone sill.
      b.add('floor', quad([at(o.x0, back, 0.005), at(o.x1, back, 0.005), at(o.x1, 0, 0.005), at(o.x0, 0, 0.005)], [o.x0 / PARQUET_TILE_FT, 0, o.x1 / PARQUET_TILE_FT, thick / PARQUET_TILE_FT]));
      b.add('wood', box(at(o.x0, back, 0), at(o.x1, back + 0.35, o.sillFt - 0.2)));
      b.add('sillPanel', quad([at(o.x0, back + 0.36, 0.5), at(o.x1, back + 0.36, 0.5), at(o.x1, back + 0.36, o.sillFt - 0.3), at(o.x0, back + 0.36, o.sillFt - 0.3)], [0, 0, 1, 1]));
      b.add('darkWood', box(at(o.x0, back + 0.36, 0), at(o.x1, back + 0.48, 0.5)));
      b.add('stone', box(at(o.x0, back, o.sillFt - 0.22), at(o.x1, back + 0.75, o.sillFt)));
      // Panelled reveals up to the panelling height, as in the real bays.
      const wz = Math.min(S.wainscotFt, o.headFt);
      for (const [u0, u1] of [[o.x0, o.x0 + 0.15], [o.x1 - 0.15, o.x1]]) b.add('wood', box(at(u0, back, 0), at(u1, 0, wz)));
      // The glass and its frame: outer frame, a centre mullion and a transom.
      const g0 = o.sillFt;
      const g1 = o.headFt;
      const gd = back + 0.12;
      b.add('glass', quad([at(o.x0, gd, g0), at(o.x1, gd, g0), at(o.x1, gd, g1), at(o.x0, gd, g1)], [0, 0, 1, 1]));
      const fr = 0.22;
      b.add('frame', box(at(o.x0, gd, g0), at(o.x0 + fr, gd + 0.3, g1)));
      b.add('frame', box(at(o.x1 - fr, gd, g0), at(o.x1, gd + 0.3, g1)));
      b.add('frame', box(at(o.x0, gd, g1 - fr), at(o.x1, gd + 0.3, g1)));
      b.add('frame', box(at(o.x0, gd, g0), at(o.x1, gd + 0.3, g0 + fr * 0.6)));
      b.add('frame', box(at(o.x0 + w / 2 - fr * 0.4, gd, g0), at(o.x0 + w / 2 + fr * 0.4, gd + 0.3, g1)));
      const tz = g0 + (g1 - g0) * 0.66;
      b.add('frame', box(at(o.x0, gd, tz - fr * 0.4), at(o.x1, gd + 0.3, tz + fr * 0.4)));
      // A moulded stone surround round the bay's mouth.
      b.add('stone', box(at(o.x0 - 0.3, 0, 0), at(o.x0, 0.2, o.headFt + 0.3)));
      b.add('stone', box(at(o.x1, 0, 0), at(o.x1 + 0.3, 0.2, o.headFt + 0.3)));
      b.add('stone', box(at(o.x0 - 0.3, 0, o.headFt), at(o.x1 + 0.3, 0.2, o.headFt + 0.3)));
    }
  }

  function buildDoor(b: Bucket, at: (u: number, d: number, z: number) => Pt3, thick: number): void {
    const d = S.door;
    const c = d.centerXFt;
    const hw = d.widthFt / 2;
    const sw = Math.max(hw + 0.4, d.surroundWidthFt / 2);
    // The two leaves, set back in the opening.
    const back = -thick * 0.6;
    b.add('door', quad([at(c - hw, back, 0), at(c + hw, back, 0), at(c + hw, back, d.heightFt), at(c - hw, back, d.heightFt)], [0, 0, 1, 1]));
    b.add('darkWood', box(at(c - hw, back - 0.3, 0), at(c + hw, back - 0.02, d.heightFt)));
    // Stone jambs, an entablature, and a pediment up to surroundTopFt.
    const lintel = d.heightFt + 0.2;
    const pedBase = Math.max(lintel + 1, d.surroundTopFt - Math.min(2.2, (d.surroundTopFt - d.heightFt) * 0.5));
    b.add('stone', box(at(c - sw, 0, 0), at(c - hw, 0.5, lintel)));
    b.add('stone', box(at(c + hw, 0, 0), at(c + sw, 0.5, lintel)));
    b.add('stoneDark', box(at(c - sw - 0.05, 0, 0), at(c - hw + 0.05, 0.55, 0.5)));
    b.add('stoneDark', box(at(c + hw - 0.05, 0, 0), at(c + sw + 0.05, 0.55, 0.5)));
    b.add('stone', box(at(c - sw, 0, lintel), at(c + sw, 0.55, pedBase - 0.35)));
    b.add('stoneDark', box(at(c - sw - 0.25, 0, pedBase - 0.35), at(c + sw + 0.25, 0.75, pedBase)));
    b.add('stone', wallProfile(at, [[c - sw - 0.25, pedBase], [c + sw + 0.25, pedBase], [c, d.surroundTopFt]], 0, 0.7));
    b.add('stoneDark', wallProfile(at, [[c - sw - 0.4, pedBase + 0.0], [c, d.surroundTopFt + 0.25], [c + sw + 0.4, pedBase], [c + sw + 0.15, pedBase], [c, d.surroundTopFt - 0.05], [c - sw - 0.15, pedBase]], 0, 0.8));
    // The reveal round the leaves: stone.
    b.add('stone', box(at(c - hw, back, 0), at(c - hw + 0.1, 0, d.heightFt)));
    b.add('stone', box(at(c + hw - 0.1, back, 0), at(c + hw, 0, d.heightFt)));
    b.add('stone', box(at(c - hw, back, d.heightFt - 0.1), at(c + hw, 0, d.heightFt)));
  }

  function buildCabinet(b: Bucket, at: (u: number, d: number, z: number) => Pt3, cab: (typeof S.cabinets)[number]): void {
    const c = cab.centerXFt;
    const hw = cab.widthFt / 2;
    const h = cab.heightFt;
    const dd = cab.depthFt;
    b.add('wood', box(at(c - hw, 0, 0), at(c + hw, dd, h - 0.5)));
    b.add('darkWood', box(at(c - hw - 0.15, 0, h - 0.5), at(c + hw + 0.15, dd + 0.2, h)));
    b.add('darkWood', box(at(c - hw - 0.05, 0, 0), at(c + hw + 0.05, dd + 0.08, 0.5)));
    b.add('cabinetGlass', quad([at(c - hw + 0.25, dd + 0.01, 1.4), at(c + hw - 0.25, dd + 0.01, 1.4), at(c + hw - 0.25, dd + 0.01, h - 0.7), at(c - hw + 0.25, dd + 0.01, h - 0.7)], [0, 0, 1, 1]));
    b.add('wood', box(at(c - hw + 0.25, dd, 0.55), at(c + hw - 0.25, dd + 0.05, 1.3)));
  }

  function buildFireplace(b: Bucket, at: (u: number, d: number, z: number) => Pt3, f: (typeof S.fireplaces)[number], i: number): void {
    const c = f.centerYFt;
    const hw = f.widthFt / 2;
    const h = f.heightFt;
    const fd = P.FIREPLACE_DEPTH_FT;
    const jamb = Math.min(1.1, hw * 0.3);
    const open = Math.min(h - 2.2, 4.2);
    // Hearth, jambs, the dark firebox, the lintel and the mantel shelf.
    b.add('stoneDark', box(at(c - hw - 0.5, 0, 0), at(c + hw + 0.5, fd + 1, 0.12)));
    b.add('stone', box(at(c - hw, 0, 0), at(c - hw + jamb, fd, open)));
    b.add('stone', box(at(c + hw - jamb, 0, 0), at(c + hw, fd, open)));
    b.add('firebox', box(at(c - hw + jamb, 0, 0.12), at(c + hw - jamb, fd - 0.6, open)));
    b.add('stone', box(at(c - hw, 0, open), at(c + hw, fd, h - 0.5)));
    b.add('stoneDark', box(at(c - hw - 0.3, 0, h - 0.5), at(c + hw + 0.3, fd + 0.3, h)));
    b.add('stoneDark', box(at(c - hw + jamb + 0.2, fd, open + 0.4), at(c + hw - jamb - 0.2, fd + 0.08, h - 0.9)));
    // A column in front of each jamb carrying a carved bracket under the shelf.
    for (const u of [c - hw + jamb / 2, c + hw - jamb / 2]) {
      const col = new THREE.CylinderGeometry(jamb * 0.32, jamb * 0.36, h - 1.3, 12);
      const p = at(u, fd + jamb * 0.25, 0.15 + (h - 1.3) / 2);
      col.translate(...T(...p));
      b.add('stoneDark', col);
      b.add('stone', box(at(u - jamb * 0.45, fd - 0.2, h - 1.2), at(u + jamb * 0.45, fd + jamb * 0.7, h - 0.5)));
      b.add('stone', box(at(u - jamb * 0.45, fd - 0.2, 0), at(u + jamb * 0.45, fd + jamb * 0.7, 0.3)));
    }
    // The overmantel: a stone panel up to the painting, then the painting in a gilt frame.
    const pb = Math.max(h + 0.3, f.paintingBottomFt);
    const pt = Math.max(pb + 1, f.paintingTopFt);
    const pw = f.paintingWidthFt / 2;
    b.add('stone', box(at(c - hw * 0.85, 0, h), at(c + hw * 0.85, 0.7, pb - 0.35)));
    b.add('gilt', box(at(c - pw - 0.4, 0, pb - 0.4), at(c + pw + 0.4, 0.35, pt + 0.4)));
    b.add(i % 2 ? 'painting1' : 'painting0', quad([at(c - pw, 0.37, pb), at(c + pw, 0.37, pb), at(c + pw, 0.37, pt), at(c - pw, 0.37, pt)], [0, 0, 1, 1]));
  }

  function buildChandelier(b: Bucket, ch: (typeof S.chandeliers)[number]): void {
    const r = ch.diameterFt / 2;
    const z0 = ch.bottomFt;
    const hgt = Math.min(3.2, Math.max(1.5, r * 1.1));
    const crown = z0 + hgt * 0.72;
    const ring = (rad: number, z: number, tube: number) => {
      const g = new THREE.TorusGeometry(rad, tube, 6, 48);
      g.rotateX(Math.PI / 2);
      g.translate(...T(ch.xFt, ch.yFt, z));
      b.add('gilt', g);
    };
    // A gilt crown ring with candle lamps, a wreath of glass drops hanging in two tiers, a smaller gilt
    // ring below, a glass bowl in the middle, chains to a ceiling rose. Like the two in the room.
    ring(r, crown, 0.12);
    ring(r * 0.97, crown - 0.25, 0.06);
    ring(r * 0.62, z0 + hgt * 0.3, 0.08);
    const drop = (x: number, y: number, z: number, len: number) => {
      const g = new THREE.OctahedronGeometry(0.15, 0);
      g.scale(1, len / 0.3, 1);
      g.translate(...T(x, y, z));
      b.add('crystal', g);
    };
    const tiers = [
      { rad: r * 0.98, z: crown - 0.7, len: 0.9, n: 40 },
      { rad: r * 0.82, z: crown - 1.4, len: 0.8, n: 32 },
      { rad: r * 0.62, z: z0 + hgt * 0.3 - 0.35, len: 0.6, n: 24 },
    ];
    for (const t of tiers)
      for (let k = 0; k < t.n; k++) {
        const a = ((k + (t.n % 2 ? 0.5 : 0)) / t.n) * Math.PI * 2;
        drop(ch.xFt + Math.cos(a) * t.rad, ch.yFt + Math.sin(a) * t.rad, t.z, t.len);
      }
    const bowl = new THREE.SphereGeometry(r * 0.42, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    bowl.scale(1, 0.55, 1);
    bowl.translate(...T(ch.xFt, ch.yFt, z0 + hgt * 0.3));
    b.add('crystal', bowl);
    const n = 16;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const x = ch.xFt + Math.cos(a) * r;
      const y = ch.yFt + Math.sin(a) * r;
      const bulb = new THREE.SphereGeometry(0.13, 8, 6);
      bulb.scale(1, 1.4, 1);
      bulb.translate(...T(x, y, crown + 0.3));
      b.add('lamp', bulb);
      const cup = new THREE.CylinderGeometry(0.09, 0.06, 0.18, 6);
      cup.translate(...T(x, y, crown + 0.12));
      b.add('gilt', cup);
    }
    const centre = new THREE.SphereGeometry(0.42, 12, 8);
    centre.translate(...T(ch.xFt, ch.yFt, z0 + hgt * 0.38));
    b.add('lamp', centre);
    const rodTop = C - 0.2;
    const hub = z0 + hgt + 0.6;
    const rod = new THREE.CylinderGeometry(0.07, 0.07, Math.max(0.1, rodTop - hub), 6);
    rod.translate(...T(ch.xFt, ch.yFt, (rodTop + hub) / 2));
    b.add('gilt', rod);
    const stem = new THREE.CylinderGeometry(0.1, 0.16, hub - (z0 + hgt * 0.3), 8);
    stem.translate(...T(ch.xFt, ch.yFt, (hub + z0 + hgt * 0.3) / 2));
    b.add('gilt', stem);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
      const from = new THREE.Vector3(...T(ch.xFt + Math.cos(a) * r, ch.yFt + Math.sin(a) * r, crown));
      const to = new THREE.Vector3(...T(ch.xFt, ch.yFt, hub));
      const len = from.distanceTo(to);
      const g = new THREE.CylinderGeometry(0.035, 0.035, len, 4);
      g.translate(0, len / 2, 0);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()));
      g.translate(from.x, from.y, from.z);
      b.add('gilt', g);
    }
    const rose = new THREE.CylinderGeometry(0.9, 0.6, 0.35, 16);
    rose.translate(...T(ch.xFt, ch.yFt, C - 0.18));
    b.add('gilt', rose);
  }
}

/**
 * One council chair, facing local +x with its centre on the floor: a pale wood frame with arms, a pale
 * green seat and back. Vertex colours, so every chair in the room is one draw call. The seat is at
 * CHAIR.seatFt, the same height as the seated mannequins' own chair.
 */
function chairGeometry(): THREE.BufferGeometry {
  const parts: [THREE.BufferGeometry, number][] = [];
  const add = (sx: number, sy: number, sz: number, x: number, y: number, z: number, color: number, tilt = 0) => {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    if (tilt) g.rotateZ(tilt);
    g.translate(x, y, z);
    parts.push([g, color]);
  };
  const wood = 0xc98a4a;
  const green = 0x9fd5c0;
  const { widthFt: wdt, depthFt: dep, seatFt } = P.CHAIR;
  const hx = dep / 2;
  const hz = wdt / 2;
  // Legs.
  for (const x of [-hx + 0.12, hx - 0.12]) for (const z of [-hz + 0.1, hz - 0.1]) add(0.13, seatFt - 0.15, 0.13, x, (seatFt - 0.15) / 2, z, wood);
  // Seat rail and cushion.
  add(dep - 0.1, 0.16, wdt - 0.1, 0, seatFt - 0.22, 0, wood);
  add(dep - 0.25, 0.2, wdt - 0.35, 0.03, seatFt - 0.06, 0, green);
  // Back posts, frame and upholstered back, leaning back a little.
  const backH = 1.65;
  for (const z of [-hz + 0.1, hz - 0.1]) add(0.13, backH, 0.13, -hx + 0.1, seatFt + backH / 2 - 0.2, z, wood, 0.08);
  add(0.12, 0.14, wdt - 0.1, -hx + 0.04, seatFt + backH - 0.2, 0, wood, 0.08);
  add(0.14, backH - 0.55, wdt - 0.45, -hx + 0.15, seatFt + backH / 2 - 0.05, 0, green, 0.08);
  // Arms on posts.
  for (const z of [-hz + 0.08, hz - 0.08]) {
    add(dep - 0.3, 0.09, 0.15, 0.0, seatFt + 0.72, z, wood);
    add(0.12, 0.72, 0.12, hx - 0.28, seatFt + 0.36, z, wood);
  }
  const geos = parts.map(([g, color]) => {
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const cols = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      cols[i * 3] = c.r;
      cols[i * 3 + 1] = c.g;
      cols[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.deleteAttribute('uv');
    return g;
  });
  const merged = mergeGeometries(geos)!;
  for (const g of geos) g.dispose();
  return merged;
}

/**
 * Light for the chamber: soft light from overhead (the one shadow-casting light, so the chairs and desks
 * sit on the floor), a cool glow inside each window bay, warm light from the chandeliers, and a warm
 * fill. The sun itself is the patches on the floor (see buildChamber). Returns the shadow-casting light.
 */
export function buildChamberLights(into: THREE.Group): THREE.DirectionalLight {
  const S = P.CHAMBER;
  const { widthFt: W, depthFt: D, ceilingFt: C } = S.box;
  const key = new THREE.DirectionalLight(0xfff4e6, 1.1);
  // A little toward the windows, so shadows fall away from them.
  const d = P.sunDir();
  key.position.set(...T(W / 2 + d.xFt * 12, D / 2 + d.yFt * 12, C + 30));
  key.target.position.set(...T(W / 2, D / 2, 0));
  key.castShadow = true;
  const half = Math.max(W, D) * 0.62 + 2;
  const cam = key.shadow.camera;
  cam.left = -half;
  cam.right = half;
  cam.top = half;
  cam.bottom = -half;
  cam.near = 1;
  cam.far = C + 60;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.blurSamples = 12;
  key.shadow.bias = -0.0002;
  into.add(key, key.target);
  for (const o of P.windowOpenings(S)) {
    const l = new THREE.PointLight(0xe8f0ff, 60, 30, 2);
    l.position.set(...T((o.x0 + o.x1) / 2, D - 2, (o.sillFt + o.headFt) / 2));
    into.add(l);
  }
  for (const ch of S.chandeliers) {
    const l = new THREE.PointLight(0xffd9a6, 150, 0, 2);
    l.position.set(...T(ch.xFt, ch.yFt, ch.bottomFt + 0.6));
    into.add(l);
  }
  into.add(new THREE.HemisphereLight(0xf6efe2, 0x6a4a2c, 0.85));
  return key;
}
