// The room itself in the Model look: floor, thick walls with plaster, baseboards, doors and openings,
// a tiled ceiling with light panels, a wall clock, and furniture named by Keep-out areas.
// Each wall is its own group so Overview can hide the walls between the eye and the room.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Design } from '../../../contract';
import type { CameraPose, RoomShell, Solid, Wall } from '../types';
import { MODEL_SIZE_FT, TILE_FT, type Kit } from './assets';
import { drawCornerShade } from './drawn';
import { Mats, mesh, rbox, shade, uvBox, uvPlane, V } from './geo';
import { clockSpot, keepOutFurniture, lightPanels, openingFor, segmentsAround, wallLength, type KeepOutFurniture, type Opening } from './plan';

export const WALL_THICK_FT = 0.4;
const BASEBOARD_FT = 0.33;

/** The turn that makes local +z point into the room from a wall (same as a plane facing in). */
export const WALL_ROT_Y: Record<Wall, number> = { front: 0, rear: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 };

export type RoomBuild = {
  root: THREE.Group;
  walls: Map<Wall, THREE.Group>;
  ceiling: THREE.Group;
};

/** A group placed on a wall: origin at `along` on the inner face at floor level, local x along the wall, +z into the room. */
function onWall(wall: Wall, along: number, shell: RoomShell): THREE.Group {
  const g = new THREE.Group();
  const p = wall === 'front' ? { xFt: along, yFt: 0 } : wall === 'rear' ? { xFt: along, yFt: shell.depthFt } : wall === 'left' ? { xFt: 0, yFt: along } : { xFt: shell.widthFt, yFt: along };
  g.position.copy(V({ ...p, zFt: 0 }));
  g.rotation.y = WALL_ROT_Y[wall];
  return g;
}

/** Local x on a wall group runs from the wall's start (along = 0) for front and right walls, and backwards for rear and left. */
const sense = (wall: Wall) => (wall === 'front' || wall === 'right' ? 1 : -1);
// front: local +x is three +x (Design +x) -> along grows. rear (turned pi): local +x is Design -x.
// left (turned +pi/2): local +x is three -z (Design -y). right (-pi/2): local +x is Design +y.

