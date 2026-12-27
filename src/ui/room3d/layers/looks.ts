// The Model look: a room someone believes. Plaster walls, a vinyl floor and a tiled ceiling at real
// size, light panels that light the room, image-based light, soft shadows, a door, boards with frames,
// furniture, grey mannequins and a gloved hand on a probe, all built from the model's solids.
// Replaces the built-in 'shell' and 'solids'. Keeps their pick tags (floor, wall, target, keep-out),
// every solid's footprint and height, and "near walls hidden" in Overview.
// In the Scan look the captured room is the picture: this layer then draws only invisible pick
// surfaces, and outlines when overlays are on.
// With a venue (ctx.venue), the Model look draws that building inside the Design's box instead of the
// plain room: Convocation Hall from looks/hall.ts, the Leipzig council chamber from looks/chamber.ts.
// Each venue id picks its own builder, lights and Overview cut-away in VENUE_LOOKS below; a venue id
// with no entry there is drawn as the plain room. The pick surfaces stay the box's floor and walls.
import * as THREE from 'three';
import type { Layer, LayerCtx, LayerDef, RoomScene } from '../RoomScene';
import { clearGroup, disposeTree } from '../RoomScene';
import { fromThree, sizeToThree, toThree } from '../coords';
import { targetSolid } from '../model';
import { overlaysOn } from '../show';
import type { Solid, Wall } from '../types';
import { STATUS_COLOR } from '../types';
import { partMesh } from './solids';
import { Kit } from '../looks/assets';
import { drawSoftShadow } from '../looks/drawn';
import { buildSolid, solidStyle } from '../looks/furniture';
import { buildRoom, type RoomBuild } from '../looks/room';
import { lightPoints } from '../looks/plan';
import { buildHall, type HallBuild } from '../looks/hall';
import { chandelierPoints, DRUM_R, stageTopAt } from '../looks/hallPlan';
import { buildChamber, buildChamberLights } from '../looks/chamber';
import { CONVOCATION_HALL, COUNCIL_CHAMBER as CHAMBER_BOX_SRC, type VenueId } from '../venue';
import type { PointFt } from '../../../optics';

export const MODEL_NOTE = 'Built from the Design. Furniture shapes and finishes are estimates.';

type SolidEntry = { key: string; group: THREE.Group; look: THREE.Group; outline: THREE.Object3D | null; mats: THREE.MeshStandardMaterial[]; hiddenLook: boolean };

/** Overview hides a hall bay when the eye is this far out past the centre in the bay's direction. */
const HALL_HIDE_FT = DRUM_R * 0.8;
const CHAMBER_BOX = CHAMBER_BOX_SRC.box;

/** How long a cut-away part takes to fade in or out, in seconds. */
const FADE_S = 0.32;

type FadeMat = { mat: THREE.Material; opacity: number; transparent: boolean };
type Fade = { group: THREE.Object3D; mats: FadeMat[]; casters: THREE.Mesh[]; shown: boolean; a: number };

/**
 * Cut-away parts (a wall, a hall bay) fade in and out instead of appearing in one frame while the view turns.
 * A part gets its own copies of its materials the first time it is seen, because parts share materials and
 * each one fades on its own. A part that is leaving stops casting shadows at once, while it still covers the
 * floor it shaded; a part that is arriving starts casting when it is solid again.
 */
class Fader {
  private known = new WeakMap<THREE.Object3D, Fade>();
  private moving = new Set<Fade>();

