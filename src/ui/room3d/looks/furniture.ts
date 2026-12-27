// Furniture, people and hands for the Model look, built from each solid's own parts so footprints and
// heights stay true to the model (the Checks' camera maths and the blocked-view estimate use those).
// Details (mattress, pillow, frame, screen, keyboard) sit inside the part boxes wherever they can.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Part, RoomShell, Solid } from '../types';
import { MODEL_SIZE_FT, TILE_FT, type Kit } from './assets';
import { drawChalkboard, drawChart, drawSlide, drawUltrasound, drawWhiteboard } from './drawn';
import { limb, Mats, mesh, rbox, rod, shade, uvBox, V } from './geo';
import { bedHeadEnd, boardStyle, boxStyle, cartStyle, faceToward, handCount, isSeated, planCenter, screenFacing, tableStyle } from './plan';
import { WALL_ROT_Y } from './room';

type BoxPart = Extract<Part, { shape: 'box' }>;
type CylPart = Extract<Part, { shape: 'cylinder' }>;
const boxes = (s: Solid, role: string) => s.parts.filter((p): p is BoxPart => p.shape === 'box' && p.role === role);
const cyls = (s: Solid, role: string) => s.parts.filter((p): p is CylPart => p.shape === 'cylinder' && p.role === role);
const bottomOf = (p: BoxPart) => p.center.zFt - p.size.zFt / 2;
const topOf = (p: BoxPart) => p.center.zFt + p.size.zFt / 2;

export type BuildEnv = { solids: Solid[]; shell: RoomShell; kit: Kit };

// Lean from the hips instead of stretching an arm from an upright stance.
const LEAN = 0.36;
const HIP = 0.50;
const SHOULDER = 0.786;

/** Pair one single-hand demonstration with the nearest standing operator in reach. */
function demonstration(solids: Solid[]) {
  const hands = solids.filter(p => p.kind === 'hand');
  if (hands.length !== 1 || handCount(hands[0].label) !== 1) return;
  const centre = planCenter(hands[0]);
  const distance = (p: Solid) => Math.hypot(planCenter(p).xFt - centre.xFt, planCenter(p).yFt - centre.yFt);
  return solids.filter(p => p.kind === 'person' && distance(p) < 3.7 && !isSeated(p))
    .sort((a, b) => distance(a) - distance(b))[0];
}

/** The decided look of one solid, as plain data. It is part of the rebuild key, so a solid redraws when its neighbours change how it looks. */
export function solidStyle(s: Solid, env: Pick<BuildEnv, 'solids' | 'shell'>): Record<string, unknown> {
  switch (s.kind) {
    case 'board':
      return { board: boardStyle(s.label) };
    case 'table':
      return { table: tableStyle(s), head: tableStyle(s) === 'bed' ? bedHeadEnd(s, env.shell) : null };
    case 'cart':
      return { cart: cartStyle(s.label), face: screenFacing(s, env.solids, env.shell) };
    case 'box':
      return { box: boxStyle(s.label) };
    case 'person': {
      const reaching = demonstration(env.solids)?.id === s.id;
      return { reaching, seated: isSeated(s), face: round(faceToward(s, env.solids, env.shell,
        reaching ? ['hand'] : ['table', 'cart', 'hand', 'box'])) };
    }
    case 'hand': {
      const operator = demonstration(env.solids);
      return { hands: handCount(s.label), toward: round(faceToward(s, env.solids, env.shell, ['person'], 8)),
        operator: operator ? { ...planCenter(operator), height: operator.bounds.heightFt } : null };
    }
    default:
      return {};
  }
}
const round = (a: number) => Math.round(a * 100) / 100;

