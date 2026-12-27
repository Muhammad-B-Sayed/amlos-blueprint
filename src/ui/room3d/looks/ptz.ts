// A drawn model of the Canon CR-N300 remote camera, measured off product photos (154 x 178 x 164 mm):
// a round drum base with a lamp strip and a plain front plate, a turning yoke whose two slant-topped arms follow
// the round turntable (that shape came from a second draft by another builder), and a
// rounded-square head with a hooded lens. Geometry is built once in millimetres with the tilt axis at
// the origin and the lens facing -z; the two groups are scaled to feet. Unlit materials only, so it
// reads the same in the Scan look (no lights) and the Model look.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

export interface PtzParts {
  /** Fixed part and yoke. Local frame: +y up, the lens faces -z, the tilt axis passes through the origin, the base is below it. */
  mount: THREE.Group;
  /** The tilting head. Origin on the tilt axis, the lens looks down -z, +y up. */
  head: THREE.Group;
  /** Every mesh, so the caller can tag them for picking. */
  meshes: THREE.Mesh[];
}

const FT_PER_MM = 0.00328084;
// The head sits a little behind its tilt axis, so the hood clears the saddle when it tilts down 30 degrees.
const HEAD_Z = 5;
const BODY = 0xffffff;
const PLATE = 0xc3c8cf;
const REAR = 0xc9cdd3;
/** Gives a part crisp edges and smooth curves, drops what merging does not need, and tints it. */
function part(geo: THREE.BufferGeometry, tint: number, crease: number | null = 0.7): THREE.BufferGeometry {
  // Turned shapes already carry smooth normals, so only extruded and boxed parts need the crease pass.
  const g = crease === null ? geo.toNonIndexed() : toCreasedNormals(geo, crease);
  g.deleteAttribute('uv');
  const c = new THREE.Color(tint);
  const n = g.attributes.position.count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

function paint(g: THREE.BufferGeometry, fn: (x: number, y: number, z: number, out: THREE.Color) => void): void {
  const p = g.attributes.position;
  const colors = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    fn(p.getX(i), p.getY(i), p.getZ(i), c);
    c.toArray(colors, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

function roundRect(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r);
  s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h);
  s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r);
  s.absarc(x + r, y + r, r, Math.PI, 1.5 * Math.PI, false);
  return s;
}

const lathe = (points: number[][], segments = 40) =>
  new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments);

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * One yoke arm, as a stack of outlines seen from above. Its outside follows the round turntable, its
 * inside is a flat wall beside the head, and its top is cut at a slant that peaks at that wall.
 */