  /** Says where a part should end up. True if that changed something. */
  set(g: THREE.Object3D, shown: boolean): boolean {
    let f = this.known.get(g);
    if (!f) {
      const own = new Map<THREE.Material, THREE.Material>();
      const mine = (m: THREE.Material) => {
        let c = own.get(m);
        if (!c) own.set(m, (c = m.clone()));
        return c;
      };
      const casters: THREE.Mesh[] = [];
      g.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(mine) : mine(mesh.material);
        if (mesh.castShadow) casters.push(mesh);
      });
      f = { group: g, mats: [...own.values()].map((mat) => ({ mat, opacity: mat.opacity, transparent: mat.transparent })), casters, shown, a: shown ? 1 : 0 };
      this.known.set(g, f);
      const changed = g.visible !== shown;
      g.visible = shown;
      for (const m of casters) m.castShadow = shown;
      return changed;
    }
    if (f.shown === shown) return false;
    f.shown = shown;
    this.moving.add(f);
    if (shown) f.group.visible = true;
    else for (const m of f.casters) m.castShadow = false;
    return !shown;
  }

  /** Moves every fade on by dt seconds. `moving`: something is still fading. `shadows`: the shadow map is stale. */
  step(dt: number): { moving: boolean; shadows: boolean } {
    let shadows = false;
    for (const f of this.moving) {
      const to = f.shown ? 1 : 0;
      const d = dt / FADE_S;
      f.a = to > f.a ? Math.min(1, f.a + d) : Math.max(0, f.a - d);
      const eased = f.a * f.a * (3 - 2 * f.a);
      const solid = f.a >= 1;
      for (const m of f.mats) {
        const transparent = m.transparent || !solid;
        if (m.mat.transparent !== transparent) {
          m.mat.transparent = transparent;
          m.mat.needsUpdate = true;
        }
        m.mat.opacity = m.opacity * eased;
      }
      f.group.visible = f.a > 0;
      if (f.a === to) {
        this.moving.delete(f);
        if (f.shown) {
          for (const m of f.casters) m.castShadow = true;
          shadows = true;
        }
      }
    }
    return { moving: this.moving.size > 0, shadows };
  }

  clear(): void {
    this.moving.clear();
  }
}

/** Overview hides each wall whose outside faces the eye, so a box room reads like a cut-away model. */
function cutWalls(walls: Iterable<[Wall, THREE.Object3D]>, eye: PointFt, W: number, D: number, overview: boolean, fader: Fader): boolean {
  const inside: Record<Wall, boolean> = { front: eye.yFt > -0.05, rear: eye.yFt < D + 0.05, left: eye.xFt > -0.05, right: eye.xFt < W + 0.05 };
  let changed = false;
  for (const [wall, g] of walls) if (fader.set(g, !overview || inside[wall])) changed = true;
  return changed;
}

/** The hall's version of hiding near walls: each bay whose outside faces the eye, wall, piers and balconies together. */
function applyBays(hall: HallBuild, eye: PointFt, overview: boolean, fader: Fader): boolean {
  const dx = eye.xFt - CONVOCATION_HALL.center.xFt;
  const dy = eye.yFt - CONVOCATION_HALL.center.yFt;
  let changed = false;
  for (const bay of hall.bays) {
    const a = (bay.deg * Math.PI) / 180;
    if (fader.set(bay.group, !overview || dx * Math.cos(a) + dy * Math.sin(a) < HALL_HIDE_FT)) changed = true;
  }
  return changed;
}

/** Light for the hall: daylight from above through the laylight, warm pendant lamps, a warm fill. */
function buildHallLights(into: THREE.Group, W: number, D: number, C: number): THREE.DirectionalLight {
  const hall = CONVOCATION_HALL;
  const center = toThree({ xFt: hall.center.xFt, yFt: hall.center.yFt, zFt: 0 });
  const key = new THREE.DirectionalLight(0xfffaf2, 2.1);
  const height = C + 80;
  key.position.set(...toThree({ xFt: hall.center.xFt + 6, yFt: hall.center.yFt + 9, zFt: height }));
  key.target.position.set(...center);
  key.castShadow = true;
  // The shadow camera covers the whole box from above; its depth runs from the light to below the floor.
  const half = Math.max(W, D) * 0.56;
  const cam = key.shadow.camera;
  cam.left = -half;
  cam.right = half;
  cam.top = half;
  cam.bottom = -half;
  cam.near = 20;
  cam.far = height + 30;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.blurSamples = 12;
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.04;
  into.add(key, key.target);
  for (const p of chandelierPoints()) {
    const l = new THREE.PointLight(0xffe9cf, 260, 0, 2);
    l.position.set(...toThree({ ...p, zFt: p.zFt - 1.5 }));
    into.add(l);
  }
  into.add(new THREE.HemisphereLight(0xf4f4ef, 0x5a5048, 0.9));
  return key;
}