export function buildSolid(s: Solid, env: BuildEnv): THREE.Group {
  const g = new THREE.Group();
  g.name = `look:${s.id}`;
  const mats = new Mats(env.kit);
  const style = solidStyle(s, env);
  switch (s.kind) {
    case 'board':
      buildBoard(g, s, mats, env.kit);
      break;
    case 'table':
      buildTable(g, s, mats, env, style.head as ReturnType<typeof bedHeadEnd> | null);
      break;
    case 'cart':
      buildCart(g, s, mats, env, style.face as ReturnType<typeof screenFacing>);
      break;
    case 'box':
      buildBox(g, s, mats);
      break;
    case 'person':
      g.add(buildPerson(s, mats, style.seated as boolean, style.face as number, !!style.reaching));
      break;
    case 'hand':
      buildHands(g, s, mats, style.toward as number, !!style.operator);
      break;
    default:
      break;
  }
  batchParts(g);
  // The checks use the world-aligned envelope, including after a figure turns or sits.
  // Scale in world axes so a rotated chair, hand or fitting still occupies that envelope.
  if (g.children.length && !style.reaching) {
    const extent = new THREE.Box3().setFromObject(g, true);
    const size = extent.getSize(new THREE.Vector3());
    const bounds = s.bounds;
    if (size.x && size.y && size.z) {
      g.scale.set(bounds.widthFt / size.x, bounds.heightFt / size.y, bounds.depthFt / size.z);
      g.position.copy(V(bounds)).sub(extent.min.multiply(g.scale));
    }
  }
  // Add the sleeve after fitting the hand so it cannot stretch the measured target.
  if (s.kind === 'hand' && style.operator && g.children.length) {
    const holder = g.children[0];
    const operator = style.operator as ReturnType<typeof planCenter> & { height: number };
    const wrist = holder.localToWorld(new THREE.Vector3(0.34, 0.207, 0.07));
    const facing = style.toward as number;
    const reach = operator.height * (SHOULDER - HIP);
    const forward = Math.sin(LEAN) * reach;
    const lateral = operator.height * 0.112;
    const shoulder = new THREE.Vector3(
      operator.xFt - Math.cos(facing) * forward + Math.sin(facing) * lateral,
      operator.height * HIP + Math.cos(LEAN) * reach,
      operator.yFt - Math.sin(facing) * forward - Math.cos(facing) * lateral,
    );
    const elbow = wrist.clone().lerp(shoulder, 0.55);
    elbow.y -= 0.28;
    const sleeve = new THREE.Group();
    sleeve.name = g.name;
    const fabric = mats.mannequin();
    sleeve.add(g, rod(wrist, elbow, 0.08, fabric, 0.15, 24), limb(elbow, shoulder, 0.17, fabric));
    const lead = new THREE.CatmullRomCurve3([
      holder.localToWorld(new THREE.Vector3(0.012, 0.336, 0)),
      holder.localToWorld(new THREE.Vector3(0.10, 0.42, -0.105)),
      wrist.clone().add(new THREE.Vector3(0.25, 0.15, -0.32)),
      elbow.clone().add(new THREE.Vector3(0.14, -0.45, -0.58)),
      shoulder.clone().add(new THREE.Vector3(0, -1.3, 0.42)),
    ]);
    sleeve.add(mesh(new THREE.TubeGeometry(lead, 48, 0.011, 10, false), mats.paint(0x394449, 0.72)));
    return sleeve;
  }
  return g;
}

/** Bake static pieces with the same finish and shadow flags into a single draw. */
function batchParts(group: THREE.Group) {
  group.updateWorldMatrix(true, true);
  const local = group.matrixWorld.clone().invert();
  const buckets = new Map<string, THREE.Mesh[]>();
  group.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || obj instanceof THREE.InstancedMesh || Array.isArray(obj.material)) return;
    const key = [obj.material.uuid, obj.castShadow, obj.receiveShadow, Object.keys(obj.geometry.attributes).sort()].join(':');
    const bucket = buckets.get(key) ?? [];
    bucket.push(obj);
    buckets.set(key, bucket);
  });
  for (const parts of buckets.values()) {
    if (parts.length < 2) continue;
    const geometries = parts.map((part) => {
      const geo = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
      return geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(local, part.matrixWorld));
    });
    const merged = mergeGeometries(geometries);
    for (const geo of geometries) geo.dispose();
    if (!merged) continue;
    const first = parts[0];
    const result = new THREE.Mesh(merged, first.material);
    result.castShadow = first.castShadow;
    result.receiveShadow = first.receiveShadow;
    group.add(result);
    for (const part of parts) {
      part.removeFromParent();
      part.geometry.dispose();
    }
  }
}

// ---------- boards ----------

function buildBoard(g: THREE.Group, s: Solid, mats: Mats, kit: Kit) {
  const slab = boxes(s, 'slab')[0] ?? (s.parts[0] as BoxPart);
  if (!slab || slab.shape !== 'box' || !s.wall) return;
  const wall = s.wall;
  const alongX = wall === 'front' || wall === 'rear';
  const w = alongX ? slab.size.xFt : slab.size.yFt;
  const h = slab.size.zFt;
  // Local frame on the wall: x along the board, y up, +z into the room; origin at the wall face, board centre height.
  const holder = new THREE.Group();
  const wallFace = {
    front: { xFt: slab.center.xFt, yFt: 0 },
    rear: { xFt: slab.center.xFt, yFt: slab.center.yFt + slab.size.yFt / 2 },
    left: { xFt: 0, yFt: slab.center.yFt },
    right: { xFt: slab.center.xFt + slab.size.xFt / 2, yFt: slab.center.yFt },
  }[wall];
  holder.position.copy(V({ ...wallFace, zFt: slab.center.zFt }));
  holder.rotation.y = WALL_ROT_Y[wall];
  g.add(holder);
  const style = boardStyle(s.label);
  const T = 1 / 12; // the slab is one inch deep
  const pixelsPerFoot = 1536 / Math.max(w, h, 0.1);
  const texW = Math.max(32, Math.round(w * pixelsPerFoot));
  const texH = Math.max(32, Math.round(h * pixelsPerFoot));
  if (style === 'screen') {
    const bezel = mats.paint(0x16171a, 0.35);
    holder.add(mesh(rbox(w, h, T, 0.02), bezel, 0, 0, T / 2 - 0.003));
    const pic = kit.drawnTexture(`slide-${texW}-${texH}`, texW, texH, drawSlide);
    const face = mats.std({ color: 0x000000, emissive: 0xffffff, emissiveMap: pic, emissiveIntensity: 0.55, roughness: 0.18, metalness: 0.2 });
    face.userData.tint = false;
    holder.add(mesh(new THREE.PlaneGeometry(w - 0.12, h - 0.12), face, 0, 0, T));
    return;
  }
  const frameW = style === 'chart' ? 0.04 : 0.09;
  const frameMat = style === 'chalk' ? mats.wood(0xb08a62) : style === 'chart' ? mats.paint(0x222326, 0.5) : mats.steel(0xc5c9ce);
  const draw = style === 'chalk' ? drawChalkboard : style === 'chart' ? drawChart : drawWhiteboard;
  const pic = kit.drawnTexture(`${style}-${texW}-${texH}`, texW, texH, draw);
  const surface = mats.std({ map: pic, roughness: style === 'whiteboard' ? 0.52 : style === 'chalk' ? 0.95 : 0.8, metalness: 0 });
  holder.add(mesh(new THREE.BoxGeometry(w - frameW, h - frameW, T * 0.6), mats.paint(0xdedfe0, 0.6), 0, 0, T * 0.3));
  const face = mesh(new THREE.PlaneGeometry(w - frameW * 1.6, h - frameW * 1.6), surface, 0, 0, T * 0.62);
  face.castShadow = false;
  holder.add(face);
  // Frame: four bars.
  holder.add(mesh(new THREE.BoxGeometry(w, frameW, T), frameMat, 0, h / 2 - frameW / 2, T / 2));
  holder.add(mesh(new THREE.BoxGeometry(w, frameW, T), frameMat, 0, -h / 2 + frameW / 2, T / 2));
  holder.add(mesh(new THREE.BoxGeometry(frameW, h - 2 * frameW, T), frameMat, -w / 2 + frameW / 2, 0, T / 2));
  holder.add(mesh(new THREE.BoxGeometry(frameW, h - 2 * frameW, T), frameMat, w / 2 - frameW / 2, 0, T / 2));

}