/** Match the adjoining board on a 45-degree cut, even when its wall is hidden. */
function miteredBox(length: number, height: number, depth: number, start: number, end: number, offset: number) {
  const geo = new THREE.BoxGeometry(length, height, depth);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    if (Math.sign(pos.getZ(i)) === offset) pos.setX(i, x + (x < 0 ? -start : end));
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildRoom(shell: RoomShell, design: Design, solids: Solid[], cameras: Pick<CameraPose, 'position'>[], kit: Kit): RoomBuild {
  const { widthFt: W, depthFt: D, ceilingFt: C } = shell;
  const root = new THREE.Group();
  root.name = 'looks-room';
  const mats = new Mats(kit);

  // ---- floor ----
  const floorMat = mats.std({
    color: kit.floor.color ? 0xffffff : 0xb9b3aa,
    map: kit.floor.color ?? null,
    roughnessMap: kit.floor.rough ?? null,
    roughness: 0.85,
  });
  const floor = mesh(uvPlane(W, D, TILE_FT.floor), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.copy(V({ xFt: W / 2, yFt: D / 2, zFt: 0 }));
  floor.castShadow = false;
  floor.name = 'floor';
  root.add(floor);
  // The slab top is a perimeter around the finished floor, all at the same elevation.
  const slabGeo = new THREE.BoxGeometry(W + 2 * WALL_THICK_FT, 0.3, D + 2 * WALL_THICK_FT);
  const indices = Array.from(slabGeo.index!.array);
  indices.splice(12, 6); // remove the solid top
  slabGeo.setIndex(indices);
  const slabMat = mats.paint(0x697079, 0.92);
  const slab = mesh(slabGeo, slabMat, W / 2, -0.15, D / 2);
  const edge = WALL_THICK_FT;
  const border = new THREE.Shape();
  border.moveTo(-edge, -edge);
  border.lineTo(W + edge, -edge);
  border.lineTo(W + edge, D + edge);
  border.lineTo(-edge, D + edge);
  border.closePath();
  const hole = new THREE.Path();
  hole.moveTo(0, 0);
  hole.lineTo(0, D);
  hole.lineTo(W, D);
  hole.lineTo(W, 0);
  hole.closePath();
  border.holes.push(hole);
  const lip = mesh(new THREE.ShapeGeometry(border), slabMat, 0, 0, D);
  lip.rotation.x = -Math.PI / 2;
  lip.castShadow = false;
  lip.receiveShadow = false;
  root.add(lip);
  slab.castShadow = false;
  root.add(slab);

  // ---- walls ----
  const wallMat = mats.std({
    color: kit.wall.color ? 0xffffff : 0xe4e2dd,
    map: kit.wall.color ?? null,
    normalMap: kit.wall.normal ?? null,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughness: 0.92,
  });
  const capMat = mats.paint(0x8a8d93, 0.9);
  const trimMat = mats.paint(0xe8e6e1, 0.4);
  const shadeTex = kit.drawnTexture('corner-shade', 4, 64, drawCornerShade);
  // The texture is black with a fading alpha, so it darkens whatever is behind it.
  const shadeMat = (o: number) => new THREE.MeshBasicMaterial({ map: shadeTex, transparent: true, opacity: o, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const floorShade = shadeMat(0.3);
  const wallShade = shadeMat(0.22);

  const openings = design.room.keepOut.map((k) => openingFor(k, design.room)).filter((o): o is Opening => !!o);
  const walls = new Map<Wall, THREE.Group>();
  for (const face of shell.walls) {
    const wall = face.id;
    const len = wallLength(wall, shell);
    const g = new THREE.Group();
    g.name = `wall:${wall}`;
    // The thick wall body, mostly seen as the cut top in Overview.
    const body = onWall(wall, 0, shell);
    const s = sense(wall);
    const wallGeo = miteredBox(len, C, edge, edge, edge, -1);
    // Only the painted plane supplies the interior face.
    const wallIndices = Array.from(wallGeo.index!.array);
    wallIndices.splice(24, 6);
    wallGeo.setIndex(wallIndices);
    const bodyMesh = mesh(wallGeo, capMat, (s * len) / 2, C / 2, -edge / 2);
    bodyMesh.castShadow = false;
    bodyMesh.receiveShadow = false;
    body.add(bodyMesh);
    // The painted inner face, textured at real size.
    const face3 = mesh(uvPlane(len, C, TILE_FT.wall), wallMat, (s * len) / 2, C / 2, 0);
    face3.castShadow = false;
    face3.receiveShadow = false; // VSM would draw it into the shadow map and print a dashed line at its foot
    face3.name = `wall-face-${wall}`;
    body.add(face3);
    // Corner shading: on the floor along the wall, and up the two room corners.
    const fs = new THREE.Mesh(new THREE.PlaneGeometry(len, 1.4), floorShade);
    fs.rotation.set(-Math.PI / 2, 0, Math.PI); // face up, texture v = 0 (dark) against the wall
    fs.position.set((s * len) / 2, 0.012, 0.7);
    body.add(fs);
    for (const end of [0, len]) {
      const cs = new THREE.Mesh(new THREE.PlaneGeometry(C, 1.1), wallShade);
      cs.rotation.z = end === 0 ? -Math.PI / 2 * s : Math.PI / 2 * s;
      cs.position.set(s * (end === 0 ? 0.55 : len - 0.55), C / 2, 0.012);
      body.add(cs);
    }
    // Baseboard, broken around doors and openings.
    const gaps = openings.filter((o) => o.wall === wall).map((o) => [o.from, o.to] as [number, number]);
    const runs = segmentsAround(len, gaps, 0.20).map(([a, b]) => {
      const left = a === 0 ? -0.07 : 0;
      const right = b === len ? -0.07 : 0;
      return miteredBox(b - a, BASEBOARD_FT, 0.07, s > 0 ? left : right, s > 0 ? right : left, 1)
        .translate(s * ((a + b) / 2), BASEBOARD_FT / 2, 0.035);
    });
    if (runs.length) {
      const bb = mesh(mergeGeometries(runs)!, trimMat);
      bb.castShadow = false;
      bb.receiveShadow = false;
      body.add(bb);
    }
    g.add(body);
    for (const o of openings.filter((x) => x.wall === wall)) g.add(buildOpening(o, shell, mats));
    walls.set(wall, g);
    root.add(g);
  }

  // ---- ceiling and lights ----
  const ceiling = new THREE.Group();
  ceiling.name = 'ceiling';
  const ceilMat = mats.std({
    color: kit.ceiling.color ? 0xffffff : 0xf0efec,
    map: kit.ceiling.color ?? null,
    normalMap: kit.ceiling.normal ?? null,
    normalScale: new THREE.Vector2(0.5, 0.5),
    roughness: 0.95,
  });
  const ceil = mesh(uvPlane(W, D, TILE_FT.ceiling), ceilMat);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.copy(V({ xFt: W / 2, yFt: D / 2, zFt: C }));
  ceil.castShadow = false;
  ceiling.add(ceil);
  const panelMat = mats.std({ color: 0xffffff, emissive: 0xfffbf2, emissiveIntensity: 2.4, roughness: 0.6 });
  panelMat.userData.tint = false;
  const rimMat = mats.paint(0xd9dadc, 0.5);
  const panels = lightPanels(W, D);
  const panel = new THREE.InstancedMesh(new THREE.BoxGeometry(1.87, 0.018, 3.87), panelMat, panels.length);
  const rim = new THREE.InstancedMesh(new THREE.BoxGeometry(2, 0.035, 4), rimMat, panels.length);
  for (const fixture of [rim, panel]) fixture.geometry.addEventListener('dispose', () => fixture.dispose());
  const placement = new THREE.Matrix4();
  panels.forEach((p, i) => {
    rim.setMatrixAt(i, placement.makeTranslation(p.xFt, C - 0.0175, p.yFt));
    panel.setMatrixAt(i, placement.makeTranslation(p.xFt, C - 0.044, p.yFt));
  });
  ceiling.add(rim, panel);
  // VSM draws shadow receivers into the shadow map as well, so nothing up here may receive, or the
  // panels would print dark squares on the floor.
  ceiling.traverse((o) => {
    o.castShadow = false;
    o.receiveShadow = false;
  });
  root.add(ceiling);

  // ---- a clock where a wall has room ----
  const boards = solids.filter((s) => s.kind === 'board');
  const spot = clockSpot(shell, boards, openings, cameras);
  const clock = spot && kit.model('clock');
  if (spot && clock) {
    const holder = onWall(spot.wall, 0, shell);
    clock.position.set(sense(spot.wall) * spot.along, spot.zFt, 0.005);
    holder.add(clock);
    walls.get(spot.wall)?.add(holder);
  }

  // ---- furniture that Keep-out areas name: shelves and seats ----
  for (const k of design.room.keepOut) {
    const f = keepOutFurniture(k, design.room, boards);
    if (!f) continue;
    root.add(buildKeepOutFurniture(f, shell, mats, kit));
  }

  return { root, walls, ceiling };
}

function buildOpening(o: Opening, shell: RoomShell, mats: Mats): THREE.Group {
  const s = sense(o.wall);
  const g = onWall(o.wall, 0, shell);
  g.name = `${o.kind}:${o.id}`;
  const w = o.to - o.from;
  const mid = s * ((o.from + o.to) / 2);
  const h = o.heightFt;
  const trim = mats.paint(0xdedcd6, 0.45);
  const casing = 0.2;
  const architrave = [-1, 1].map((side) =>
    new THREE.BoxGeometry(casing, h, 0.14).translate(mid + side * (w + casing) / 2, h / 2, 0.07));
  architrave.push(new THREE.BoxGeometry(w + 2 * casing, casing, 0.14).translate(mid, h + casing / 2, 0.07));
  g.add(mesh(mergeGeometries(architrave)!, trim));
  if (o.kind === 'opening') {
    // A dark reveal: the room beyond is not part of the Design.
    const dark = mesh(new THREE.PlaneGeometry(w - 0.04, h), mats.paint(0x24262a, 1), mid, h / 2, 0.006);
    dark.castShadow = false;
    g.add(dark);
    return g;
  }
  // The door leaf: wood veneer, a kick plate, a narrow glass panel and a lever handle.
  const leafW = w - 0.06;
  const leafH = h - 0.04;
  const wood = mats.wood(0xe4d6bd);
  const leaf = mesh(uvBox(leafW, leafH, 0.14, TILE_FT.wood * 2), wood, mid, leafH / 2 + 0.02, 0.02);
  g.add(leaf);
  const steel = mats.steel(0xa8aeb2);
  const hingeX = s * (o.hinge === 'from' ? o.from : o.to);
  const hinges = [0.16, 0.52, 0.86].map((f) =>
    new THREE.CylinderGeometry(0.036, 0.036, 0.24, 10).translate(hingeX, h * f, 0.122));
  g.add(mesh(mergeGeometries(hinges)!, steel));
  g.add(mesh(new THREE.BoxGeometry(w, h, 0.02), mats.paint(0x444342, 0.9), mid, h / 2, 0.015));
  g.add(mesh(new THREE.BoxGeometry(leafW - 0.1, 0.8, 0.01), steel, mid, 0.45, 0.095));
  // Handle side: away from the hinge. Local x grows with `along` times s.
  const handleAlong = o.hinge === 'from' ? o.to - 0.3 : o.from + 0.3;
  const hx = s * handleAlong;
  const glassAlong = o.hinge === 'from' ? o.to - 0.75 : o.from + 0.75;
  const glass = mats.phys({ color: 0x2c3a46, roughness: 0.24, metalness: 0.06, clearcoat: 0.3 });
  g.add(mesh(new THREE.BoxGeometry(0.51, 2.29, 0.025), steel, s * glassAlong, 4.6, 0.10));
  g.add(mesh(new THREE.BoxGeometry(0.42, 2.2, 0.02), glass, s * glassAlong, 4.6, 0.116));
  const chrome = mats.chrome();
  const rose = mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 20), chrome, hx, 3.45, 0.12);
  rose.rotation.x = Math.PI / 2;
  g.add(rose);
  const lever = mesh(rbox(0.5, 0.07, 0.07, 0.03), chrome, hx + (s * (o.hinge === 'from' ? -1 : 1) * 0.22), 3.45, 0.2);
  g.add(lever);
  g.add(mesh(new THREE.BoxGeometry(0.07, 0.07, 0.1), chrome, hx, 3.45, 0.16));

  return g;
}

function buildKeepOutFurniture(f: KeepOutFurniture, shell: RoomShell, mats: Mats, kit: Kit): THREE.Group {
  const g = new THREE.Group();
  g.name = `room-furniture:${f.id}`;
  if (f.kind === 'cabinets') {
    const s = sense(f.wall);
    const holder = onWall(f.wall, 0, shell);
    const each = (f.to - f.from) / f.count;
    const size = MODEL_SIZE_FT.cabinet;
    for (let i = 0; i < f.count; i++) {
      const along = f.from + each * (i + 0.5);
      const m = kit.model('cabinet');
      if (m) {
        const wrap = new THREE.Group();
        wrap.scale.set(each / size.x, f.heightFt / size.y, f.depthFt / size.z);
        wrap.position.set(s * along, 0, f.depthFt / 2);
        wrap.add(m);
        holder.add(wrap);
      } else {
        holder.add(mesh(rbox(each - 0.05, f.heightFt, f.depthFt, 0.04), mats.paint(0x8c7a64, 0.7), s * along, f.heightFt / 2, f.depthFt / 2));
      }
    }
    g.add(holder);
    return g;
  }
  // Rows of tablet-arm chairs, one instanced mesh per finish, so 40 seats cost three draw calls.
  const shellGeo = mergeGeometries([
    rbox(1.45, 0.12, 1.4, 0.05).translate(0, 1.5, 0),
    rbox(1.4, 1.2, 0.1, 0.04).translate(0, 2.2, -0.68),
  ])!;
  const legGeo = mergeGeometries([-0.6, 0.6].flatMap((x) => [-0.55, 0.55].map((z) => new THREE.CylinderGeometry(0.04, 0.04, 1.45, 8).translate(x, 0.725, z))))!;
  const tabletGeo = uvBox(1.0, 0.06, 1.3, TILE_FT.wood).translate(0.55, 2.35, 0.25);
  const parts: [THREE.BufferGeometry, THREE.Material][] = [
    [shellGeo, mats.paint(0x3f5266, 0.55)],
    [legGeo, mats.steel(0x7f848c)],
    [tabletGeo, mats.wood()],
  ];
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2 - f.facing);
  for (const [geo, mat] of parts) {
    const inst = shade(new THREE.InstancedMesh(geo, mat, f.seats.length));
    f.seats.forEach((p, i) => inst.setMatrixAt(i, m4.compose(V({ ...p, zFt: 0 }), q, new THREE.Vector3(1, 1, 1))));
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    g.add(inst);
  }
  return g;
}
