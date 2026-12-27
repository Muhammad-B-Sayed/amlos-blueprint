// Small geometry and material helpers for the Model look. Sizes are three.js order (x, y up, z) in feet.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toThree } from '../coords';
import type { PointFt } from '../../../optics';
import type { Kit } from './assets';

export const V = (p: PointFt) => new THREE.Vector3(...toThree(p));

/** A box whose UVs are in feet / tileFt on every face, so a texture tiles at its real size. */
export function uvBox(sx: number, sy: number, sz: number, tileFt: number, rotateUV = false): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  // Face order: +x, -x, +y, -y, +z, -z, four vertices each. Each face's (u, v) spans these sizes.
  const spans: [number, number][] = [
    [sz, sy],
    [sz, sy],
    [sx, sz],
    [sx, sz],
    [sx, sy],
    [sx, sy],
  ];
  for (let f = 0; f < 6; f++)
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      const u = uv.getX(k) * (spans[f][0] / tileFt);
      const v = uv.getY(k) * (spans[f][1] / tileFt);
      if (rotateUV) uv.setXY(k, v, u);
      else uv.setXY(k, u, v);
    }
  uv.needsUpdate = true;
  return g;
}

/** A plane w by h feet whose UVs are in feet / tileFt, starting at the plane's lower-left corner. */
export function uvPlane(w: number, h: number, tileFt: number): THREE.PlaneGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, (uv.getX(k) * w) / tileFt, (uv.getY(k) * h) / tileFt);
  uv.needsUpdate = true;
  return g;
}

export function rbox(sx: number, sy: number, sz: number, radius: number, segments = 2): THREE.BufferGeometry {
  const r = Math.max(0.001, Math.min(radius, sx / 2 - 1e-3, sy / 2 - 1e-3, sz / 2 - 1e-3));
  return new RoundedBoxGeometry(sx, sy, sz, segments, r);
}

const UP = new THREE.Vector3(0, 1, 0);

/** A capsule from a to b (three.js units), radius r. */
export function limb(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material, radial = 10): THREE.Mesh {
  const d = new THREE.Vector3().subVectors(b, a);
  const len = Math.max(1e-4, d.length());
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 3, radial), mat);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(UP, d.normalize());
  return shade(m);
}

/** A cylinder from a to b, radius r (r2 at b if given). */
export function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material, r2 = r, radial = 12): THREE.Mesh {
  const d = new THREE.Vector3().subVectors(b, a);
  const len = Math.max(1e-4, d.length());
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, len, radial), mat);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(UP, d.normalize());
  return shade(m);
}

export function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return shade(m);
}

export function shade<T extends THREE.Object3D>(o: T, cast = true): T {
  o.castShadow = cast;
  o.receiveShadow = true;
  return o;
}

/** Materials for one solid. Each solid gets its own, so its hover tint never spills onto another. */
export class Mats {
  constructor(private kit: Kit) {}

  std(p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial(p);
  }
  phys(p: THREE.MeshPhysicalMaterialParameters): THREE.MeshPhysicalMaterial {
    return new THREE.MeshPhysicalMaterial(p);
  }
  /** White oak laminate (manifest wood_top). Geometry UVs must be in feet / TILE_FT.wood. */
  wood(tint = 0xffffff): THREE.MeshStandardMaterial {
    const w = this.kit.wood;
    return this.std({ color: w.color ? tint : 0xc9a57a, map: w.color ?? null, roughnessMap: w.rough ?? null, roughness: w.rough ? 0.9 : 0.6 });
  }
  chrome(): THREE.MeshStandardMaterial {
    return this.std({ color: 0xd4d7dc, metalness: 0.9, roughness: 0.42 });
  }
  steel(color = 0x9ea3ab): THREE.MeshStandardMaterial {
    return this.std({ color, metalness: 0.62, roughness: 0.5 });
  }
  paint(color: number, roughness = 0.55): THREE.MeshStandardMaterial {
    return this.std({ color, roughness, metalness: 0 });
  }
  rubber(): THREE.MeshStandardMaterial {
    return this.std({ color: 0x1f2124, roughness: 0.85 });
  }
  /** Grey mannequin plastic. */
  mannequin(): THREE.MeshStandardMaterial {
    return this.std({ color: 0xb5b6b5, roughness: 0.75, metalness: 0 });
  }
  glove(): THREE.MeshPhysicalMaterial {
    return this.phys({ color: 0x4b87ad, roughness: 0.68, sheen: 0.14, sheenColor: new THREE.Color(0x9cc2ff), sheenRoughness: 0.5 });
  }
}