// ---------- tables, beds, benches ----------

function buildTable(g: THREE.Group, s: Solid, mats: Mats, env: BuildEnv, head: ReturnType<typeof bedHeadEnd> | null) {
  const style = tableStyle(s);
  const slab = boxes(s, style === 'bed' ? 'mattress' : 'top')[0];
  if (!slab) return;
  const legs = cyls(s, 'leg');
  const { xFt: w, yFt: d, zFt: th } = slab.size;
  const c = slab.center;
  const legTop = bottomOf(slab);
  const long = w >= d ? 'x' : 'y';

  if (style === 'bed') {
    // Two upholstered sections with a hinge gap at the head and paper across the main pad.
    const vinyl = mats.paint(0x435f6c, 0.68);
    const frame = mats.steel(0xb7bcc3);
    const length = Math.max(w, d);
    const width = Math.min(w, d);
    const end = head?.sign ?? 1;
    const padH = th * 0.67;
    const paperH = 0.009;
    const padTop = topOf(slab) - paperH;
    const section = (len: number, offset: number, widest: number, height: number, y: number, radius: number, mat: THREE.Material) => {
      g.add(mesh(rbox(long === 'x' ? len : widest, height, long === 'x' ? widest : len, radius),
        mat, ...xyz(c.xFt + (long === 'x' ? offset : 0), c.yFt + (long === 'y' ? offset : 0), y)));
    };
    section(length * 0.72 - 0.012, -end * length * 0.14, width, padH, padTop - padH / 2, 0.085, vinyl);
    section(length * 0.28 - 0.012, end * length * 0.36, width, padH + paperH, padTop - padH / 2 + paperH / 2, 0.085, vinyl);
    section(length * 0.72 - 0.18, -end * length * 0.14, width * 0.5, paperH,
      topOf(slab) - paperH / 2, 0.003, mats.paint(0xf2f1e9, 0.93));
    g.add(mesh(rbox(w - 0.08, th - padH - paperH, d - 0.08, 0.035), frame,
      ...xyz(c.xFt, c.yFt, legTop + (th - padH - paperH) / 2)));
    for (const l of legs) g.add(rod(V({ ...l.center, zFt: 0.25 }), V({ ...l.center, zFt: legTop }), l.radiusFt, frame));
    // Casters and a low rail between the legs.
    const rubber = mats.rubber();
    addCasters(g, legs.map((l) => V({ ...l.center, zFt: 0.12 })), 0.12, rubber);
    for (const l of legs) {
      g.add(mesh(new THREE.BoxGeometry(0.12, 0.05, 0.16), frame, ...xyz(l.center.xFt, l.center.yFt, 0.25)));
    }
    railsBetween(g, legs, 0.55, 0.035, frame);
    return;
  }

  if (style === 'desk' && env.kit.models.desk) {
    const m = env.kit.model('desk')!;
    const size = MODEL_SIZE_FT.desk;
    const wrap = new THREE.Group();
    const along = long === 'x' ? w : d;
    const across = long === 'x' ? d : w;
    wrap.scale.set(along / size.x, topOf(slab) / size.y, across / size.z);
    wrap.position.copy(V({ xFt: c.xFt, yFt: c.yFt, zFt: 0 }));
    if (long === 'y') wrap.rotation.y = Math.PI / 2;
    wrap.add(m);
    g.add(wrap);
    return;
  }

  // Wood top with the grain along the long side.
  const edge = th * 0.18;
  const topGeo = uvBox(w, th - edge, d, TILE_FT.wood, long === 'x');
  g.add(mesh(topGeo, mats.wood(), ...xyz(c.xFt, c.yFt, c.zFt + edge / 2)));
  g.add(mesh(rbox(w - edge, edge, d - edge, edge / 3), mats.paint(0x786754, 0.76),
    ...xyz(c.xFt, c.yFt, legTop + edge / 2)));
  if (style === 'counter') {
    const body = mats.paint(0xe9e8e4, 0.5);
    g.add(mesh(new THREE.BoxGeometry(w - 0.1, legTop - 0.3, d - 0.15), body, ...xyz(c.xFt, c.yFt, 0.3 + (legTop - 0.3) / 2)));
    g.add(mesh(new THREE.BoxGeometry(w - 0.2, 0.3, d - 0.35), mats.paint(0x2b2c2f, 0.8), ...xyz(c.xFt, c.yFt, 0.15)));
    return;
  }
  const legMat = style === 'table' ? mats.wood(0xb8916a) : mats.steel(0x6f747c);
  for (const l of legs) {
    if (style === 'table') g.add(mesh(uvBox(l.radiusFt * 2.2, legTop, l.radiusFt * 2.2, TILE_FT.wood, true), legMat, ...xyz(l.center.xFt, l.center.yFt, legTop / 2)));
    else g.add(rod(V({ ...l.center, zFt: 0 }), V({ ...l.center, zFt: legTop }), l.radiusFt * 0.8, legMat));
  }
  // An apron under the top, and on a bench a lower shelf.
  if (legs.length === 4 && legTop > 1) {
    const xs = legs.map((l) => l.center.xFt);
    const ys = legs.map((l) => l.center.yFt);
    const ax = Math.max(...xs) - Math.min(...xs);
    const ay = Math.max(...ys) - Math.min(...ys);
    const apron = legMat;
    g.add(mesh(uvBox(ax, 0.25, ay, TILE_FT.wood, long === 'x'), apron, ...xyz(c.xFt, c.yFt, legTop - 0.125)));
    if (style === 'bench') g.add(mesh(uvBox(ax + 0.1, 0.06, ay + 0.1, TILE_FT.wood, long === 'x'), mats.wood(0xd9c6ae), ...xyz(c.xFt, c.yFt, 0.6)));
  }
}