/** A venue's drawing, as the layer drives it. */
type VenueDraw = {
  root: THREE.Group;
  /** Hidden in Overview: ceilings, and what hangs from them. */
  overviewHidden: THREE.Object3D[];
  /** Overview's cut-away: hide what stands between the eye and the room. True if anything changed. */
  cutaway(eye: PointFt, overview: boolean, fader: Fader): boolean;
  /** Restyle from the model without rebuilding (say, hide chairs under seated people). True if anything changed. */
  sync?(ctx: LayerCtx): boolean;
};

/** How one venue is drawn and lit. */
type VenueLook = {
  /** The drawing uses the kit's loaded textures, so it is rebuilt when one lands. */
  usesKit: boolean;
  build(kit: Kit): VenueDraw;
  /** Adds the venue's lights to an empty group; returns the one shadow-casting light. */
  lights(into: THREE.Group, W: number, D: number, C: number): THREE.DirectionalLight;
  /** Height of the floor a standing person stands on, if it is raised (the hall's stage). */
  standAt?(p: { xFt: number; yFt: number }): number;
};

const VENUE_LOOKS: Partial<Record<VenueId, VenueLook>> = {
  'convocation-hall': {
    usesKit: true,
    build(kit) {
      const hall = buildHall(kit);
      return {
        root: hall.root,
        overviewHidden: [hall.ceiling, ...hall.bays.map((b) => b.lid)],
        cutaway: (eye, overview, fader) => applyBays(hall, eye, overview, fader),
      };
    },
    lights: buildHallLights,
    standAt: stageTopAt,
  },
  'council-chamber': {
    usesKit: false,
    build(kit) {
      const ch = buildChamber(kit);
      return {
        root: ch.root,
        overviewHidden: [ch.ceiling],
        cutaway: (eye, overview, fader) => cutWalls(ch.walls, eye, CHAMBER_BOX.widthFt, CHAMBER_BOX.depthFt, overview, fader),
        // A person drawn by the solids brings its own chair when seated: the room's chair there steps aside.
        sync: (ctx) => {
          const seated = ctx.model.solids
            .filter((s) => s.kind === 'person')
            .map((s) => ({ xFt: s.bounds.xFt + s.bounds.widthFt / 2, yFt: s.bounds.yFt + s.bounds.depthFt / 2 }));
          return ch.hideChairsNear(seated);
        },
      };
    },
    lights: (into) => buildChamberLights(into),
  },
};

class LooksLayer implements Layer {
  readonly id = 'looks';
  readonly group = new THREE.Group();
  private kit: Kit;
  private kitVersion = 0;
  private ctx: LayerCtx | null = null;

  private roomKey = '';
  private room: RoomBuild | null = null;
  private venue: VenueDraw | null = null;
  private picksKey = '';
  private roomHolder = new THREE.Group();
  private lights = new THREE.Group();
  private lightsKey = '';
  private keyLight: THREE.DirectionalLight | null = null;
  private picks = new THREE.Group();
  private fader = new Fader();
  private solids = new Map<string, SolidEntry>();
  private solidsHolder = new THREE.Group();
  private overlays = new THREE.Group();
  private overlayKey = '';
  /** How long the last venue build took, in ms (read by screenshot scripts). */
  venueBuildMs = 0;
  venueFirstBuildMs = 0;

