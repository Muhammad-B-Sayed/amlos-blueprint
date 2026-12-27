// Loads the room finishes, the light map and the three models from public/room3d/ (see manifest.json
// and CREDITS.md there). Everything is local; nothing leaves the page. One Kit per layer; it frees
// its textures and models in dispose().
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const BASE = `${import.meta.env.BASE_URL ?? '/'}room3d/`;

/** tileFt from manifest.json: the feet one copy of the texture covers. Geometry UVs are in feet / tileFt. */
export const TILE_FT = { wall: 6.56, floor: 6.56, ceiling: 4, wood: 1.64 } as const;

type MapSet = { color?: THREE.Texture; normal?: THREE.Texture; rough?: THREE.Texture };

export type ModelKey = 'desk' | 'cabinet' | 'clock';
const MODEL_FILES: Record<ModelKey, string> = {
  desk: 'models/metal_office_desk.glb',
  cabinet: 'models/drawer_cabinet.glb',
  clock: 'models/wall_clock.glb',
};
/** Size in feet after scaling (width x, height y, depth z), from manifest.json. */
export const MODEL_SIZE_FT: Record<ModelKey, { x: number; y: number; z: number }> = {
  desk: { x: 6.56, y: 2.58, z: 3.11 },
  cabinet: { x: 3.74, y: 6.17, z: 1.6 },
  clock: { x: 1.05, y: 1.05, z: 0.15 },
};
const METRES_TO_FEET = 3.28084;

export class Kit {
  wall: MapSet = {};
  floor: MapSet = {};
  ceiling: MapSet = {};
  wood: MapSet = {};
  env: THREE.Texture | null = null;
  models: Partial<Record<ModelKey, THREE.Object3D>> = {};
  /** Canvas textures drawn here (board writing, screen pictures), cached by key. */
  private drawn = new Map<string, THREE.Texture>();
  private owned: THREE.Texture[] = [];
  private disposed = false;
  readonly ready: Promise<void>;

  constructor(private renderer: THREE.WebGLRenderer, onChange: () => void) {
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const loader = new THREE.TextureLoader();
    const tex = (file: string, srgb: boolean) =>
      new Promise<THREE.Texture>((resolve, reject) => {
        loader.load(
          BASE + file,
          (t) => {
            t.wrapS = t.wrapT = THREE.RepeatWrapping;
            t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
            t.anisotropy = aniso;
            this.owned.push(t);
            resolve(t);
          },
          undefined,
          reject,
        );
      });
    const textures = Promise.all([
      tex('textures/wall_plaster_color.webp', true).then((t) => (this.wall.color = t)),
      tex('textures/wall_plaster_normal.webp', false).then((t) => (this.wall.normal = t)),
      tex('textures/floor_vinyl_color.webp', true).then((t) => (this.floor.color = t)),
      tex('textures/floor_vinyl_rough.webp', false).then((t) => (this.floor.rough = t)),
      tex('textures/ceiling_tile_color.webp', true).then((t) => (this.ceiling.color = t)),
      tex('textures/ceiling_tile_normal.webp', false).then((t) => (this.ceiling.normal = t)),
      tex('textures/wood_top_color.webp', true).then((t) => (this.wood.color = t)),
      tex('textures/wood_top_rough.webp', false).then((t) => (this.wood.rough = t)),
    ]);
    const env = new HDRLoader().loadAsync(BASE + 'env/hospital_room_neutral_1k.hdr').then((hdr) => {
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const rt = pmrem.fromEquirectangular(hdr);
      hdr.dispose();
      pmrem.dispose();
      if (this.disposed) {
        rt.dispose();
        return;
      }
      this.env = rt.texture;
      this.owned.push(rt.texture);
      this.envTarget = rt;
    });
    const gltf = new GLTFLoader();
    gltf.setMeshoptDecoder(MeshoptDecoder);
    const models = Promise.all(
      (Object.keys(MODEL_FILES) as ModelKey[]).map((k) =>
        gltf.loadAsync(BASE + MODEL_FILES[k]).then((g) => {
          const root = g.scene;
          root.scale.setScalar(METRES_TO_FEET);
          root.updateMatrixWorld(true);
          root.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.isMesh) {
              const materials = Array.isArray(m.material) ? m.material : [m.material];
              for (const material of materials) {
                // Imported glass covers need a faint highlight. Refraction redraws the entire room per camera.
                if (material instanceof THREE.MeshPhysicalMaterial && material.transmission > 0) {
                  material.opacity *= 1 - 0.93 * material.transmission;
                  material.transmission = 0;
                  material.transparent = true;
                  material.depthWrite = false;
                }
                for (const value of Object.values(material)) {
                  if (value instanceof THREE.Texture) value.anisotropy = aniso;
                }
              }
              m.castShadow = true;
              m.receiveShadow = true;
            }
          });
          this.models[k] = root;
        }),
      ),
    );
    // Each part redraws the room when it lands, so the room never waits on the slowest file.
    const settle = <T,>(p: Promise<T>) =>
      p.then(
        () => !this.disposed && onChange(),
        (err) => console.warn('3D room: a look asset did not load', err),
      );
    this.ready = Promise.all([settle(textures), settle(env), settle(models)]).then(() => undefined);
  }

  private envTarget: THREE.WebGLRenderTarget | null = null;

  /** A canvas texture, drawn once per key and reused. */
  drawnTexture(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): THREE.Texture {
    const hit = this.drawn.get(key);
    if (hit) return hit;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d')!;
    draw(g, w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.drawn.set(key, t);
    return t;
  }

  /** A fresh copy of a model with its own geometry and materials (so clearing a group never frees the original). Null until loaded. */
  model(key: ModelKey): THREE.Object3D | null {
    const src = this.models[key];
    if (!src) return null;
    const copy = src.clone(true);
    copy.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry = m.geometry.clone();
      m.material = Array.isArray(m.material) ? m.material.map((x) => x.clone()) : m.material.clone();
    });
    return copy;
  }

  dispose(): void {
    this.disposed = true;
    for (const t of this.owned) t.dispose();
    for (const t of this.drawn.values()) t.dispose();
    this.envTarget?.dispose();
    for (const root of Object.values(this.models)) {
      root?.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          for (const v of Object.values(mat)) if ((v as THREE.Texture)?.isTexture) (v as THREE.Texture).dispose();
          mat.dispose();
        }
      });
    }
    this.drawn.clear();
    this.owned = [];
  }
}