function addCasters(group: THREE.Group, centers: THREE.Vector3[], radius: number, material: THREE.Material) {
  if (!centers.length) return;
  const tire = new THREE.CylinderGeometry(radius, radius, radius * 0.72, 24).rotateZ(Math.PI / 2);
  const wheels = shade(new THREE.InstancedMesh(tire, material, centers.length));
  centers.forEach((center, i) => wheels.setMatrixAt(i, new THREE.Matrix4().makeTranslation(center)));
  tire.addEventListener('dispose', () => wheels.dispose());
  group.add(wheels);
}

function railsBetween(g: THREE.Group, legs: CylPart[], zFt: number, r: number, mat: THREE.Material) {
  if (legs.length !== 4) return;
  const pts = [...legs].sort((a, b) => a.center.xFt - b.center.xFt || a.center.yFt - b.center.yFt);
  // pts: (x0,y0) (x0,y1) (x1,y0) (x1,y1)
  const P = (l: CylPart) => V({ xFt: l.center.xFt, yFt: l.center.yFt, zFt });
  g.add(rod(P(pts[0]), P(pts[1]), r, mat), rod(P(pts[2]), P(pts[3]), r, mat), rod(P(pts[0]), P(pts[2]), r, mat), rod(P(pts[1]), P(pts[3]), r, mat));
}

const xyz = (x: number, y: number, z: number): [number, number, number] => [x, z, y];

// ---------- consoles and monitors on carts ----------