  private saved: {
    toneMapping: THREE.ToneMapping;
    exposure: number;
    shadows: boolean;
    shadowType: THREE.ShadowMapType;
    shadowAuto: boolean;
    env: THREE.Texture | null;
    envIntensity: number;
  };

  constructor(private scene: RoomScene) {
    this.group.name = 'looks';
    this.roomHolder.name = 'looks-room-holder';
    this.lights.name = 'looks-lights';
    this.picks.name = 'looks-picks';
    this.solidsHolder.name = 'looks-solids';
    this.overlays.name = 'looks-overlays';
    this.group.add(this.lights, this.roomHolder, this.picks, this.solidsHolder, this.overlays);
    const r = scene.renderer;
    this.saved = {
      toneMapping: r.toneMapping,
      exposure: r.toneMappingExposure,
      shadows: r.shadowMap.enabled,
      shadowType: r.shadowMap.type,
      shadowAuto: r.shadowMap.autoUpdate,
      env: scene.scene.environment,
      envIntensity: scene.scene.environmentIntensity,
    };
    r.shadowMap.enabled = true;
    // VSM, not PCF: with PCF, a second render nested in the same frame (the Walk inset draws from the
    // scene's onAfterRender) left the floor striped with false shadows. VSM samples a plain texture and
    // stays clean. The map is drawn only when something changes, so orbiting costs no shadow pass.
    r.shadowMap.type = THREE.VSMShadowMap;
    r.shadowMap.autoUpdate = false;
    r.shadowMap.needsUpdate = true;
    this.kit = new Kit(r, () => {
      // An asset landed: rebuild once with it, and light the room with the light map.
      this.kitVersion++;
      if (this.kit.env) {
        scene.scene.environment = this.kit.env;
        scene.scene.environmentIntensity = 0.75;
      }
      if (this.ctx) this.update(this.ctx);
      scene.invalidate();
    });
  }

