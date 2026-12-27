// Built-in layer: a plain room. Floor, four walls that only show their inside face (so the near
// walls drop away when you look in from outside), a ceiling in Walk and Camera views, and light.
// The looks layer replaces it (id 'shell').
import * as THREE from 'three';
import type { Layer, LayerCtx, LayerDef } from '../RoomScene';
import { clearGroup } from '../RoomScene';
import { toThree } from '../coords';

class ShellLayer implements Layer {
  readonly id = 'shell';
  readonly group = new THREE.Group();
  private built = '';
  private ceiling: THREE.Mesh | null = null;
  private grid: THREE.Object3D | null = null;
  private surfaces: THREE.Group | null = null;

  constructor() {
    this.group.name = 'shell';
  }

  update(ctx: LayerCtx): void {
    const { widthFt: W, depthFt: D, ceilingFt: C } = ctx.model.shell;
    const key = `${W}|${D}|${C}`;
    if (key !== this.built) this.build(W, D, C);
    const inside = ctx.ui.view !== 'overview';
    if (this.ceiling) this.ceiling.visible = inside;
    if (this.grid) this.grid.visible = ctx.ui.view === 'overview' && ctx.ui.look === 'model';
    if (this.surfaces) this.surfaces.visible = ctx.ui.look === 'model';
  }

  private build(W: number, D: number, C: number): void {
    clearGroup(this.group);
    this.built = `${W}|${D}|${C}`;

    const hemi = new THREE.HemisphereLight(0xf4f6fb, 0x55504a, 1.4);
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(...toThree({ xFt: W * 0.3, yFt: D * 0.85, zFt: C * 3 }));
    sun.target.position.set(...toThree({ xFt: W / 2, yFt: D / 2, zFt: 0 }));
    const lights = new THREE.Group();
    lights.name = 'lights';
    lights.add(hemi, sun, sun.target);
    // Lights stay on in the Scan look too, for the overlays; the surfaces hide.
    this.group.add(lights);
    const surfaces = new THREE.Group();
    surfaces.name = 'surfaces';
    this.surfaces = surfaces;
    this.group.add(surfaces);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ color: 0x8d8f94, roughness: 0.95 }));
    floor.rotation.x = -Math.PI / 2; // face up (+y in three.js)
    floor.position.set(...toThree({ xFt: W / 2, yFt: D / 2, zFt: 0 }));
    floor.name = 'floor';
    surfaces.add(floor);
    // The floor stays pickable in every look (Walk steps on it), so its pick target is a separate, unpainted plane.
    const floorPick = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshBasicMaterial({ visible: false }));
    floorPick.rotation.x = -Math.PI / 2;
    floorPick.position.copy(floor.position);
    floorPick.userData.pick = { kind: 'floor', id: 'floor' };
    floorPick.name = 'floor-pick';
    this.group.add(floorPick);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0xd9dbe0, roughness: 0.9, side: THREE.FrontSide });
    // Each plane faces into the room. From outside you see its back, which is culled.
    const walls: { id: string; center: [number, number, number]; w: number; rotY: number }[] = [
      { id: 'front', center: toThree({ xFt: W / 2, yFt: 0, zFt: C / 2 }), w: W, rotY: 0 },
      { id: 'rear', center: toThree({ xFt: W / 2, yFt: D, zFt: C / 2 }), w: W, rotY: Math.PI },
      { id: 'left', center: toThree({ xFt: 0, yFt: D / 2, zFt: C / 2 }), w: D, rotY: Math.PI / 2 },
      { id: 'right', center: toThree({ xFt: W, yFt: D / 2, zFt: C / 2 }), w: D, rotY: -Math.PI / 2 },
    ];
    for (const w of walls) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w.w, C), wallMat);
      m.position.set(...w.center);
      m.rotation.y = w.rotY;
      m.name = `wall-${w.id}`;
      m.userData.pick = { kind: 'wall', id: w.id };
      surfaces.add(m);
    }

    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ color: 0xeceef1, roughness: 1 }));
    ceiling.rotation.x = Math.PI / 2; // face down
    ceiling.position.set(...toThree({ xFt: W / 2, yFt: D / 2, zFt: C }));
    ceiling.name = 'ceiling';
    this.ceiling = ceiling;
    surfaces.add(ceiling);

    // A one-foot grid and the room's outline on the floor, so the plan reads from above.
    const pts: number[] = [];
    for (let x = 1; x < W; x++) pts.push(...toThree({ xFt: x, yFt: 0, zFt: 0.01 }), ...toThree({ xFt: x, yFt: D, zFt: 0.01 }));
    for (let y = 1; y < D; y++) pts.push(...toThree({ xFt: 0, yFt: y, zFt: 0.01 }), ...toThree({ xFt: W, yFt: y, zFt: 0.01 }));
    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const grid = new THREE.LineSegments(gridGeo, new THREE.LineBasicMaterial({ color: 0x7a7c82, transparent: true, opacity: 0.45 }));
    grid.name = 'grid';
    this.grid = grid;
    surfaces.add(grid);

    const outline = new THREE.BufferGeometry().setFromPoints(
      [
        { xFt: 0, yFt: 0 },
        { xFt: W, yFt: 0 },
        { xFt: W, yFt: D },
        { xFt: 0, yFt: D },
        { xFt: 0, yFt: 0 },
      ].map((p) => new THREE.Vector3(...toThree({ ...p, zFt: 0.02 }))),
    );
    const edge = new THREE.Line(outline, new THREE.LineBasicMaterial({ color: 0x3b3d43 }));
    edge.name = 'outline';
    surfaces.add(edge);
  }

  dispose(): void {
    clearGroup(this.group);
  }
}

const def: LayerDef = { id: 'shell', order: 0, create: () => new ShellLayer() };
export default def;