function buildCart(g: THREE.Group, s: Solid, mats: Mats, env: BuildEnv, face: ReturnType<typeof screenFacing>) {
  const screen = boxes(s, 'screen')[0];
  const cart = boxes(s, 'cart')[0];
  const post = cyls(s, 'post')[0];
  const style = cartStyle(s.label);
  // Local frame: origin at the cart's floor centre, +z toward the side the screen faces.
  const holder = new THREE.Group();
  const base = cart ?? screen;
  holder.position.copy(V({ xFt: base.center.xFt, yFt: base.center.yFt, zFt: 0 }));
  holder.rotation.y = face.axis === 'y' ? (face.sign > 0 ? 0 : Math.PI) : face.sign > 0 ? Math.PI / 2 : -Math.PI / 2;
  g.add(holder);
  // Sizes in the local frame: width across the screen, depth toward the viewer.
  const across = (p: BoxPart) => (face.axis === 'y' ? p.size.xFt : p.size.yFt);
  const deep = (p: BoxPart) => (face.axis === 'y' ? p.size.yFt : p.size.xFt);
  const toLocal = (p: { xFt: number; yFt: number }) => {
    const dx = p.xFt - base.center.xFt;
    const dy = p.yFt - base.center.yFt;
    const v = new THREE.Vector3(dx, 0, dy).applyAxisAngle(new THREE.Vector3(0, 1, 0), -holder.rotation.y);
    return v;
  };
  const shell = mats.paint(style === 'console' ? 0xd9dfdf : 0x2c2f34, 0.64);
  const dark = mats.paint(0x2a2d32, 0.5);

  if (screen) {
    const sw = across(screen);
    const sh = screen.size.zFt;
    const sd = deep(screen);
    const at = toLocal(screen.center);
    const mon = new THREE.Group();
    mon.position.set(at.x, screen.center.zFt, at.z);
    mon.add(mesh(rbox(sw, sh, sd - 0.004, 0.045), dark, 0, 0, -0.002));
    const pw = Math.max(64, Math.round(1280 * sw / Math.max(sw, sh)));
    const ph = Math.max(64, Math.round(1280 * sh / Math.max(sw, sh)));
    const pic = env.kit.drawnTexture(`monitor-${style}-${pw}-${ph}`, pw, ph, style === 'console' ? drawUltrasound : drawSlide);
    const glass = mats.std({ color: 0x000000, emissive: 0xffffff, emissiveMap: pic, emissiveIntensity: style === 'console' ? 0.9 : 0.5, roughness: 0.15, metalness: 0.1 });
    glass.userData.tint = false;
    const pane = mesh(new THREE.PlaneGeometry(sw - 0.12, sh - 0.12), glass, 0, 0.01, sd / 2);
    pane.castShadow = false;
    mon.add(pane);
    holder.add(mon);
  }
  if (cart) {
    const cw = across(cart);
    const cd = deep(cart);
    const top = topOf(cart);
    const at = toLocal(cart.center);
    const rubber = mats.rubber();
    const steel = mats.steel(0x8b9097);
    // Four-wheel base, a body and, on a console, a sloped control panel with a keyboard.
    const baseH = 0.35;
    holder.add(mesh(rbox(cw, 0.18, cd, 0.06), dark, at.x, baseH - 0.05, at.z));
    const wheels = [-1, 1].flatMap((ux) => [-1, 1].map((uz) =>
      new THREE.Vector3(at.x + ux * (cw / 2 - 0.15), 0.11, at.z + uz * (cd / 2 - 0.15))));
    addCasters(holder, wheels, 0.11, rubber);
    if (style === 'console') {
      const bodyTop = top - 0.45;
      holder.add(mesh(rbox(cw * 0.86, bodyTop - baseH, cd * 0.8, 0.12, 3), shell, at.x, (baseH + bodyTop) / 2, at.z - cd * 0.05));
      // Control panel: tilted toward the operator.
      const panel = new THREE.Group();
      panel.position.set(at.x, bodyTop + 0.22, at.z + cd * 0.02);
      panel.rotation.x = 0.28;
      panel.add(mesh(rbox(cw, 0.2, cd * 0.95, 0.06, 3), shell, 0, 0, 0));
      const keys = mesh(new THREE.BoxGeometry(cw * 0.6, 0.02, cd * 0.32), dark, 0, 0.105, cd * 0.18);
      keys.castShadow = false;
      panel.add(keys);
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 9; col++) {
          panel.add(mesh(new THREE.BoxGeometry(cw * 0.049, 0.014, cd * 0.068), shell,
            cw * (col - 4) * 0.063, 0.122, cd * (0.18 + (row - 1) * 0.094)));
        }
      }
      panel.add(mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 20), mats.paint(0x6c737c, 0.4), cw * 0.32, 0.12, cd * 0.12));
      for (let i = 0; i < 4; i++) panel.add(mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.04, 12), dark, -cw * 0.3 + i * cw * 0.2, 0.12, -cd * 0.22));
      holder.add(panel);
      // Probe holders on the side.
      for (const side of [-1, 1]) holder.add(mesh(rbox(0.12, 0.3, 0.2, 0.04), dark, at.x + side * (cw * 0.46), bodyTop - 0.1, at.z + cd * 0.2));
    } else {
      // A monitor stand: a column and a shelf.
      holder.add(rod(new THREE.Vector3(at.x, baseH, at.z), new THREE.Vector3(at.x, top, at.z), 0.12, steel));
      holder.add(mesh(rbox(cw * 0.9, 0.06, cd * 0.7, 0.02), steel, at.x, top * 0.55, at.z));
    }
    if (post && screen) {
      const pa = toLocal(post.center);
      holder.add(rod(new THREE.Vector3(pa.x, post.center.zFt - post.heightFt / 2, pa.z), new THREE.Vector3(pa.x, post.center.zFt + post.heightFt / 2, pa.z), post.radiusFt, steel));
    } else if (screen && !post) {
      const sAt = toLocal(screen.center);
      const sb = screen.center.zFt - screen.size.zFt / 2;
      if (sb > top + 0.05) holder.add(rod(new THREE.Vector3(sAt.x, top, sAt.z - 0.05), new THREE.Vector3(sAt.x, sb + 0.1, sAt.z - 0.05), 0.07, steel));
    }
  }
}

// ---------- boxes: devices on stands, small parts ----------