function arm(): THREE.BufferGeometry {
  const inner = 37.5;
  const chamfer = 2.5;
  const steps = 18;
  // Inner height, outer height, outer radius, fore-and-aft radius.
  const levels = [
    [-91, -91, 71.9, 71.9], [-60, -60, 71.6, 71.2], [-20, -22, 70.5, 66], [10, 0, 69.2, 60],
    [28, 6, 68, 53], [37, 8.5, 67.2, 47], [40.6, 10, 66, 42], [42, 11.6, 63.6, 37],
  ];
  const rings = levels.map(([hi, ho, radius, depth]) => {
    const ring: number[][] = [];
    const a0 = Math.acos((inner + chamfer) / radius);
    const y = (x: number) => hi + (ho - hi) * Math.min(1, Math.max(0, (x - inner) / (radius - inner)));
    const edge = depth * Math.sin(a0) - 1.5;
    ring.push([inner, hi, edge]);
    for (let i = 0; i <= steps; i++) {
      const a = a0 * (1 - 2 * i / steps);
      const x = radius * Math.cos(a);
      ring.push([x, y(x), depth * Math.sin(a)]);
    }
    ring.push([inner, hi, -edge]);
    return ring;
  });
  const pos: number[] = [];
  const tri = (a: number[], b: number[], c: number[]) => pos.push(...a, ...b, ...c);
  const n = rings[0].length;
  for (let k = 0; k + 1 < rings.length; k++) {
    for (let i = 0; i < n; i++) {
      const a = rings[k][i], b = rings[k][(i + 1) % n], c = rings[k + 1][(i + 1) % n], d = rings[k + 1][i];
      tri(a, b, c);
      tri(a, c, d);
    }
  }
  const top = rings[rings.length - 1];
  const mid = [0, 1, 2].map((axis) => top.reduce((sum, q) => sum + q[axis], 0) / n);
  for (let i = 0; i < n; i++) tri(mid, top[i], top[(i + 1) % n]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return part(g, BODY, 0.62);
}

/** The same part on the other side of the camera. Mirroring turns triangles inside out, so two corners of each swap. */
function mirrored(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const m = g.clone();
  for (const name of ['position', 'normal']) {
    const a = m.attributes[name] as THREE.BufferAttribute;
    for (let i = 0; i < a.count; i += 3) {
      const b = [a.getX(i + 1), a.getY(i + 1), a.getZ(i + 1)];
      a.setXYZ(i, -a.getX(i), a.getY(i), a.getZ(i));
      a.setXYZ(i + 1, -a.getX(i + 2), a.getY(i + 2), a.getZ(i + 2));
      a.setXYZ(i + 2, -b[0], b[1], b[2]);
    }
  }
  return m;
}

interface Kit {
  mountBody: THREE.BufferGeometry;
  mountTrim: THREE.BufferGeometry;
  headBody: THREE.BufferGeometry;
  lens: THREE.BufferGeometry;
  status: THREE.BufferGeometry;
  matcap: THREE.Texture;
}

let kit: Kit | null = null;

/** Satin black plastic as a matcap: dark in the middle, a soft sheen up and to the left, a faint light rim. */
function satinMatcap(): THREE.Texture {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = (i + 0.5) / size * 2 - 1;
      const y = (j + 0.5) / size * 2 - 1;
      const r = Math.min(1, Math.hypot(x, y));
      const nz = Math.sqrt(1 - r * r);
      // Wrapped light from the upper left, a broad sheen, and a rim so edges stay readable on a dark wall.
      const diffuse = Math.max(0, (-0.42 * x + 0.62 * y + 0.66 * nz) * 0.5 + 0.5);
      const sheen = Math.pow(Math.max(0, -0.34 * x + 0.5 * y + 0.8 * nz), 9);
      const rim = Math.pow(r, 5);
      const v = 0.058 + 0.17 * diffuse * diffuse + 0.31 * sheen + 0.12 * rim;
      const o = (j * size + i) * 4;
      data[o] = Math.round(255 * Math.min(1, v * 0.97));
      data[o + 1] = Math.round(255 * Math.min(1, v));
      data[o + 2] = Math.round(255 * Math.min(1, v * 1.05));
      data[o + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

function buildKit(): Kit {
  // Mount: drum base, turntable saddle, two arms, front plate, rear connector block.
  const drum = part(lathe([[0, -137], [73.5, -137], [76.3, -134.6], [77, -131], [76.1, -96], [74.6, -93.4], [72.5, -92], [0, -92]]), BODY, null);
  const saddle = part(lathe([[71, -93], [71.5, -91], [71.5, -84], [69.5, -79], [63, -73], [53, -68], [43, -64.5], [0, -63]]), BODY, null);
  // The plate under the lamps follows the drum's curve, a hair proud of it.
  const plate = part(new THREE.CylinderGeometry(77.6, 77.8, 24, 10, 1, false, Math.PI - 0.39, 0.78).translate(0, -124.4, 0), PLATE, null);
  const block = part(new THREE.ExtrudeGeometry(roundRect(124, 37, 7), { depth: 41, bevelEnabled: true, bevelThickness: 2.5, bevelSize: 2.5, bevelOffset: -2.5, bevelSegments: 2, curveSegments: 6 }).translate(0, -118, 42.5), REAR);
  // The axle between the arms closes the small gap beside the head.
  const axle = part(new THREE.CylinderGeometry(13, 13, 76, 20).rotateZ(Math.PI / 2), REAR, null);
  const right = arm();
  const mountBody = mergeGeometries([drum, saddle, right, mirrored(right), plate, block, axle]);

  // Glossy lamp strip across the front of the drum, with the two small lamps (power lit, status dark).
  const strip = new THREE.CylinderGeometry(77.1, 77.3, 12.5, 20, 1, true, Math.PI - 0.72, 1.44).translate(0, -102.5, 0);
  paint(strip, (_x, y, _z, c) => c.setHex(0x06070a).lerp(new THREE.Color(0x232830), smooth(-106, -96.5, y) * 0.8));
  strip.deleteAttribute('uv');
  const lamp = (x: number, color: number) => {
    const g = new THREE.BoxGeometry(5.5, 2.4, 1.6).translate(x, -103, -Math.sqrt(77.2 * 77.2 - x * x) - 0.5);
    paint(g, (_x, _y, _z, c) => c.setHex(color));
    g.deleteAttribute('uv');
    return g.toNonIndexed();
  };
  const mountTrim = mergeGeometries([strip.toNonIndexed(), lamp(14, 0x56e07a), lamp(-14, 0x3a4048)]);

  // Head: a rounded-square box, with a hood around the lens opening at the front.
  const box = new THREE.ExtrudeGeometry(roundRect(68, 80, 19), { depth: 76, bevelEnabled: true, bevelThickness: 6, bevelSize: 6, bevelOffset: -6, bevelSegments: 3, curveSegments: 7 }).translate(0, 0, -40);
  const hoodShape = roundRect(68, 80, 19);
  hoodShape.holes.push(roundRect(57, 66, 14.5));
  const hood = new THREE.ExtrudeGeometry(hoodShape, { depth: 9, bevelEnabled: true, bevelThickness: 1.6, bevelSize: 1.6, bevelOffset: -1.6, bevelSegments: 1, curveSegments: 7 }).translate(0, 0, -57.4);
  const headBody = mergeGeometries([part(box, BODY, 0.6), part(hood, BODY, 0.6)]).translate(0, 0, HEAD_Z);

  // Lens: barrel, front ring, the dark cone behind it, and coated glass with one soft highlight.
  const barrel = lathe([[27.6, 44], [27.6, 55], [26.6, 56.2], [21.5, 56.2], [20.2, 55], [16.5, 49.5]], 40).rotateX(-Math.PI / 2);
  const dark = new THREE.Color(0x0a0b0d);
  const ringTone = new THREE.Color(0x30343a);
  const sideTone = new THREE.Color(0x1b1d21);
  paint(barrel, (x, y, z, c) => {
    const r = Math.hypot(x, y);
    if (r > 27) c.copy(sideTone);
    else if (z < -55.5) {
      // A lighter band on the front ring, where the real lens carries its lettering.
      const band = 1 - Math.abs((r - 24) / 2.6);
      c.copy(sideTone).lerp(ringTone, Math.max(0, Math.min(1, band * 1.4)));
    } else c.copy(dark).lerp(sideTone, smooth(17, 21, r) * 0.6);
  });
  const glass = new THREE.SphereGeometry(1, 32, 14).scale(17.2, 17.2, 4.6).translate(0, 0, -50.5);
  const light = new THREE.Vector3(0.36, 0.42, -0.83).normalize();
  const n = new THREE.Vector3();
  const deep = new THREE.Color(0x05080b);
  const violet = new THREE.Color(0x3a2a6a);
  const teal = new THREE.Color(0x1f6f78);
  const white = new THREE.Color(0xdfeef2);
  paint(glass, (x, y, z, c) => {
    const r = Math.hypot(x, y) / 17.2;
    n.set(x / 17.2, y / 17.2, (z + 50.5) / 4.6).normalize();
    c.copy(deep);
    // Two faint coating rings, as on a real zoom lens, then the highlight.
    c.lerp(violet, 0.55 * Math.max(0, 1 - Math.abs(r - 0.46) / 0.16));
    c.lerp(teal, 0.4 * Math.max(0, 1 - Math.abs(r - 0.8) / 0.12));
    c.lerp(white, Math.pow(Math.max(0, n.dot(light)), 26) * 0.95);
  });
  for (const g of [barrel, glass]) {
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
  }
  const lens = mergeGeometries([barrel.toNonIndexed(), glass.toNonIndexed()]).translate(0, 0, HEAD_Z);

  // Status: the tally lamp on top of the hood and a thin ring at the lens.
  const tally = new THREE.BoxGeometry(21, 3.4, 7.5).translate(0, 40.2, -53.5);
  const ring = new THREE.TorusGeometry(28.1, 1.05, 6, 40).translate(0, 0, -56.6);
  for (const g of [tally, ring]) {
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
  }
  const status = mergeGeometries([tally.toNonIndexed(), ring.toNonIndexed()]).translate(0, 0, HEAD_Z);

  return { mountBody, mountTrim, headBody, lens, status, matcap: satinMatcap() };
}

export function buildPtz(opts: { statusColor: number; scale?: number }): PtzParts {
  kit ??= buildKit();
  const k = FT_PER_MM * (opts.scale ?? 1.2);
  const satin = () => new THREE.MeshMatcapMaterial({ matcap: kit!.matcap, vertexColors: true });
  const flat = () => new THREE.MeshBasicMaterial({ vertexColors: true });

  const mount = new THREE.Group();
  const head = new THREE.Group();
  const mountBody = new THREE.Mesh(kit.mountBody, satin());
  const mountTrim = new THREE.Mesh(kit.mountTrim, flat());
  const headBody = new THREE.Mesh(kit.headBody, satin());
  const lens = new THREE.Mesh(kit.lens, flat());
  const status = new THREE.Mesh(kit.status, new THREE.MeshBasicMaterial({ color: opts.statusColor }));
  status.name = 'status';
  mount.add(mountBody, mountTrim);
  head.add(headBody, lens, status);
  mount.scale.setScalar(k);
  head.scale.setScalar(k);
  return { mount, head, meshes: [mountBody, mountTrim, headBody, lens, status] };
}