  update(ctx: LayerCtx): void {
    this.ctx = ctx;
    const { model, ui } = ctx;
    const scan = ui.look === 'scan';
    const r = this.scene.renderer;
    r.toneMapping = scan ? THREE.NoToneMapping : THREE.NeutralToneMapping;
    r.toneMappingExposure = scan ? 1 : 1.08;
    r.shadowMap.needsUpdate = true;

    // ---- the room: rebuilt only when the committed room changes (not on every drag frame) ----
    const base = ctx.baseDesign;
    const look = ctx.venue ? VENUE_LOOKS[ctx.venue.id] : undefined;
    const venue = look ? ctx.venue! : null;
    const boards = base.room.targets
      .filter((t) => t.kind === 'board')
      .map((t) => targetSolid(t, base.room))
      .filter((s): s is Solid => !!s);
    const cams = base.cameras.map((c) => ({ position: { xFt: c.xFt, yFt: c.yFt, zFt: c.zFt } }));
    // A venue is keyed on its id (and the kit, if it uses it) only: nothing in the Design changes the building.
    const roomKey = venue && look
      ? JSON.stringify(look.usesKit ? ['venue', venue.id, this.kitVersion] : ['venue', venue.id])
      : JSON.stringify([model.shell.widthFt, model.shell.depthFt, model.shell.ceilingFt, base.room.keepOut, boards.map((b) => [b.bounds, b.wall]), cams, this.kitVersion]);
    if (roomKey !== this.roomKey) {
      this.roomKey = roomKey;
      clearGroup(this.roomHolder);
      this.room = null;
      this.venue = null;
      if (venue && look) {
        const t0 = performance.now();
        this.venue = look.build(this.kit);
        this.roomHolder.add(this.venue.root);
        this.venueBuildMs = performance.now() - t0;
        this.venueFirstBuildMs ||= this.venueBuildMs;
      } else {
        this.room = buildRoom(model.shell, base, boards, cams, this.kit);
        this.roomHolder.add(this.room.root);
      }
    }
    const picksKey = JSON.stringify([model.shell.widthFt, model.shell.depthFt, model.shell.ceilingFt]);
    if (picksKey !== this.picksKey) {
      this.picksKey = picksKey;
      this.buildPicks(model.shell.widthFt, model.shell.depthFt, model.shell.ceilingFt);
    }
    const lightsKey = JSON.stringify([model.shell.widthFt, model.shell.depthFt, model.shell.ceilingFt, venue?.id ?? null]);
    if (lightsKey !== this.lightsKey) {
      this.lightsKey = lightsKey;
      if (look) {
        clearGroup(this.lights);
        this.keyLight = look.lights(this.lights, model.shell.widthFt, model.shell.depthFt, model.shell.ceilingFt);
      } else this.buildLights(model.shell.widthFt, model.shell.depthFt, model.shell.ceilingFt);
    }
    if (this.keyLight) this.keyLight.shadow.radius = scan ? 6 : 4;
    this.roomHolder.visible = !scan;
    if (this.room) this.room.ceiling.visible = ui.view !== 'overview';
    if (this.venue) {
      for (const o of this.venue.overviewHidden) o.visible = ui.view !== 'overview';
      if (this.venue.sync?.(ctx)) r.shadowMap.needsUpdate = true;
    }

    // ---- furniture, people and hands: each solid rebuilds only when it changes ----
    const env = { solids: model.solids, shell: model.shell, kit: this.kit };
    const seen = new Set<string>();
    for (const s of model.solids) {
      if (s.kind === 'keep-out') continue;
      seen.add(s.id);
      const key = JSON.stringify([s, solidStyle(s, env), this.kitVersion, venue?.id ?? null]);
      const had = this.solids.get(s.id);
      if (had?.key === key) continue;
      if (had) this.dropSolid(s.id);
      this.solids.set(s.id, this.buildEntry(s, key, env, look ?? null));
    }
    for (const id of [...this.solids.keys()]) if (!seen.has(id)) this.dropSolid(id);
    const overlays = overlaysOn(ui);
    for (const [id, e] of this.solids) {
      e.look.visible = !scan && !e.hiddenLook;
      if (e.outline) e.outline.visible = scan && overlays;
      const lit = id === ui.selectedId ? 0.28 : id === ui.hoverId ? 0.14 : 0;
      for (const m of e.mats) m.emissive.setRGB(lit * 0.4, lit * 0.55, lit);
    }

    // ---- Keep-out boxes: an overlay ----
    const kos = model.solids.filter((s) => s.kind === 'keep-out');
    const overlayKey = JSON.stringify([kos, scan]);
    if (overlayKey !== this.overlayKey) {
      this.overlayKey = overlayKey;
      this.buildKeepOuts(kos, scan);
    }
    this.overlays.visible = overlays;
    this.applyWalls();
  }

  /** Overview hides each wall whose outside faces the eye, so the room reads like a cut-away model. The walls fade. */
  frame(dt: number): boolean | void {
    const changed = this.applyWalls();
    const fade = this.fader.step(dt);
    if (changed || fade.shadows) this.scene.renderer.shadowMap.needsUpdate = true;
    if (changed || fade.moving || fade.shadows) this.scene.invalidate();
    return fade.moving;
  }

  private applyWalls(): boolean {
    if (this.venue && this.ctx) return this.venue.cutaway(fromThree(this.scene.camera.position), this.ctx.ui.view === 'overview', this.fader);
    if (!this.room || !this.ctx) return false;
    const { widthFt: W, depthFt: D } = this.ctx.model.shell;
    return cutWalls(this.room.walls, fromThree(this.scene.camera.position), W, D, this.ctx.ui.view === 'overview', this.fader);
  }

