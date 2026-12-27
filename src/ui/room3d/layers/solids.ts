// Built-in layer: plain solids for every target and Keep-out area, from model.solids.
// Grey shapes, a light board, translucent red Keep-out boxes (outline only in the Scan look).
// Each target mesh is tagged { kind: 'target', id } so it can be picked and dragged.
// The looks layer replaces it (id 'solids').
import * as THREE from 'three';
import type { Layer, LayerCtx, LayerDef } from '../RoomScene';
import { clearGroup } from '../RoomScene';
import { sizeToThree, toThree } from '../coords';
import type { Part, Solid } from '../types';
import { STATUS_COLOR } from '../types';

const COLORS: Record<Solid['kind'], number> = {
  board: 0xf4f5f7,
  table: 0x9aa0a8,
  cart: 0x5d636c,
  box: 0xa8a29a,
  person: 0xb9bcc2,
  hand: 0xd7c3ae,
  'keep-out': STATUS_COLOR.fail,
};
const ROLE_COLORS: Record<string, number> = { mattress: 0xdfe3e8, screen: 0x23262b, probe: 0x3a3f46, leg: 0x6b7079, stand: 0x7d8189 };

/** A mesh for one part, in three.js units. */
export function partMesh(p: Part, material: THREE.Material): THREE.Mesh {
  let geo: THREE.BufferGeometry;
  if (p.shape === 'box') geo = new THREE.BoxGeometry(...sizeToThree(p.size));
  else if (p.shape === 'cylinder') geo = new THREE.CylinderGeometry(p.radiusFt, p.radiusFt, p.heightFt, 20);
  else geo = new THREE.SphereGeometry(p.radiusFt, 24, 16);
  const m = new THREE.Mesh(geo, material);
  m.position.set(...toThree(p.center));
  m.name = p.role;
  return m;
}

class SolidsLayer implements Layer {
  readonly id = 'solids';
  readonly group = new THREE.Group();
  private key = '';
  private byId = new Map<string, THREE.Group>();

  constructor() {
    this.group.name = 'solids';
  }

  update(ctx: LayerCtx): void {
    const { model, ui } = ctx;
    const scan = ui.look === 'scan';
    const key = JSON.stringify(model.solids) + (scan ? 'scan' : 'model');
    if (key !== this.key) {
      this.key = key;
      this.build(model.solids, scan);
    }
    for (const [id, g] of this.byId) {
      const lit = id === ui.selectedId ? 0.28 : id === ui.hoverId ? 0.14 : 0;
      g.traverse((o) => {
        const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (mat?.emissive && o.userData.tint !== false) mat.emissive.setRGB(lit * 0.4, lit * 0.55, lit);
      });
    }
  }

  private build(solids: Solid[], scan: boolean): void {
    clearGroup(this.group);
    this.byId.clear();
    for (const s of solids) {
      const g = new THREE.Group();
      g.name = `${s.from}:${s.id}`;
      if (s.kind === 'keep-out') {
        const failing = s.status === 'fail';
        const color = STATUS_COLOR.fail;
        if (!scan) {
          const mat = new THREE.MeshStandardMaterial({ color, transparent: true, opacity: failing ? 0.45 : 0.18, depthWrite: false });
          for (const p of s.parts) {
            const m = partMesh(p, mat);
            m.userData.pick = { kind: 'keep-out', id: s.id };
            m.userData.tint = false;
            g.add(m);
          }
        }
        for (const p of s.parts) {
          if (p.shape !== 'box') continue;
          const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(...sizeToThree(p.size))), new THREE.LineBasicMaterial({ color }));
          edges.position.set(...toThree(p.center));
          g.add(edges);
        }
      } else {
        const base = COLORS[s.kind];
        const mats = new Map<number, THREE.MeshStandardMaterial>();
        const matFor = (c: number) => {
          if (!mats.has(c)) mats.set(c, new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, metalness: 0.02 }));
          return mats.get(c)!;
        };
        for (const p of s.parts) {
          // In a scan the real things show; only an outline is drawn, but the unpainted mesh can still be picked and dragged.
          const m = partMesh(p, scan ? new THREE.MeshBasicMaterial({ visible: false }) : matFor(ROLE_COLORS[p.role] ?? base));
          m.userData.pick = { kind: 'target', id: s.id };
          g.add(m);
        }
        if (scan) {
          const b = s.bounds;
          const edges = new THREE.LineSegments(
            new THREE.EdgesGeometry(new THREE.BoxGeometry(...sizeToThree({ xFt: b.widthFt, yFt: b.depthFt, zFt: b.heightFt }))),
            new THREE.LineBasicMaterial({ color: 0xe6e8ec }),
          );
          edges.position.set(...toThree({ xFt: b.xFt + b.widthFt / 2, yFt: b.yFt + b.depthFt / 2, zFt: b.zFt + b.heightFt / 2 }));
          g.add(edges);
        }
      }
      this.byId.set(s.id, g);
      this.group.add(g);
    }
  }

  dispose(): void {
    clearGroup(this.group);
    this.byId.clear();
  }
}

const def: LayerDef = { id: 'solids', order: 10, create: () => new SolidsLayer() };
export default def;