function buildBox(g: THREE.Group, s: Solid, mats: Mats) {
  const body = boxes(s, 'body')[0];
  const stand = boxes(s, 'stand')[0];
  const style = boxStyle(s.label);
  if (body) {
    const { xFt: w, yFt: d, zFt: h } = body.size;
    const c = body.center;
    if (style === 'rubber') {
      // A seal: a black ring lying in its box.
      const r = Math.min(w, d) / 2;
      const ring = mesh(new THREE.TorusGeometry(r * 0.72, r * 0.22, 14, 36), mats.rubber(), ...xyz(c.xFt, c.yFt, bottomOf(body) + r * 0.22));
      ring.rotation.x = Math.PI / 2;
      g.add(ring);
      g.add(mesh(rbox(w, Math.min(h, 0.04), d, 0.01), mats.paint(0x55595f, 0.6), ...xyz(c.xFt, c.yFt, bottomOf(body) + 0.02)));
    } else if (style === 'metal') {
      // A connector: a brass fitting with a hex nut.
      const metal = mats.std({ color: 0xc9a85a, metalness: 0.9, roughness: 0.3 });
      const r = Math.min(w, d) * 0.28;
      g.add(rod(V({ xFt: c.xFt - w * 0.45, yFt: c.yFt, zFt: c.zFt }), V({ xFt: c.xFt + w * 0.45, yFt: c.yFt, zFt: c.zFt }), r, metal));
      g.add(rod(V({ xFt: c.xFt - w * 0.12, yFt: c.yFt, zFt: c.zFt }), V({ xFt: c.xFt + w * 0.12, yFt: c.yFt, zFt: c.zFt }), r * 1.55, metal, r * 1.55, 6));
    } else if (style === 'instrument') {
      g.add(mesh(rbox(w, h * 0.85, d, Math.min(w, d, h) * 0.10, 3), mats.paint(0xe9ebee, 0.4), ...xyz(c.xFt, c.yFt, c.zFt - h * 0.075)));
      const screenMat = mats.std({ color: 0x0d1b14, emissive: 0x4fd18b, emissiveIntensity: 0.35, roughness: 0.2 });
      screenMat.userData.tint = false;
      g.add(mesh(new THREE.BoxGeometry(w * 0.6, h * 0.32, 0.01), screenMat, ...xyz(c.xFt, c.yFt - d / 2 - 0.004, c.zFt + h * 0.15)));
      g.add(rod(V({ xFt: c.xFt + w * 0.35, yFt: c.yFt, zFt: c.zFt + h * 0.35 }), V({ xFt: c.xFt + w * 0.35, yFt: c.yFt, zFt: topOf(body) }), 0.025, mats.paint(0x2b2d31, 0.4)));
    } else {
      // A device or mock-up: a satin body with a seam and a motor drum, inside its box.
      g.add(mesh(rbox(w, h * 0.7, d, Math.min(w, d) * 0.08, 3), mats.paint(0x9aa6b2, 0.45), ...xyz(c.xFt, c.yFt, bottomOf(body) + h * 0.35)));
      const drum = rod(V({ xFt: c.xFt - w * 0.32, yFt: c.yFt, zFt: bottomOf(body) + h * 0.7 }), V({ xFt: c.xFt - w * 0.32, yFt: c.yFt, zFt: topOf(body) }), Math.min(w, d) * 0.22, mats.paint(0x3d5b8a, 0.4), Math.min(w, d) * 0.22, 24);
      g.add(drum);
      g.add(rod(V({ xFt: c.xFt + w * 0.2, yFt: c.yFt, zFt: bottomOf(body) + h * 0.7 }), V({ xFt: c.xFt + w * 0.2, yFt: c.yFt, zFt: bottomOf(body) + h * 0.9 }), Math.min(w, d) * 0.12, mats.steel(), Math.min(w, d) * 0.12, 16));
    }
  }
  if (stand) {
    // A small table under it: a wood top and four steel legs, inside the stand's box.
    const { xFt: w, yFt: d } = stand.size;
    const c = stand.center;
    const top = topOf(stand);
    g.add(mesh(uvBox(w, 0.1, d, TILE_FT.wood, w >= d), mats.wood(), ...xyz(c.xFt, c.yFt, top - 0.05)));
    const steel = mats.steel(0x70757d);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) g.add(rod(V({ xFt: c.xFt + sx * (w / 2 - 0.12), yFt: c.yFt + sy * (d / 2 - 0.12), zFt: 0 }), V({ xFt: c.xFt + sx * (w / 2 - 0.12), yFt: c.yFt + sy * (d / 2 - 0.12), zFt: top - 0.1 }), 0.045, steel));
  }
}

// ---------- people ----------

/**
 * A grey mannequin with adult proportions and no face. Standing: head top at the solid's top.
 * Seated: on a chair, head top at the same height. Local frame: +z is where it faces.
 */