  private buildEntry(s: Solid, key: string, env: Parameters<typeof buildSolid>[1], venue: VenueLook | null): SolidEntry {
    const group = new THREE.Group();
    group.name = `target:${s.id}`;
    // In a venue, a person standing on a raised floor (the hall's stage) is drawn on it: same head height, shorter legs.
    const centre = { xFt: s.bounds.xFt + s.bounds.widthFt / 2, yFt: s.bounds.yFt + s.bounds.depthFt / 2 };
    const lift = venue?.standAt && s.kind === 'person' && s.bounds.zFt < 0.3 ? venue.standAt(centre) : 0;
    const drawn = lift > 0 ? { ...s, bounds: { ...s.bounds, heightFt: s.bounds.heightFt - lift } } : s;
    const look = buildSolid(drawn, env);
    const tag = { kind: 'target', id: s.id };
    const mats: THREE.MeshStandardMaterial[] = [];
    look.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.userData.pick = tag;
      const list = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of list) {
        const std = mat as THREE.MeshStandardMaterial;
        if (std.emissive && mat.userData.tint !== false && o.userData.tint !== false && !mats.includes(std)) mats.push(std);
      }
    });
    // A soft contact shadow under things that stand on the floor.
    if (s.kind !== 'board' && s.kind !== 'hand' && s.bounds.zFt < 0.3) {
      const b = s.bounds;
      const tex = this.kit.drawnTexture('soft-shadow', 128, 128, drawSoftShadow);
      const open = s.kind === 'table' || s.kind === 'person';
      const blob = new THREE.Mesh(
        new THREE.PlaneGeometry(b.widthFt / 0.56 + 0.3, b.depthFt / 0.56 + 0.3),
        new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: open ? 0.3 : 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
      );
      blob.rotation.x = -Math.PI / 2;
      blob.position.set(...toThree({ xFt: b.xFt + b.widthFt / 2, yFt: b.yFt + b.depthFt / 2, zFt: 0.015 }));
      blob.userData.tint = false;
      look.add(blob);
    }
    look.position.y += lift;
    group.add(look);
    // Invisible copies of the model's own parts: exact pick targets in every look.
    const hidden = new THREE.MeshBasicMaterial({ visible: false });
    for (const p of s.parts) {
      const m = partMesh(p, hidden);
      m.userData.pick = tag;
      group.add(m);
    }
    // In the Scan look, an outline of the solid's box (an overlay).
    const b = s.bounds;
    const outline = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(...sizeToThree({ xFt: b.widthFt, yFt: b.depthFt, zFt: b.heightFt }))),
      new THREE.LineBasicMaterial({ color: 0xe6e8ec }),
    );
    outline.position.set(...toThree({ xFt: b.xFt + b.widthFt / 2, yFt: b.yFt + b.depthFt / 2, zFt: b.zFt + b.heightFt / 2 }));
    group.add(outline);
    this.solidsHolder.add(group);
    // A venue draws its own screens, so the plain room's board slabs are not drawn (they stay pickable).
    return { key, group, look, outline, mats, hiddenLook: !!venue && s.kind === 'board' };
  }

  private dropSolid(id: string): void {
    const e = this.solids.get(id);
    if (!e) return;
    this.solidsHolder.remove(e.group);
    disposeTree(e.group);
    this.solids.delete(id);
  }

  private buildKeepOuts(kos: Solid[], scan: boolean): void {
    clearGroup(this.overlays);
    const color = STATUS_COLOR.fail;
    for (const s of kos) {
      const g = new THREE.Group();
      g.name = `keep-out:${s.id}`;
      if (!scan) {
        // Pulled toward the eye in depth, so its bottom face never fights the floor it sits on.
        const mat = new THREE.MeshStandardMaterial({ color, transparent: true, opacity: s.status === 'fail' ? 0.4 : 0.14, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
        for (const p of s.parts) {
          const m = partMesh(p, mat);
          m.userData.pick = { kind: 'keep-out', id: s.id };
          g.add(m);
        }
      }
      for (const p of s.parts) {
        if (p.shape !== 'box') continue;
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(...sizeToThree(p.size))), new THREE.LineBasicMaterial({ color }));
        edges.position.set(...toThree(p.center));
        g.add(edges);
      }
      this.overlays.add(g);
    }
  }

  /** Invisible floor and walls that stay pickable in every look. Each faces into the room, so from outside a ray passes through. */
  private buildPicks(W: number, D: number, C: number): void {
    clearGroup(this.picks);
    const hidden = new THREE.MeshBasicMaterial({ visible: false });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), hidden);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(...toThree({ xFt: W / 2, yFt: D / 2, zFt: 0 }));
    floor.userData.pick = { kind: 'floor', id: 'floor' };
    floor.name = 'floor-pick';
    this.picks.add(floor);
    const walls: { id: Wall; c: [number, number, number]; w: number; rotY: number }[] = [
      { id: 'front', c: toThree({ xFt: W / 2, yFt: 0, zFt: C / 2 }), w: W, rotY: 0 },
      { id: 'rear', c: toThree({ xFt: W / 2, yFt: D, zFt: C / 2 }), w: W, rotY: Math.PI },
      { id: 'left', c: toThree({ xFt: 0, yFt: D / 2, zFt: C / 2 }), w: D, rotY: Math.PI / 2 },
      { id: 'right', c: toThree({ xFt: W, yFt: D / 2, zFt: C / 2 }), w: D, rotY: -Math.PI / 2 },
    ];
    for (const w of walls) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w.w, C), hidden);
      m.position.set(...w.c);
      m.rotation.y = w.rotY;
      m.userData.pick = { kind: 'wall', id: w.id };
      m.name = `wall-pick-${w.id}`;
      this.picks.add(m);
    }
  }

  /** One soft shadow-casting light from above, plus a few point lights under the panels. The light map fills the rest. */
  private buildLights(W: number, D: number, C: number): void {
    clearGroup(this.lights);
    const center = toThree({ xFt: W / 2, yFt: D / 2, zFt: 0 });
    const key = new THREE.DirectionalLight(0xffffff, 1.4);
    key.position.set(...toThree({ xFt: W / 2 + 3, yFt: D / 2 + 4, zFt: C + 16 }));
    key.target.position.set(...center);
    key.castShadow = true;
    const half = Math.max(W, D) * 0.62 + 2;
    const cam = key.shadow.camera;
    cam.left = -half;
    cam.right = half;
    cam.top = half;
    cam.bottom = -half;
    cam.near = 1;
    cam.far = C + 40;
    key.shadow.mapSize.set(2048, 2048);
    this.keyLight = key;
    key.shadow.blurSamples = 12;
    key.shadow.bias = -0.0002;
    this.lights.add(key, key.target);
    for (const p of lightPoints(W, D)) {
      const l = new THREE.PointLight(0xfdfcf9, 26, 0, 2);
      l.position.set(...toThree({ ...p, zFt: C - 0.8 }));
      this.lights.add(l);
    }
    const fill = new THREE.HemisphereLight(0xf2f4f8, 0x6b665e, 0.35);
    this.lights.add(fill);
  }

  dispose(): void {
    const r = this.scene.renderer;
    r.toneMapping = this.saved.toneMapping;
    r.toneMappingExposure = this.saved.exposure;
    r.shadowMap.enabled = this.saved.shadows;
    r.shadowMap.type = this.saved.shadowType;
    r.shadowMap.autoUpdate = this.saved.shadowAuto;
    this.scene.scene.environment = this.saved.env;
    this.scene.scene.environmentIntensity = this.saved.envIntensity;
    for (const id of [...this.solids.keys()]) this.dropSolid(id);
    clearGroup(this.group);
    this.kit.dispose();
  }
}

const def: LayerDef = {
  id: 'looks',
  order: 5,
  replaces: ['shell', 'solids'],
  create: (room) => new LooksLayer(room),
  // With a venue the note is the venue's own (Room3D already shows it, so it appears once).
  notes: (ctx) => (ctx.ui.look !== 'model' ? [] : ctx.venue ? [ctx.venue.note] : [MODEL_NOTE]),
};
export default def;
