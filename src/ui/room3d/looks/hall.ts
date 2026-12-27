// Convocation Hall in the Model look, built from hallPlan.ts. Every shape is drawn here in code: the
// round bowl and its eight bays, the stage to the university's drawing, 1,725 instanced seats, two
// balconies, the ribbed ceiling and its coloured-glass laylight. Textures are the kit's plaster and
// floor, or canvases drawn here. No photograph is used.
//
// Geometry is merged by material, one bucket per bay, so the whole hall costs about 80 draw calls.
// Each bay is its own group so Overview can hide the bays between the eye and the bowl.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONVOCATION_HALL as H } from '../venue';
import { TILE_FT, type Kit } from './assets';
import { drawSlide, rng } from './drawn';
import * as P from './hallPlan';

export type HallBay = {
  group: THREE.Group;
  /** The ceiling inside the bay's arch: hidden in Overview with the main ceiling, so the balconies show from above. */
  lid: THREE.Group;
  /** Plan angle of the bay's middle, pointing out of the hall. */
  deg: number;
};
export type HallBuild = { root: THREE.Group; bays: HallBay[]; ceiling: THREE.Group };

type Pt = P.PlanPt;
const D2R = Math.PI / 180;
const C = H.center;
const TILE = TILE_FT.wall;

/** Design feet to three.js: [x, z, y]. */
const T = (xFt: number, yFt: number, zFt: number): [number, number, number] => [xFt, zFt, yFt];
const radial = (deg: number) => ({ x: Math.cos(deg * D2R), y: Math.sin(deg * D2R) });

// ---------- geometry helpers ----------

/**
 * A surface sampled on an nu x nv grid. f(u, v) gives a Design point and its texture position in
 * feet. Normals are smooth across the grid; materials are double-sided, so winding does not matter.
 */
function grid(nu: number, nv: number, f: (u: number, v: number) => { p: [number, number, number]; s: number; t: number }, tile = TILE): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const r = f(i / nu, j / nv);
      pos.push(...T(r.p[0], r.p[1], r.p[2]));
      uv.push(r.s / tile, r.t / tile);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      const b = a + 1;
      const c = a + nu + 1;
      const d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Texture positions from world position, on the plane each face mostly lies in. */
function worldUV(g: THREE.BufferGeometry, tile = TILE): THREE.BufferGeometry {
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

/** A six-faced solid from eight Design corners, ordered by (outer, side, top) bits: c[4*o + 2*s + t]. */
function hexa(c: [number, number, number][]): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    // Box x -> outer, z -> side, y -> top (three's y is up).
    const k = (p.getX(i) > 0 ? 4 : 0) + (p.getZ(i) > 0 ? 2 : 0) + (p.getY(i) > 0 ? 1 : 0);
    p.setXYZ(i, ...T(...c[k]));
  }
  g.computeVertexNormals();
  return worldUV(g);
}

/** A solid along a radial line at plan angle deg: r0..r1 out from the centre, l0..l1 across it (toward +angle), z0..z1. */
function radialBox(deg: number, r0: number, r1: number, l0: number, l1: number, z0: number, z1: number): THREE.BufferGeometry {
  const d = radial(deg);
  const c: [number, number, number][] = [];
  for (const r of [r0, r1]) for (const l of [l0, l1]) for (const z of [z0, z1]) c.push([C.xFt + r * d.x - l * d.y, C.yFt + r * d.y + l * d.x, z]);
  return hexa(c);
}

/** An axis-aligned box in Design feet. */
function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): THREE.BufferGeometry {
  const c: [number, number, number][] = [];
  for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) c.push([x, y, z]);
  return hexa(c);
}

/** A box in the hall frame (a along the axis, l across), z0..z1. */
function hallBox(a0: number, a1: number, l0: number, l1: number, z0: number, z1: number): THREE.BufferGeometry {
  const c: [number, number, number][] = [];
  for (const a of [a0, a1]) for (const l of [l0, l1]) for (const z of [z0, z1]) {
    const p = P.toPlan({ a, l });
    c.push([p.xFt, p.yFt, z]);
  }
  return hexa(c);
}

/** A plan polygon pushed up from z0 to z1. */
function prism(poly: Pt[], z0: number, z1: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(poly.map((p) => new THREE.Vector2(p.xFt, -p.yFt)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: z1 - z0, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2); // shape (x, -y) and depth z become three (x, z, y): Design (x, y, z)
  g.translate(0, z0, 0);
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return worldUV(g);
}

/** A flat plan polygon at height z (a ceiling or a ledge). */
function flat(poly: Pt[], z: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(poly.map((p) => new THREE.Vector2(p.xFt, -p.yFt)));
  const g = new THREE.ShapeGeometry(shape);
  g.rotateX(-Math.PI / 2);
  g.translate(0, z, 0);
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return worldUV(g);
}

/** A cylinder strip about the hall's centre: radius r, plan angles deg0..deg1, heights z0(u)..z1(u). */
function ring(r: number, deg0: number, deg1: number, z0: number | ((deg: number) => number), z1: number | ((deg: number) => number), segPerDeg = 0.5): THREE.BufferGeometry {
  const n = Math.max(2, Math.ceil(Math.abs(deg1 - deg0) * segPerDeg));
  const lo = typeof z0 === 'number' ? () => z0 : z0;
  const hi = typeof z1 === 'number' ? () => z1 : z1;
  return grid(n, 1, (u, v) => {
    const deg = deg0 + (deg1 - deg0) * u;
    const p = P.polar(r, deg);
    const z = lo(deg) + (hi(deg) - lo(deg)) * v;
    return { p: [p.xFt, p.yFt, z], s: r * deg * D2R, t: z };
  });
}

/** A flat annular sector at height z between radii r0(deg) and r1(deg). */
function annulus(r0: number | ((deg: number) => number), r1: number | ((deg: number) => number), deg0: number, deg1: number, z: number, segPerDeg = 0.5): THREE.BufferGeometry {
  const n = Math.max(2, Math.ceil(Math.abs(deg1 - deg0) * segPerDeg));
  const a = typeof r0 === 'number' ? () => r0 : r0;
  const b = typeof r1 === 'number' ? () => r1 : r1;
  return grid(n, 1, (u, v) => {
    const deg = deg0 + (deg1 - deg0) * u;
    const r = a(deg) + (b(deg) - a(deg)) * v;
    const p = P.polar(r, deg);
    return { p: [p.xFt, p.yFt, z], s: p.xFt, t: p.yFt };
  });
}

/** Geometry collected per material, merged into one mesh each when the bucket is flushed. */
class Bucket {
  private parts = new Map<string, THREE.BufferGeometry[]>();
  add(key: string, g: THREE.BufferGeometry | null | undefined): void {
    if (!g) return;
    const list = this.parts.get(key) ?? [];
    list.push(g);
    this.parts.set(key, list);
  }
  flush(into: THREE.Group, mats: Record<string, THREE.Material>, flags: Record<string, { cast?: boolean; receive?: boolean }> = {}): void {
    for (const [key, list] of this.parts) {
      for (const g of list) for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
      const merged = mergeGeometries(list.map((g) => (g.index ? g : indexed(g))));
      for (const g of list) g.dispose();
      if (!merged) continue;
      const m = new THREE.Mesh(merged, mats[key]);
      m.name = `hall-${key}`;
      m.castShadow = flags[key]?.cast ?? true;
      m.receiveShadow = flags[key]?.receive ?? true;
      into.add(m);
    }
    this.parts.clear();
  }
}
function indexed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.attributes.position.count;
  g.setIndex(Array.from({ length: n }, (_, i) => i));
  return g;
}