export function buildPerson(s: Solid, mats: Mats, seated: boolean, facing: number, reaching = false): THREE.Group {
  const top = s.bounds.zFt + s.bounds.heightFt;
  const g = new THREE.Group();
  g.position.copy(V({ xFt: s.bounds.xFt + s.bounds.widthFt / 2, yFt: s.bounds.yFt + s.bounds.depthFt / 2, zFt: 0 }));
  g.rotation.y = Math.PI / 2 - facing;
  const m = mats.mannequin();
  const joint = mats.paint(0xa3a5a5, 0.78);
  const P = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const seatZ = 1.5;
  // S is the standing height this figure would have.
  const S = seated ? (top - seatZ - 0.02) / 0.5 : top;
  const lift = seated ? seatZ - 0.5 * S + 0.02 : 0; // seated: the hips sit on the seat
  const back = seated ? -0.35 : 0; // seated: the hips sit back so the knees stay near the footprint
  const y = (f: number) => f * S + lift;
  const upper = new THREE.Group();
  if (reaching) {
    upper.rotation.x = LEAN;
    const pivot = P(0, y(HIP), 0);
    upper.position.copy(pivot).sub(pivot.clone().applyQuaternion(upper.quaternion));
  }
  g.add(upper);
  // Head and neck.
  // Horizontal sections shape the jaw, rib cage and hips without overlapping blobs.
  function form(profile: [number, number][], depth: number) {
    const points = profile.map(([height, radius]) => new THREE.Vector2(radius * S, y(height)));
    const part = mesh(new THREE.LatheGeometry(points, 28), m, 0, 0, back);
    part.scale.z = depth;
    upper.add(part);
  }
  form([[0.861, 0], [0.867, 0.024], [0.887, 0.041], [0.92, 0.052],
    [0.959, 0.054], [0.981, 0.046], [0.995, 0.027], [1, 0]], 1.12);
  upper.add(limb(P(0, y(0.82), back), P(0, y(0.875), back), 0.029 * S, joint));
  form([[0.46, 0], [0.471, 0.07], [0.5, 0.092], [0.54, 0.099],
    [0.59, 0.08], [0.632, 0.084], [0.711, 0.109], [0.77, 0.123],
    [0.81, 0.113], [0.825, 0.082], [0.843, 0.035], [0.844, 0]], 0.67);
  for (const side of [-1, 1]) {
    const sx = side * 0.112 * S;
    const shoulder = P(sx, y(SHOULDER), back);
    // Arms: hanging when standing; forearms forward on the lap when seated.
    const elbow = P(side * 0.132 * S, y(0.625), back + (seated ? -0.02 : 0.01));
    const wrist = seated ? P(side * 0.14 * S, y(0.6), back + 0.2 * S) : P(side * 0.121 * S, y(0.47), back + 0.04 * S);
    if (!reaching || side > 0) {
      upper.add(limb(shoulder, elbow, 0.03 * S, m));
      upper.add(limb(elbow, wrist, 0.025 * S, m));
      const hand = mesh(new THREE.SphereGeometry(0.03 * S, 12, 10), m, wrist.x, wrist.y - (seated ? 0 : 0.035 * S), wrist.z + (seated ? 0.03 * S : 0));
      hand.scale.set(0.7, seated ? 0.7 : 1.4, seated ? 1.5 : 0.9);
      upper.add(hand);
    }
    // Legs.
    const hip = P(side * 0.06 * S, y(0.49), back);
    if (seated) {
      const knee = P(side * 0.07 * S, seatZ + 0.12, back + 0.25 * S);
      const ankle = P(side * 0.07 * S, 0.12, back + 0.27 * S);
      g.add(limb(hip, knee, 0.045 * S, m));
      g.add(limb(knee, ankle, 0.035 * S, m));
      g.add(mesh(rbox(0.055 * S, 0.045 * S, 0.15 * S, 0.02 * S), m, ankle.x, 0.04 * S * 0.5 + 0.01, ankle.z + 0.04 * S));
    } else {
      const knee = P(side * 0.058 * S, y(0.27), back + 0.01);
      const ankle = P(side * 0.055 * S, y(0.05), back);
      g.add(limb(hip, knee, 0.045 * S, m));
      g.add(limb(knee, ankle, 0.034 * S, m));
      g.add(mesh(rbox(0.06 * S, 0.045 * S, 0.15 * S, 0.02 * S), m, ankle.x, 0.0225 * S, ankle.z + 0.04 * S));
    }
  }
  if (seated) {
    // A plain chair under the seated figure.
    const shellMat = mats.paint(0x3f5266, 0.55);
    const steel = mats.steel(0x7f848c);
    g.add(mesh(rbox(1.45, 0.12, 1.4, 0.05), shellMat, 0, seatZ - 0.06, back + 0.05));
    const backrest = mesh(rbox(1.4, 1.08, 0.12, 0.055), shellMat, 0, seatZ + 0.79, back - 0.65);
    backrest.rotation.x = -0.10;
    g.add(backrest);
    for (const sx of [-0.51, 0.51]) g.add(rod(P(sx, seatZ - 0.08, back - 0.51), P(sx, seatZ + 0.62, back - 0.65), 0.04, steel));
    for (const sx of [-0.6, 0.6]) for (const sz of [-0.55, 0.55]) g.add(rod(P(sx, 0, back + 0.05 + sz), P(sx, seatZ - 0.12, back + 0.05 + sz), 0.04, steel));
  }
  return g;
}

// ---------- gloved hands holding a probe ----------

/**
 * A blue-gloved hand gripping an upright probe, built at real size (a palm about 3.5 inches across),
 * so a camera zoomed in on it shows fingers, a thumb, the probe and its cable. The forearm reaches
 * toward the nearest person. A second hand rests beside it for plural hand targets.
 */
function buildHands(g: THREE.Group, s: Solid, mats: Mats, toward: number, reaching: boolean) {
  const probePart = cyls(s, 'probe')[0];
  const handPart = boxes(s, 'hand')[0];
  if (!probePart || !handPart) return;
  const base = { xFt: probePart.center.xFt, yFt: probePart.center.yFt, zFt: bottomOf(handPart) };
  const holder = new THREE.Group();
  holder.position.copy(V(base));
  holder.rotation.y = -toward; // Wrist toward the operator, fingers around the probe.
  g.add(holder);
  const glove = mats.glove();
  const P = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const ceramic = mats.paint(0xe3e2dc, 0.62);
  const lens = mats.paint(0x394449, 0.72);
  // Flared transducer foot, narrower insulated grip and flexible strain relief.
  const profile = [[0.018, 0.079], [0.038, 0.08], [0.068, 0.078], [0.115, 0.055],
    [0.16, 0.046], [0.24, 0.053], [0.29, 0.046], [0.31, 0.025], [0.312, 0]];
  const probe = mesh(new THREE.LatheGeometry(profile.map(([height, r]) => new THREE.Vector2(r, height)), 32), ceramic);
  probe.scale.z = 0.66;
  const foot = mesh(new THREE.LatheGeometry([[0, 0], [0.003, 0.067], [0.009, 0.078], [0.018, 0.079]]
    .map(([y, r]) => new THREE.Vector2(r, y)), 32), lens);
  foot.scale.z = 0.66;
  holder.add(probe, foot);
  holder.add(rod(P(0, 0.30, 0), P(0.012, 0.337, 0), 0.022, lens, 0.012, 18));
  const lead = new THREE.CatmullRomCurve3([P(0.012, 0.337, 0), P(0.042, 0.358, -0.009),
    P(0.14, 0.315, -0.018), P(0.35, 0.241, 0.067)]);
  if (!reaching) holder.add(mesh(new THREE.TubeGeometry(lead, 18, 0.009, 10, false), lens));

  // A continuous curved finger with a tapered, rounded fingertip.
  function digit(points: THREE.Vector3[], radius: number) {
    const curve = new THREE.CatmullRomCurve3(points);
    const segments = 20, sides = 12;
    const geo = new THREE.TubeGeometry(curve, segments, radius, sides, false);
    const pos = geo.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const center = curve.getPointAt(t);
      const cap = Math.min(1, (1 - t) * 6);
      const taper = (1 - 0.22 * t) * Math.sqrt(cap * (2 - cap));
      for (let j = 0; j <= sides; j++) {
        const k = i * (sides + 1) + j;
        v.fromBufferAttribute(pos, k).sub(center).multiplyScalar(taper).add(center);
        pos.setXYZ(k, v.x, v.y, v.z);
      }
    }
    geo.computeVertexNormals();
    holder.add(mesh(geo, glove));
  }
  const palm = mesh(new THREE.SphereGeometry(1, 28, 20), glove, 0.067, 0.19, 0.073);
  palm.scale.set(0.152, 0.1, 0.066);
  palm.rotation.z = -0.18;
  holder.add(palm);
  for (let i = 0; i < 4; i++) {
    const y = 0.258 - i * 0.05;
    const reach = [0.084, 0.094, 0.083, 0.066][i];
    digit([P(0.032 + i * 0.008, y, 0.093), P(-0.048, y + 0.009, 0.067),
      P(-reach, y + 0.004, 0.017), P(-reach * 0.7, y - 0.009, -0.039),
      P(0.01 - i * 0.005, y - 0.014, -0.048)], 0.03 - i * 0.0014);
  }
  digit([P(0.113, 0.21, 0.073), P(0.072, 0.27, 0.073), P(0.029, 0.288, 0.036),
    P(-0.023, 0.279, 0.001), P(-0.067, 0.257, -0.014)], 0.039);
  holder.add(rod(P(0.15, 0.178, 0.069), P(0.265, 0.192, 0.07), 0.057, glove, 0.069, 24));
  holder.add(rod(P(0.255, 0.19, 0.07), P(0.27, 0.192, 0.07), 0.071, glove, 0.071, 24));

  holder.add(rod(P(0.264, 0.191, 0.07), P(0.36, 0.211, 0.07), 0.061, mats.mannequin(), 0.069, 24));

  if (handCount(s.label) === 2) {
    const second = new THREE.Group();
    second.position.set(0.08, 0, -0.22);
    const palm = mesh(new THREE.SphereGeometry(1, 20, 14), glove, 0, 0.048, 0);
    palm.scale.set(0.12, 0.043, 0.09);
    second.add(palm);
    for (let i = 0; i < 4; i++) {
      const z = (i - 1.5) * 0.044;
      second.add(limb(P(-0.074, 0.048, z), P(-0.20 + Math.abs(i - 1) * 0.014, 0.023, z * 1.14), 0.022, glove));
    }
    second.add(limb(P(0.04, 0.045, 0.061), P(-0.036, 0.029, 0.126), 0.026, glove));
    holder.add(second);
  }
}