// ---------- canvases ----------

function drawFloor(g: CanvasRenderingContext2D, w: number, h: number) {
  const R = P.BOWL_R;
  const x0 = C.xFt - R;
  const y0 = C.yFt - R;
  const px = (p: Pt) => [((p.xFt - x0) / (2 * R)) * w, ((p.yFt - y0) / (2 * R)) * h] as const;
  const r = rng(7);
  g.fillStyle = '#5d5f63';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},${0.025 + r() * 0.03})`;
    g.fillRect(r() * w, r() * h, 2, 2);
  }
  // The cross aisle and the aisles through the centre blocks: lighter carpet.
  const u = (inset: number) => {
    const pts: Pt[] = [];
    const side = P.TIER_SIDE_FT - inset;
    pts.push(P.toPlan({ a: 45, l: -side }));
    for (let k = 0; k <= 60; k++) {
      const phi = -90 + (180 * k) / 60;
      const s2 = Math.sin(phi * D2R) ** 2;
      const rr = P.TIER_REAR_FT + (P.TIER_SIDE_FT - P.TIER_REAR_FT) * s2 - inset;
      pts.push(P.toPlan({ a: -rr * Math.cos(phi * D2R), l: rr * Math.sin(phi * D2R) }));
    }
    pts.push(P.toPlan({ a: 45, l: side }));
    return pts;
  };
  const fillPoly = (pts: Pt[], color: string) => {
    g.fillStyle = color;
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(...px(p)) : g.moveTo(...px(p))));
    g.closePath();
    g.fill();
  };
  const aisle = '#86888c';
  fillPoly(u(-0.5), aisle);
  fillPoly(u(P.CROSS_AISLE_FT), '#5d5f63');
  g.strokeStyle = aisle;
  g.lineCap = 'butt';
  g.lineWidth = ((P.AISLE_HALF_FT * 2) / (2 * R)) * w;
  const fork = P.toPlan({ a: P.FORK_A_FT, l: 0 });
  g.beginPath();
  g.moveTo(...px(P.toPlan({ a: 40, l: 0 })));
  g.lineTo(...px(fork));
  for (const e of P.forkEnds()) {
    g.moveTo(...px(fork));
    g.lineTo(...px(P.toPlan(e)));
  }
  g.stroke();
  g.beginPath();
  g.arc(...px(fork), g.lineWidth / 2, 0, Math.PI * 2);
  g.fillStyle = aisle;
  g.fill();
}

/** The coloured-glass laylight seen from below: pale in the middle, deeper blue outward, lead lines between panes. */
function drawLaylight(g: CanvasRenderingContext2D, w: number, h: number) {
  const r = rng(23);
  const cx = w / 2;
  const cy = h / 2;
  const R = w / 2;
  g.fillStyle = '#2d3440';
  g.fillRect(0, 0, w, h);
  const rings = [0, 0.07, 0.16, 0.26, 0.36, 0.46, 0.56, 0.66, 0.76, 0.86, 0.94, 1];
  for (let j = 0; j < rings.length - 1; j++) {
    const sectors = j < 2 ? 12 : j < 5 ? 24 : 48;
    for (let k = 0; k < sectors; k++) {
      const a0 = (k / sectors) * Math.PI * 2;
      const a1 = ((k + 1) / sectors) * Math.PI * 2;
      const mid = (rings[j] + rings[j + 1]) / 2;
      // Pale silver-white near the middle, cornflower and deep blue toward the rim; a few amber panes in the border.
      const border = j === rings.length - 2;
      const l = 88 - mid * 34 + (r() - 0.5) * 10;
      const color = border ? (k % 4 === 0 ? `hsl(40, 55%, ${62 + r() * 8}%)` : `hsl(215, 45%, ${48 + r() * 8}%)`) : `hsl(${212 + r() * 10}, ${28 + mid * 40}%, ${l}%)`;
      g.fillStyle = color;
      g.beginPath();
      g.arc(cx, cy, rings[j + 1] * R, a0, a1);
      g.arc(cx, cy, rings[j] * R, a1, a0, true);
      g.closePath();
      g.fill();
    }
  }
  g.strokeStyle = 'rgba(38,44,56,0.9)';
  g.lineWidth = w / 320;
  for (const f of rings) {
    g.beginPath();
    g.arc(cx, cy, f * R, 0, Math.PI * 2);
    g.stroke();
  }
  for (let k = 0; k < 48; k++) {
    const a = (k / 48) * Math.PI * 2;
    const from = k % 4 === 0 ? 0.07 : k % 2 === 0 ? 0.26 : 0.56;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * from * R, cy + Math.sin(a) * from * R);
    g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
    g.stroke();
  }
  // A small medallion at the crown.
  g.fillStyle = '#c9cfd8';
  g.beginPath();
  g.arc(cx, cy, 0.05 * R, 0, Math.PI * 2);
  g.fill();
  g.stroke();
}

/** The pierced ornamental band round the laylight: cream with a row of dark openings. */
function drawBand(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = '#efe6cc';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#3d3a36';
  const n = 16;
  for (let i = 0; i < n; i++) {
    g.beginPath();
    g.ellipse(((i + 0.5) / n) * w, h / 2, w / n / 3, h / 3.2, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = '#c7a75e';
  g.fillRect(0, 0, w, h * 0.1);
  g.fillRect(0, h * 0.9, w, h * 0.1);
}

// ---------- the build ----------

export function buildHall(kit: Kit): HallBuild {
  const root = new THREE.Group();
  root.name = 'hall';
  const side = THREE.DoubleSide;
  const plaster = (color: number, roughness = 0.9) =>
    new THREE.MeshStandardMaterial({ color, map: kit.wall.color ?? null, normalMap: kit.wall.normal ?? null, normalScale: new THREE.Vector2(0.4, 0.4), roughness, side });
  const paint = (color: number, roughness = 0.7, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness, side });
  const floorTex = kit.drawnTexture('hall-floor', 1024, 1024, drawFloor);
  const laylightTex = kit.drawnTexture('hall-laylight', 1024, 1024, drawLaylight);
  const bandTex = kit.drawnTexture('hall-band', 512, 32, drawBand);
  bandTex.wrapS = THREE.RepeatWrapping;
  const slideTex = kit.drawnTexture('hall-slide', 1024, 576, drawSlide);

  const mats: Record<string, THREE.Material> = {
    cream: plaster(0xeee3c4, 0.85), // piers, arches, balcony fronts, ribs
    gold: paint(0xc9a35c, 0.45, 0.35), // gilded mouldings
    bay: plaster(0xb4ced0), // the pale blue-green walls behind the arches
    bayCeil: plaster(0x6f7876), // the shadowy ceilings inside the arches
    dome: plaster(0xa7c6c9, 0.95),
    soffit: plaster(0x55595a),
    terracotta: plaster(0xa45e40, 0.8), // tier parapets and the main-floor wall
    wood: paint(0x3d281b, 0.55), // caps, doors, organ case
    tread: new THREE.MeshStandardMaterial({ color: 0x67696d, map: kit.floor.color ?? null, roughness: 0.95, side }),
    floor: new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.95 }),
    ground: paint(0x26282c, 1),
    stage: paint(0x2c2d30, 0.6),
    step: paint(0x38393c, 0.7),
    rail: paint(0x1f2022, 0.45, 0.6),
    pipe: paint(0xcaa457, 0.32, 0.85),
    drape: paint(0x1c2c86, 0.95),
    screenFrame: paint(0x141414, 0.6),
    screen: new THREE.MeshStandardMaterial({ color: 0xffffff, map: slideTex, emissive: 0xffffff, emissiveMap: slideTex, emissiveIntensity: 0.55, roughness: 0.9 }),
    blank: new THREE.MeshStandardMaterial({ color: 0x6f7075, emissive: 0x6c6d72, emissiveIntensity: 0.25, roughness: 0.9 }),
    laylight: new THREE.MeshStandardMaterial({ color: 0xffffff, map: laylightTex, emissive: 0xffffff, emissiveMap: laylightTex, emissiveIntensity: 1.1, roughness: 0.5, side }),
    band: new THREE.MeshStandardMaterial({ color: 0xffffff, map: bandTex, roughness: 0.7, side }),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfff7e8, emissive: 0xfff0d2, emissiveIntensity: 1.6, roughness: 0.4 }),
    exit: new THREE.MeshStandardMaterial({ color: 0x2fae5a, emissive: 0x2fae5a, emissiveIntensity: 1.2 }),
  };
  for (const m of Object.values(mats)) m.userData.tint = false;
  const noShadow = { cast: false, receive: false };
  const flags = { floor: { cast: false }, ground: { cast: false, receive: false }, laylight: noShadow, lamp: noShadow, band: noShadow, screen: { cast: false }, exit: noShadow, dome: { receive: false }, soffit: { cast: true } };

  // ---------- the floor, the tiers and the stage (always drawn) ----------
  const floorGroup = new THREE.Group();
  floorGroup.name = 'hall-floor';
  const fb = new Bucket();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(H.box.widthFt, H.box.depthFt), mats.ground);
  ground.rotation.x = -Math.PI / 2;
  // Well below the bowl floor, and pushed back in depth: from an Overview 250 ft away the depth buffer
  // cannot tell surfaces half an inch apart, and the dark ground flashed through the floor in bands.
  ground.position.set(...T(H.box.widthFt / 2, H.box.depthFt / 2, -0.4));
  mats.ground.polygonOffset = true;
  mats.ground.polygonOffsetFactor = 1;
  mats.ground.polygonOffsetUnits = 4;
  ground.receiveShadow = true;
  floorGroup.add(ground);
  {
    // The bowl floor: a disc whose texture maps square onto the plan.
    const n = 128;
    const R = P.BOWL_R;
    const g = grid(n, 1, (u, v) => {
      const deg = 360 * u;
      const p = P.polar(R * v, deg);
      return { p: [p.xFt, p.yFt, 0], s: ((p.xFt - (C.xFt - R)) / (2 * R)) * TILE, t: (1 - (p.yFt - (C.yFt - R)) / (2 * R)) * TILE };
    });
    fb.add('floor', g);
  }

  // Raised tiers: one tread per row, each with its riser, between the U-shaped front and the bowl wall.
  const frontR = (off: number) => {
    const fa = Math.min(off, 360 - off);
    const s = Math.sin(fa * D2R);
    return fa < 90 ? P.TIER_SIDE_FT / Math.max(1e-3, s) : P.TIER_REAR_FT + (P.TIER_SIDE_FT - P.TIER_REAR_FT) * s * s;
  };
  const off0 = P.TIER_END_DEG;
  const off1 = 360 - P.TIER_END_DEG;
  const STEP = 1.5;
  for (let k = 0; k < P.TIER_ROWS; k++) {
    const r0 = P.TIER_BASE_FT + k * P.TIER_ROW_PITCH_FT;
    const r1 = k === P.TIER_ROWS - 1 ? P.BOWL_R : r0 + P.TIER_ROW_PITCH_FT;
    const z = P.tierFloorFt(k);
    // Runs of angle where this row exists.
    const runs: [number, number][] = [];
    let start: number | null = null;
    for (let off = off0; off <= off1 + 1e-6; off += STEP / 4) {
      const ok = Math.max(r0, frontR(off)) < r1 - 0.05;
      if (ok && start === null) start = off;
      if (!ok && start !== null) {
        runs.push([start, off - STEP / 4]);
        start = null;
      }
    }
    if (start !== null) runs.push([start, off1]);
    for (const [a, b] of runs) {
      const deg0 = H.stageDeg + a;
      const deg1 = H.stageDeg + b;
      const rin = (deg: number) => Math.min(r1 - 0.05, Math.max(r0, frontR(P.offsetOf(deg))));
      fb.add('tread', annulus(rin, r1, deg0, deg1, z, 1 / STEP));
      // The riser in front of this row, down to the floor.
      const n = Math.max(2, Math.ceil((b - a) / STEP));
      fb.add('tread', grid(n, 1, (u, v) => {
        const deg = deg0 + (deg1 - deg0) * u;
        const p = P.polar(rin(deg), deg);
        return { p: [p.xFt, p.yFt, z * v], s: rin(deg) * deg * D2R, t: z * v };
      }));
      // End caps where the row stops (beside the stage).
      for (const deg of [deg0, deg1]) {
        const d = radial(deg);
        const r = rin(deg);
        fb.add('tread', grid(1, 1, (u, v) => ({ p: [C.xFt + d.x * (r + (r1 - r) * u), C.yFt + d.y * (r + (r1 - r) * u), z * v], s: u * (r1 - r), t: z * v })));
      }
    }
  }
  // The parapet along the tier front: terracotta, with a dark wooden cap.
  {
    const parapetTop = (off: number) => P.tierFloorFt(Math.max(0, P.tierRowAt(frontR(off) + 0.05))) + 2.4;
    const deg0 = H.stageDeg + off0;
    const deg1 = H.stageDeg + off1;
    const n = Math.ceil((off1 - off0) / 1);
    const at = (u: number, inset: number) => {
      const deg = deg0 + (deg1 - deg0) * u;
      const off = P.offsetOf(deg);
      const p = P.polar(frontR(off) - inset, deg);
      return { p, top: parapetTop(off), deg };
    };
    fb.add('terracotta', grid(n, 1, (u, v) => {
      const { p, top, deg } = at(u, 0.35);
      return { p: [p.xFt, p.yFt, top * v], s: deg * D2R * 30, t: top * v };
    }));
    fb.add('wood', grid(n, 1, (u, v) => {
      const { p: a, top } = at(u, 0.5);
      const { p: b } = at(u, -0.1);
      return { p: [a.xFt + (b.xFt - a.xFt) * v, a.yFt + (b.yFt - a.yFt) * v, top + 0.02], s: u * 100, t: v };
    }));
    fb.add('wood', grid(n, 1, (u, v) => {
      const { p, top } = at(u, 0.5);
      return { p: [p.xFt, p.yFt, top - 0.35 + 0.37 * v], s: u * 100, t: v };
    }));
  }
  // Two portals in the parapet behind the centre floor, each with a pair of dark doors.
  for (const d of P.doorPlaces().filter((x) => x.kind === 'vomitory')) {
    const deg = P.angleOf(d.center);
    const r = P.radiusOf(d.center);
    fb.add('terracotta', radialBox(deg, r - 0.6, r + 0.6, -d.widthFt / 2 - 0.9, d.widthFt / 2 + 0.9, 0, d.heightFt + 1.2));
    fb.add('wood', radialBox(deg, r - 0.65, r - 0.55, -d.widthFt / 2 - 0.5, d.widthFt / 2 + 0.5, d.heightFt + 0.6, d.heightFt + 1.3));
    fb.add('wood', radialBox(deg, r - 0.64, r - 0.6, -d.widthFt / 2, d.widthFt / 2, 0, d.heightFt));
    fb.add('exit', radialBox(deg, r - 0.7, r - 0.62, -0.45, 0.45, d.heightFt + 0.7, d.heightFt + 1.15));
  }

  // The stage: steps, platform and tiers stacked from the floor, then the fixed organ console.
  for (const b of P.stageBlocks()) fb.add(b.id.startsWith('step') ? 'step' : 'stage', prism(b.outline, 0, b.zFt));
  {
    const c = P.consoleCorners();
    const z0 = H.stage.platformFt;
    // hexa's corner order is (back, side, top): front +l, front -l, back +l, back -l, each low then high.
    const corners: [number, number, number][] = [];
    for (const q of [c[0], c[1], c[3], c[2]]) for (const z of [z0, z0 + 4.2]) corners.push([q.xFt, q.yFt, z]);
    fb.add('wood', hexa(corners));
  }
  // Blue drapes along the back of the stage, hung in folds.
  {
    const { rearA, rearHalf, halfChord, tipA } = P.STAGE;
    const fold = (s: number) => 0.28 * Math.sin(s * 2.6);
    const top = H.screens.main.bottomFt - 1;
    const segs: [P.HallPt, P.HallPt][] = [
      [{ a: tipA - 1, l: -halfChord + 1.4 }, { a: rearA - 0.8, l: -rearHalf }],
      [{ a: rearA - 0.8, l: -rearHalf }, { a: rearA - 0.8, l: rearHalf }],
      [{ a: rearA - 0.8, l: rearHalf }, { a: tipA - 1, l: halfChord - 1.4 }],
    ];
    for (const [p0, p1] of segs) {
      const len = Math.hypot(p1.a - p0.a, p1.l - p0.l);
      const na = -(p1.l - p0.l) / len;
      const nl = (p1.a - p0.a) / len;
      fb.add('drape', grid(Math.ceil(len * 3), 1, (u, v) => {
        const s = u * len;
        const f = fold(s);
        const p = P.toPlan({ a: p0.a + (p1.a - p0.a) * u + na * f, l: p0.l + (p1.l - p0.l) * u + nl * f });
        return { p: [p.xFt, p.yFt, top * v], s, t: top * v };
      }));
    }
  }
  fb.flush(floorGroup, mats, flags);
  root.add(floorGroup);

  // Seats on the main floor: one instanced mesh.
  const seats = P.hallSeats();
  const seatGeo = seatGeometry();
  const seatMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.05 });
  seatMat.userData.tint = false;
  const seatMesh = (list: P.Seat[], name: string) => {
    const m = new THREE.InstancedMesh(seatGeo, seatMat, list.length);
    m.name = name;
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    const mat = new THREE.Matrix4();
    const Y = new THREE.Vector3(0, 1, 0);
    list.forEach((s, i) => {
      q.setFromAxisAngle(Y, -s.facingDeg * D2R);
      m.setMatrixAt(i, mat.compose(new THREE.Vector3(...T(s.xFt, s.yFt, s.zFt)), q, one));
    });
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };
  root.add(seatMesh(seats.filter((s) => s.level === 'main'), 'hall-seats-main'));

  // ---------- the eight bays ----------
  const bays: HallBay[] = [];
  const DR = P.DRUM_R;
  const PIER_IN = DR - 1.2; // pier and arch faces stand proud of the drum
  const BAY_R = P.BAY_REAR_FT;
  const SOFFIT = P.FIRST_SOFFIT_FT;
  const spring = H.ceiling.springFt;
  const { halfSpan, springFt: archSpring, crownFt: archCrown } = P.ARCH;
  const half = H.bayDeg / 2;
  /** Half the angle a bay is open at radius r, inside its two pier boxes. */
  const openDeg = (r: number) => half - Math.asin(P.PIER_HALF_FT / r) / D2R;

  for (let i = 0; i < H.bays; i++) {
    const deg = P.bayCenterDeg(i);
    const group = new THREE.Group();
    group.name = `hall-bay-${i}`;
    const b = new Bucket();

    // Pier halves on both sides of this bay: the half toward this bay of each pier.
    for (const [pd, l0, l1] of [
      [deg + half, -P.PIER_HALF_FT, 0],
      [deg - half, 0, P.PIER_HALF_FT],
    ] as [number, number, number][]) {
      b.add('cream', radialBox(pd, PIER_IN, DR + P.ARCH_DEPTH_FT, l0, l1, SOFFIT, spring));
      b.add('bay', radialBox(pd, DR + P.ARCH_DEPTH_FT, BAY_R + 0.5, l0, l1, SOFFIT, archCrown + 0.02));
      // The impost where the arch springs, and a plinth band at balcony level.
      b.add('cream', radialBox(pd, PIER_IN - 0.35, DR, l0 * 1.08, l1 * 1.08, archSpring - 0.8, archSpring));
      b.add('gold', radialBox(pd, PIER_IN - 0.06, DR, l0 * 1.01, l1 * 1.01, archSpring - 1.0, archSpring - 0.8));
    }

    // The arch: a cream band on the drum face, its underside, and the wall above it up to the ceiling.
    const s2deg = (s: number) => deg + (s / DR) / D2R;
    const band = P.ARCH_BAND_FT;
    const arc = (rad: number, th: number) => ({ s: rad * Math.cos(th), z: archSpring + rad * Math.sin(th) });
    b.add('cream', grid(48, 1, (u, v) => {
      const th = Math.PI * u;
      const p = arc(halfSpan + band * v, th);
      const q = P.polar(PIER_IN - 0.05, s2deg(p.s));
      return { p: [q.xFt, q.yFt, p.z], s: p.s, t: p.z };
    }));
    b.add('cream', grid(48, 1, (u, v) => {
      const p = arc(halfSpan, Math.PI * u);
      const q = P.polar(PIER_IN - 0.05 + (DR + P.ARCH_DEPTH_FT - PIER_IN + 0.05) * v, s2deg(p.s));
      return { p: [q.xFt, q.yFt, p.z], s: p.s, t: v * 3 };
    }));
    b.add('cream', grid(48, 1, (u, v) => {
      const p = arc(halfSpan + band, Math.PI * u);
      const q = P.polar(PIER_IN - 0.05 + (DR - PIER_IN + 0.05) * v, s2deg(p.s));
      return { p: [q.xFt, q.yFt, p.z], s: p.s, t: v };
    }));
    // The spandrels: drum wall between the arch band and the ceiling's spring line.
    b.add('dome', grid(48, 1, (u, v) => {
      const sMax = halfSpan + band;
      const s = -sMax + 2 * sMax * u;
      const zb = archSpring + Math.sqrt(Math.max(0, sMax * sMax - s * s));
      const z = zb + (spring - zb) * v;
      const q = P.polar(DR, s2deg(s));
      return { p: [q.xFt, q.yFt, z], s, t: z };
    }));
    // The cornice at the spring line.
    {
      const d0 = deg - half;
      const d1 = deg + half;
      b.add('cream', annulus(DR - 2, DR, d0, d1, spring + 0.7, 1));
      b.add('cream', ring(DR - 2, d0, d1, spring - 0.2, spring + 0.7, 1));
      b.add('cream', annulus(DR - 2, DR, d0, d1, spring - 0.2, 1));
      b.add('gold', ring(DR - 2.05, d0, d1, spring - 0.2, spring + 0.05, 1));
    }

    if (i === 0) {
      buildOrganBay(b, deg);
    } else {
      // Behind the arch: the bay's rear wall and its ceiling.
      const rearOpen = openDeg(BAY_R);
      b.add('bay', ring(BAY_R, deg - rearOpen, deg + rearOpen, SOFFIT, archCrown, 1));
      b.add('bayCeil', annulus(DR + P.ARCH_DEPTH_FT, BAY_R, deg - openDeg(DR), deg + openDeg(DR), archCrown, 1));

      // The main-floor wall below the first balcony, and the balcony's underside.
      const w0 = Math.max(deg - half, H.stageDeg + P.TIER_END_DEG - 4);
      const w1 = Math.min(deg + half, H.stageDeg + 360 - P.TIER_END_DEG + 4);
      if (w1 > w0) b.add('terracotta', ring(P.BOWL_R, w0, w1, 0, SOFFIT, 1));
      b.add('soffit', annulus(DR, BAY_R, deg - half, deg + half, SOFFIT, 1));

      buildFirstBalcony(b, deg);
      buildSecondBalcony(b, deg);
    }
    // Doors beside the stage, on the main-floor wall.
    for (const d of P.doorPlaces().filter((x) => x.kind === 'wall' && bayIndex(P.angleOf(x.center)) === i)) addDoor(b, d);
    // Side screens.
    for (const s of P.screenPlaces().filter((x) => x.id !== 'main' && bayIndex(P.angleOf(x.center)) === i)) addScreen(b, s, 'blank');

    b.flush(group, mats, flags);
    const lid = new THREE.Group();
    lid.name = `hall-bay-${i}-lid`;
    for (const m of group.children.filter((o) => o.name === 'hall-bayCeil')) lid.add(m);
    group.add(lid);
    const balconySeats = seats.filter((s) => s.level !== 'main' && s.bay === i);
    if (balconySeats.length) group.add(seatMesh(balconySeats, `hall-seats-bay-${i}`));
    bays.push({ group, lid, deg });
    root.add(group);
  }

  // ---------- the ceiling ----------
  const ceiling = new THREE.Group();
  ceiling.name = 'hall-ceiling';
  const cb = new Bucket();
  {
    const n = 24;
    cb.add('dome', grid(128, n, (u, v) => {
      const { r, z } = P.domeAt(v);
      const p = P.polar(r, 360 * u);
      return { p: [p.xFt, p.yFt, z], s: r * 2 * Math.PI * u, t: v * 40 };
    }));
    // Ribs: a cream band along the ceiling from each pier to the laylight ring.
    for (let k = 0; k < H.bays; k++) {
      const pd = P.pierDeg(k);
      const dir = radial(pd);
      const across = { x: -dir.y, y: dir.x };
      const W = 1.6;
      const depth = 1.1;
      const at = (t: number, l: number, inset: number) => {
        const a = P.domeAt(t);
        const e = 1e-3;
        const b2 = P.domeAt(Math.min(1, t + e));
        const b1 = P.domeAt(Math.max(0, t - e));
        // Inward normal of the section curve (toward the centre and down).
        const tr = b2.r - b1.r;
        const tz = b2.z - b1.z;
        const len = Math.hypot(tr, tz) || 1;
        let nr = tz / len;
        let nz = -tr / len;
        if (nz > 0) {
          nr = -nr;
          nz = -nz;
        }
        const r = a.r + nr * inset;
        const z = a.z + nz * inset;
        return [C.xFt + dir.x * r + across.x * l, C.yFt + dir.y * r + across.y * l, z] as [number, number, number];
      };
      cb.add('cream', grid(1, 24, (u, v) => ({ p: at(v, -W + 2 * W * u, depth), s: u * 3, t: v * 40 })));
      for (const l of [-W, W]) cb.add('cream', grid(1, 24, (u, v) => ({ p: at(v, l, depth * u), s: u, t: v * 40 })));
      cb.add('gold', grid(1, 24, (u, v) => ({ p: at(v, (-W + 2 * W * u) * 0.25, depth + 0.03), s: u, t: v * 40 })));
    }
    // The laylight: a flat ring, a pierced band, and the glass cap above it.
    const R = H.ceiling.laylightRadiusFt;
    const rz = P.RING_Z_FT;
    cb.add('cream', annulus(R, R + P.LAYLIGHT_RING_FT, 0, 360, rz, 0.5));
    cb.add('gold', annulus(R + P.LAYLIGHT_RING_FT - 0.4, R + P.LAYLIGHT_RING_FT, 0, 360, rz - 0.05, 0.5));
    {
      const g = grid(128, 1, (u, v) => {
        const p = P.polar(R, 360 * u);
        return { p: [p.xFt, p.yFt, rz + 1.5 * v], s: u * 24 * TILE, t: v * TILE };
      });
      cb.add('band', g);
    }
    cb.add('laylight', grid(96, 12, (u, v) => {
      const r = R * v;
      const deg = 360 * u;
      const p = P.polar(r, deg);
      const c = { s: 0.5 + 0.5 * v * Math.cos(deg * D2R), t: 0.5 + 0.5 * v * Math.sin(deg * D2R) };
      return { p: [p.xFt, p.yFt, P.laylightZAt(r)], s: c.s * TILE, t: c.t * TILE };
    }));
    // Pendant lamps on rods.
    for (const c of P.chandelierPoints()) {
      const g = new THREE.SphereGeometry(1.15, 16, 10);
      g.translate(...T(c.xFt, c.yFt, c.zFt));
      cb.add('lamp', g);
      const top = P.domeZAt(P.radiusOf(c));
      const rod = new THREE.CylinderGeometry(0.06, 0.06, top - c.zFt, 6);
      rod.translate(...T(c.xFt, c.yFt, (top + c.zFt) / 2));
      cb.add('rail', rod);
      const cap = new THREE.CylinderGeometry(0.25, 0.6, 0.6, 12);
      cap.translate(...T(c.xFt, c.yFt, c.zFt + 1.3));
      cb.add('gold', cap);
    }
  }
  cb.flush(ceiling, mats, flags);
  root.add(ceiling);

  return { root, bays, ceiling };

  // ---------- pieces used above ----------

  function bayIndex(deg: number): number {
    for (let k = 0; k < H.bays; k++) if (P.inBay(P.polar(10, deg), k)) return k;
    return 0;
  }

  function addDoor(bk: Bucket, d: P.DoorPlace): void {
    const deg = P.angleOf(d.center);
    const r = P.radiusOf(d.center);
    const w = d.widthFt / 2;
    const z0 = d.sillFt;
    const z1 = d.sillFt + d.heightFt;
    bk.add('wood', radialBox(deg, r - 0.12, r + 0.05, -w, w, z0, z1));
    // A dark architrave with a small pediment, and the exit sign above.
    bk.add('wood', radialBox(deg, r - 0.35, r, -w - 0.55, -w, 0, z1 + 0.5));
    bk.add('wood', radialBox(deg, r - 0.35, r, w, w + 0.55, 0, z1 + 0.5));
    bk.add('wood', radialBox(deg, r - 0.45, r, -w - 0.8, w + 0.8, z1 + 0.5, z1 + 1.1));
    bk.add('wood', radialBox(deg, r - 0.35, r, -w - 0.4, w + 0.4, z1 + 1.1, z1 + 1.6));
    bk.add('exit', radialBox(deg, r - 0.5, r - 0.42, -0.5, 0.5, z1 + 1.75, z1 + 2.2));
  }

  function addScreen(bk: Bucket, s: P.ScreenPlace, key: 'screen' | 'blank'): void {
    const f = radial(s.facingDeg);
    const across = { x: -f.y, y: f.x };
    const w = s.widthFt / 2;
    const h = s.heightFt / 2;
    const c = s.center;
    const corner = (l: number, z: number, back: number): [number, number, number] => [c.xFt + across.x * l - f.x * back, c.yFt + across.y * l - f.y * back, c.zFt + z];
    const frame: [number, number, number][] = [];
    for (const o of [0.25, 0.02]) for (const l of [-w - 0.3, w + 0.3]) for (const z of [-h - 0.3, h + 0.3]) frame.push(corner(l, z, o));
    bk.add('screenFrame', hexa(frame));
    bk.add(key, grid(1, 1, (u, v) => {
      // u runs right to left as seen by the audience, so the picture reads the right way round.
      const p = corner(w - 2 * w * u, -h + 2 * h * v, -0.01);
      return { p, s: u * TILE, t: v * TILE };
    }));
  }

  function buildOrganBay(bk: Bucket, deg: number): void {
    const { rearA, rearHalf, halfChord, tipA } = P.STAGE;
    const top = archCrown;
    // The stage's back and splayed side walls. Inside the organ bay they rise to the bay ceiling; past
    // the piers they stop under the first balcony.
    const sides: P.HallPt[] = [];
    const pierLine = (sgn: number) => (a: number, l: number) => {
      // Signed distance from a hall-frame point to the pier line on side sgn, positive inside the bay.
      const pd = (half * sgn) * D2R;
      return -(a * Math.sin(pd) - l * Math.cos(pd)) * sgn - P.PIER_HALF_FT;
    };
    for (const sgn of [-1, 1]) {
      const p0 = { a: rearA, l: sgn * rearHalf };
      const p1 = { a: tipA, l: sgn * halfChord };
      // Where the splay meets the inner face of the pier.
      let lo = 0;
      let hi = 1;
      const inside = (t: number) => pierLine(sgn)(p0.a + (p1.a - p0.a) * t, p0.l + (p1.l - p0.l) * t) > 0;
      for (let k = 0; k < 40; k++) {
        const m = (lo + hi) / 2;
        if (inside(m)) lo = m;
        else hi = m;
      }
      const cut = { a: p0.a + (p1.a - p0.a) * lo, l: p0.l + (p1.l - p0.l) * lo };
      const wall = (q0: P.HallPt, q1: P.HallPt, z0: number, z1: number) =>
        grid(4, 1, (u, v) => {
          const p = P.toPlan({ a: q0.a + (q1.a - q0.a) * u, l: q0.l + (q1.l - q0.l) * u });
          return { p: [p.xFt, p.yFt, z0 + (z1 - z0) * v], s: u * Math.hypot(q1.a - q0.a, q1.l - q0.l), t: z0 + (z1 - z0) * v };
        });
      bk.add('bay', wall(p0, cut, 0, top));
      bk.add('bay', wall(cut, p1, 0, SOFFIT));
      sides.push(cut);
    }
    bk.add('bay', grid(4, 1, (u, v) => {
      const p = P.toPlan({ a: rearA, l: -rearHalf + 2 * rearHalf * u });
      return { p: [p.xFt, p.yFt, top * v], s: u * rearHalf * 2, t: top * v };
    }));
    // The chamber's ceiling, from the back wall to the arch.
    const front = DR + P.ARCH_DEPTH_FT;
    const poly: Pt[] = [P.toPlan({ a: rearA, l: -rearHalf }), P.toPlan(sides[0])];
    for (let k = 0; k <= 12; k++) poly.push(P.polar(front, deg - openDeg(front) + (2 * openDeg(front) * k) / 12));
    poly.push(P.toPlan(sides[1]), P.toPlan({ a: rearA, l: rearHalf }));
    bk.add('bayCeil', flat(poly, top));

    // The organ: a dark case with gilded pipes in towers and flats, above the main screen.
    const m = H.screens.main;
    const caseFront = m.fromCentreFt + 1.6;
    const z0 = m.bottomFt + m.heightFt + 0.5;
    const W = 13.5;
    bk.add('wood', hallBox(caseFront, rearA - 0.5, -W, W, z0, z0 + 2.6));
    bk.add('wood', hallBox(caseFront + 3, rearA - 0.5, -W, W, z0 + 2.6, top - 0.5));
    bk.add('gold', hallBox(caseFront - 0.1, caseFront + 0.2, -W, W, z0 + 2.4, z0 + 2.7));
    const pipes: { l: number; a: number; len: number; r: number }[] = [];
    const towers = [
      { l: 0, n: 7, len: 10.5, r: 0.36, out: 1.2 },
      { l: -7.2, n: 5, len: 8.6, r: 0.32, out: 0.9 },
      { l: 7.2, n: 5, len: 8.6, r: 0.32, out: 0.9 },
      { l: -12.2, n: 5, len: 9.4, r: 0.33, out: 0.9 },
      { l: 12.2, n: 5, len: 9.4, r: 0.33, out: 0.9 },
    ];
    for (const t of towers)
      for (let k = 0; k < t.n; k++) {
        const th = Math.PI * (k / (t.n - 1));
        pipes.push({ l: t.l + Math.cos(th) * t.out * 1.1, a: caseFront + 1.3 - Math.sin(th) * t.out, len: t.len * (1 - 0.05 * Math.abs(k - (t.n - 1) / 2)), r: t.r });
      }
    for (const [from, to, n] of [
      [1.9, 5.5, 6],
      [-5.5, -1.9, 6],
      [8.7, 10.6, 3],
      [-10.6, -8.7, 3],
    ] as [number, number, number][])
      for (let k = 0; k < n; k++) {
        const l = from + ((to - from) * k) / (n - 1);
        const towardTower = Math.abs(l) < 6 ? 1 - Math.abs(Math.abs(l) - 3.7) / 3 : 0.6;
        pipes.push({ l, a: caseFront + 1.6, len: 5 + 2 * towardTower, r: 0.24 });
      }
    for (const p of pipes) {
      const at = P.toPlan({ a: p.a, l: p.l });
      const foot = new THREE.CylinderGeometry(p.r, 0.08, 1.1, 10);
      foot.translate(...T(at.xFt, at.yFt, z0 + 2.7 + 0.55));
      const body = new THREE.CylinderGeometry(p.r, p.r, p.len, 12, 1, true);
      body.translate(...T(at.xFt, at.yFt, z0 + 2.7 + 1.1 + p.len / 2));
      bk.add('pipe', foot);
      bk.add('pipe', body);
      // A dark mouth on the front of each pipe.
      const mouth = P.toPlan({ a: p.a - p.r * 0.98, l: p.l });
      bk.add('wood', box(mouth.xFt - p.r * 0.5, mouth.xFt + p.r * 0.5, mouth.yFt - 0.04, mouth.yFt + 0.04, z0 + 4.0, z0 + 4.0 + p.r * 1.4));
    }
    for (const t of towers) bk.add('wood', hallBox(caseFront + 0.1, caseFront + 2.8, t.l - t.out - 0.7, t.l + t.out + 0.7, z0 + 2.7 + 1.1 + t.len + 0.2, z0 + 2.7 + 1.1 + t.len + 1.2));

    // The main screen, hung under the organ, facing the audience.
    addScreen(bk, P.screenPlaces()[0], 'screen');
  }

  function buildFirstBalcony(bk: Bucket, deg: number): void {
    const b = P.FIRST;
    const front = b.frontRadiusFt;
    const railTop = b.deckFrontFt + b.railFt;
    const span = (r: number) => [deg - openDeg(r), deg + openDeg(r)] as const;
    const [f0, f1] = span(front);
    // The curved front: cream fascia, a gilded line, the wooden cap.
    bk.add('cream', ring(front, f0, f1, SOFFIT, railTop, 1));
    bk.add('cream', ring(front + 0.6, f0, f1, b.deckFrontFt, railTop, 1));
    bk.add('wood', annulus(front - 0.12, front + 0.72, f0, f1, railTop, 1));
    bk.add('gold', ring(front - 0.06, f0, f1, b.deckFrontFt + 0.4, b.deckFrontFt + 0.75, 1));
    bk.add('cream', ring(front - 0.18, f0, f1, SOFFIT - 0.05, SOFFIT + 0.45, 1));
    // Stepped deck: a walk behind the front, then one tread and riser per row.
    let prevZ: number = b.deckFrontFt;
    bk.add('tread', annulus(front + 0.6, P.balconyRow(b, 0).from, f0, f1, b.deckFrontFt, 1));
    for (let k = 0; k < b.rows; k++) {
      const row = P.balconyRow(b, k);
      const to = k === b.rows - 1 ? P.BAY_REAR_FT : row.to;
      const [a0, a1] = span(row.from);
      bk.add('tread', annulus(row.from, to, a0, a1, row.zFt, 1));
      if (row.zFt > prevZ) bk.add('tread', ring(row.from, a0, a1, prevZ, row.zFt, 1));
      prevZ = row.zFt;
    }
  }

  function buildSecondBalcony(bk: Bucket, deg: number): void {
    const b = P.SECOND;
    const n = radial(deg);
    const across = { x: -n.y, y: n.x };
    const tMax = (d: number) => d * Math.tan(half * D2R) - P.PIER_HALF_FT / Math.cos(half * D2R);
    const at = (d: number, t: number, z: number): [number, number, number] => [C.xFt + n.x * d + across.x * t, C.yFt + n.y * d + across.y * t, z];
    const tread = (d0: number, d1: number, z: number) => grid(2, 1, (u, v) => {
      const d = d0 + (d1 - d0) * v;
      const t = -tMax(d) + 2 * tMax(d) * u;
      return { p: at(d, t, z), s: t, t: d };
    });
    const face = (d: number, z0: number, z1: number) => grid(2, 1, (u, v) => {
      const t = -tMax(d) + 2 * tMax(d) * u;
      return { p: at(d, t, z0 + (z1 - z0) * v), s: t, t: z0 + (z1 - z0) * v };
    });
    const front = b.frontRadiusFt;
    const under = b.deckFrontFt - 1.2;
    const wallTop = b.deckFrontFt + 1;
    const railTop = b.deckFrontFt + b.railFt;
    const backD = b.rearRadiusFt + 0.4;
    const backUnder = b.deckRearFt - 1.5;
    // A low cream front with a dark metal railing on top.
    bk.add('cream', face(front, under, wallTop));
    bk.add('cream', face(front + 0.5, b.deckFrontFt, wallTop));
    bk.add('wood', tread(front - 0.1, front + 0.6, wallTop));
    bk.add('gold', face(front - 0.04, under + 0.2, under + 0.55));
    const tm = tMax(front);
    const rails: THREE.BufferGeometry[] = [];
    const posts = Math.max(2, Math.round((2 * tm) / 3.2));
    for (let k = 0; k <= posts; k++) {
      const t = -tm + 0.2 + ((2 * tm - 0.4) * k) / posts;
      const c0 = at(front + 0.2, t, wallTop);
      rails.push(box(c0[0] - 0.06, c0[0] + 0.06, c0[1] - 0.06, c0[1] + 0.06, wallTop, railTop));
    }
    for (const [z, th] of [[railTop, 0.12], [wallTop + (railTop - wallTop) * 0.45, 0.05]] as [number, number][]) {
      const c: [number, number, number][] = [];
      for (const dd of [front + 0.12, front + 0.3]) for (const t of [-tm, tm]) for (const zz of [z - th, z]) c.push(at(dd, t, zz));
      rails.push(hexa(c));
    }
    for (const r of rails) bk.add('rail', r);
    // The stepped deck.
    let prevZ: number = b.deckFrontFt;
    bk.add('tread', tread(front + 0.5, P.balconyRow(b, 0).from, b.deckFrontFt));
    for (let k = 0; k < b.rows; k++) {
      const row = P.balconyRow(b, k);
      const to = k === b.rows - 1 ? backD : row.to;
      bk.add('tread', tread(row.from, to, row.zFt));
      if (row.zFt > prevZ) bk.add('tread', face(row.from, prevZ, row.zFt));
      prevZ = row.zFt;
    }
    // Its underside, sloping up to the back, and the wall behind its last row.
    bk.add('soffit', grid(2, 1, (u, v) => {
      const d = front + (backD - front) * v;
      const t = -tMax(d) + 2 * tMax(d) * u;
      return { p: at(d, t, under + (backUnder - under) * v), s: t, t: d };
    }));
    bk.add('bay', face(backD, backUnder, archCrown));
  }
}

/**
 * One theatre seat, facing local +x with its centre on the floor: cast standards, a dark leather seat
 * and back in a wooden shell, wooden arm rests. Vertex colours, so every seat in a bay is one draw call.
 */
function seatGeometry(): THREE.BufferGeometry {
  const parts: [THREE.BufferGeometry, number][] = [];
  const add = (sx: number, sy: number, sz: number, x: number, y: number, z: number, color: number, tilt = 0) => {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    if (tilt) g.rotateZ(tilt);
    g.translate(x, y, z);
    parts.push([g, color]);
  };
  const iron = 0x161414;
  const wood = 0x35211a;
  const leather = 0x1d1e21;
  for (const z of [-0.74, 0.74]) {
    add(1.3, 2.05, 0.1, -0.05, 1.02, z, iron);
    add(1.25, 0.12, 0.2, 0.0, 2.1, z, wood);
  }
  add(1.05, 0.2, 1.36, 0.12, 1.45, 0, leather);
  add(0.16, 1.5, 1.36, -0.62, 2.3, 0, leather, -0.17);
  add(0.08, 1.6, 1.42, -0.73, 2.3, 0, wood, -0.17);
  const geos = parts.map(([g, color]) => {
    const c = new THREE.Color(color); // hex is sRGB; three stores it linear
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
