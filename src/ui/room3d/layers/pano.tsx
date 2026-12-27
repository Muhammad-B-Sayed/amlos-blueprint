// The 360 photos look: with Room3D's `panos`, the Scan look shows a real 360 photo around the eye at
// each photo spot. Walk stands exactly on a spot (drag to look, the wheel zooms, a click on a ring or
// the up arrow jumps to another spot with a short cross-fade). Overview shows the room outline, the
// overlays and the spot rings on a plain ground. Camera view shows the nearest spot's photo with a
// plain note that the framing is approximate. Cameras, cones, crop windows and labels come from the
// other layers, drawn on top of the photo.
//
// The photo is drawn on a box a little bigger than the room, back faces only, before everything else,
// with no depth write. Each pixel looks up its direction from the photo's own spot, so from that spot
// the box is the same as a sphere around the eye, and from a camera nearby the walls still land where
// the Design has them. The mesh sits on its own three.js layer (1): only the main camera draws it, so
// the Walk inset and pointer picks never see it.
//
// Line-up helper: with ?panoTune=1 in the address, [ and ] turn the photo, A D W S R F move the spot
// (Shift for four times the step), the room box is drawn over the photo and a small box prints the
// values to paste into the fixture. Without the flag the keys do nothing.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { useEffect, useReducer, useState } from 'react';
import type { PointFt, Vec3 } from '../../../optics';
import type { Layer, LayerCtx, LayerDef, LayerPanelProps, PanoSpot, PointerReply, RoomPointer, RoomScene, UiState } from '../RoomScene';
import { clearGroup, disposeTree } from '../RoomScene';
import { toThree } from '../coords';
import { headingRad, headingTarget, nearestPhotoNote, nearestSpot, nudgeSpot, ON_SPOT_FT, photoBox, spotAhead, spotSource, tuneOn, wheelFov } from '../pano';
import type { RoomModel } from '../types';
import { viewCamera } from './views';
import './pano.css';

/** The three.js layer only the main camera draws. */
const PHOTO_LAYER = 1;
/** Cross-fade and fade-in time, seconds. */
const FADE_S = 0.3;
/** The Walk field of view on arrival, degrees. */
const ARRIVE_FOV = 62;
/** In Walk the photo shows once the eye is this close to its spot, feet (it is hidden while the eye flies in). */
const SHOW_NEAR_FT = 1.2;

const COLOR = { ring: 0xffffff, hot: 0x9dbcff, outline: 0x6b7380, tune: 0x5fd0ff, ground: 0x191c21 };

/** The 360 photos look is on: photos given, Scan look, and no splat scan loaded or imported. */
export function panoActive(ctx: Pick<LayerCtx, 'panos' | 'ui'>): boolean {
  return !!ctx.panos && ctx.panos.spots.length > 0 && ctx.ui.look === 'scan' && !ctx.ui.scan;
}

/** A photo URL must come from our own public folder: a same-origin path, never another site. */
export function ownUrl(url: string): boolean {
  return url.startsWith('/') && !url.startsWith('//') && !/^\/[^/]*:/.test(url);
}

/** Where Walk looks on arrival: the first crop window's middle, else along the photo's heading. */
function arrivalTarget(model: RoomModel, spot: PanoSpot): PointFt {
  const c = model.crops[0];
  if (!c) return headingTarget(spot);
  const m = c.corners.reduce((a, p) => ({ xFt: a.xFt + p.xFt / 4, yFt: a.yFt + p.yFt / 4, zFt: a.zFt + p.zFt / 4 }), { xFt: 0, yFt: 0, zFt: 0 });
  return { ...m, zFt: Math.min(m.zFt, spot.eye.zFt + 1) };
}

// ---------- the photo shader ----------

const VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

// The same sums as dirToPanoUv in pano.ts. three.js axes are [x, z, y] of the Design, so the plan
// angle is atan(w.z, w.x) and the height is w.y. The derivatives are taken on whichever of two
// wrappings of u is smooth here, so the mipmap level does not jump at the picture's seam.
const FRAG = /* glsl */ `
uniform sampler2D uCur;
uniform sampler2D uPrev;
uniform vec3 uCurOrigin;
uniform vec3 uPrevOrigin;
uniform float uCurHead;
uniform float uPrevHead;
uniform float uMix;
uniform float uAlpha;
varying vec3 vWorld;
const float PI = 3.141592653589793;

vec3 pano(sampler2D tex, vec3 origin, float head) {
  vec3 w = normalize(vWorld - origin);
  float u = (atan(w.z, w.x) - head) / (2.0 * PI) + 0.5;
  float v = 0.5 - asin(clamp(w.y, -1.0, 1.0)) / PI;
  float ua = fract(u);
  float ub = fract(u + 0.5) - 0.5;
  float dxa = dFdx(ua), dxb = dFdx(ub), dya = dFdy(ua), dyb = dFdy(ub);
  vec2 dx = vec2(abs(dxa) < abs(dxb) ? dxa : dxb, dFdx(v));
  vec2 dy = vec2(abs(dya) < abs(dyb) ? dya : dyb, dFdy(v));
  return textureGrad(tex, vec2(ua, v), dx, dy).rgb;
}

void main() {
  vec3 col = pano(uCur, uCurOrigin, uCurHead);
  if (uMix < 1.0) col = mix(pano(uPrev, uPrevOrigin, uPrevHead), col, uMix);
  gl_FragColor = vec4(col, uAlpha);
  #include <colorspace_fragment>
}
`;

type Photo = { id: string; tex: THREE.Texture; spot: PanoSpot };

function photoMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uCur: { value: null },
      uPrev: { value: null },
      uCurOrigin: { value: new THREE.Vector3() },
      uPrevOrigin: { value: new THREE.Vector3() },
      uCurHead: { value: 0 },
      uPrevHead: { value: 0 },
      uMix: { value: 1 },
      uAlpha: { value: 0 },
    },
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    // Opaque pass (drawn first, by renderOrder) but blended, so it can fade in over the ground.
    transparent: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    toneMapped: false,
  });
}

// ---------- the layer ----------

type WalkLike = { at: PointFt | null; standingOn: string | null };

export class PanoLayer implements Layer {
  readonly id = 'pano';
  readonly group = new THREE.Group();
  private readonly room: RoomScene;
  private ctx: LayerCtx | null = null;
  private disposed = false;
  readonly tune = typeof window !== 'undefined' && tuneOn(window.location.search);

  // Drawing.
  private photoMesh: THREE.Mesh<THREE.BoxGeometry, THREE.ShaderMaterial>;
  private boxKey = '';
  private ground = new THREE.Group();
  private groundKey = '';
  private rings = new THREE.Group();
  private ringKey = '';
  private tuneLines = new THREE.Group();
  private tuneKey = '';

  // Photos: at most two textures (the shown one and, during a cross-fade, the one before).
  private textures = new Map<string, THREE.Texture>();
  private loading = new Set<string>();
  /** Photos that failed to load: not asked for again until the person picks that spot. */
  private failed = new Set<string>();
  private cur: Photo | null = null;
  private prev: Photo | null = null;
  private mix = 1;
  private alpha = 0;
  error: string | null = null;

  /** The photo spot Walk stands on (or will once its photo loads). */
  currentId: string | null = null;
  /** The spot the eye is placed at, in Walk. */
  private eyeSpotId: string | null = null;
  /** A jump waiting for its photo. */
  private pendingJump: string | null = null;
  private lastView: UiState['view'] | null = null;
  private lastReset = -1;
  private lastOn: boolean | null = null;
  private lastDesignId = '';
  private hotId: string | null = null;
  /** Spots moved with the line-up helper, by id. Display only, never saved. */
  private tuned = new Map<string, PanoSpot>();
  private shellEl: HTMLElement | null = null;

  // Panel feed.
  private listeners = new Set<() => void>();
  version = 0;

  private readonly onKeyDown = (e: KeyboardEvent) => this.handleKey(e);
  private readonly onWheel = (e: WheelEvent) => this.handleWheel(e);

  constructor(room: RoomScene) {
    this.room = room;
    this.group.name = 'pano';
    this.photoMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), photoMaterial());
    this.photoMesh.name = 'pano:photo';
    this.photoMesh.renderOrder = -1000;
    this.photoMesh.frustumCulled = false;
    this.photoMesh.layers.set(PHOTO_LAYER);
    this.photoMesh.visible = false;
    this.ground.name = 'pano:ground';
    this.rings.name = 'pano:spots';
    this.tuneLines.name = 'pano:tune';
    this.group.add(this.photoMesh, this.ground, this.rings, this.tuneLines);
    this.group.visible = false;
    room.camera.layers.enable(PHOTO_LAYER);
    // Capture phase on window, so the up and down arrows reach this layer before Walk steps with them.
    window.addEventListener('keydown', this.onKeyDown, true);
    room.container.addEventListener('wheel', this.onWheel, { passive: false });
  }

  // ---------- spots ----------

  spots(): PanoSpot[] {
    return (this.ctx?.panos?.spots ?? []).map((s) => this.tuned.get(s.id) ?? s);
  }

  spot(id: string | null): PanoSpot | undefined {
    return id ? this.spots().find((s) => s.id === id) : undefined;
  }

  /** The current spot, as the line-up helper has it. */
  currentSpot(): PanoSpot | undefined {
    return this.spot(this.currentId);
  }

  // ---------- context ----------

  update(ctx: LayerCtx): void {
    this.ctx = ctx;
    const on = panoActive(ctx);
    this.markShell(on);
    if (ctx.design.id !== this.lastDesignId || (ctx.panos && !this.spot(this.currentId))) {
      this.lastDesignId = ctx.design.id;
      this.failed.clear();
      this.currentId = ctx.panos?.spots[0]?.id ?? null;
      this.eyeSpotId = null;
      this.tuned.clear();
    }
    const view = ctx.ui.view;
    const viewChanged = view !== this.lastView;
    const reset = !viewChanged && ctx.ui.resetTick !== this.lastReset && this.lastView !== null;
    this.lastView = view;
    this.lastReset = ctx.ui.resetTick;
    const wasOn = this.lastOn;
    this.lastOn = on;
    this.group.visible = on;
    if (!on) {
      this.photoMesh.visible = false;
      this.eyeSpotId = null;
      this.pendingJump = null;
      this.room.setCursor(null);
      this.notify();
      return;
    }
    this.buildBox(ctx);
    this.buildGround(ctx);
    this.buildRings(ctx);
    this.buildTuneLines(ctx);

    if (view === 'walk') {
      if (ctx.panos?.generated && (viewChanged || reset || !wasOn)) {
        const spot = this.currentSpot();
        if (spot) this.placeEye(spot, 'arrive');
      } else if (!viewChanged && !reset && this.eyeSpotId === null && wasOn === false) {
        // The look was switched while already walking: take the photo nearest the eye and keep the way you look,
        // so the drawn room and the real one show the same view one after the other.
        const near = nearestSpot(this.spots(), this.room.currentPose().eye);
        if (near) {
          this.currentId = near.spot.id;
          this.placeEye(near.spot, 'jump');
        }
      } else {
        const spot = this.currentSpot();
        // Walk has just put the eye somewhere of its own (on opening, on reset): stand on the photo spot.
        if (spot && (viewChanged || reset || this.eyeSpotId === null)) this.placeEye(spot, 'arrive', viewChanged);
      }
    } else {
      this.eyeSpotId = null;
      this.pendingJump = null;
    }
    this.syncPhoto();
    this.notify();
  }

  /** The Room3D root gets data-pano while this look is on, so pano.css can hide Walk's own spot bar and height card. */
  private markShell(on: boolean): void {
    const el = (this.shellEl ??= this.room.container.closest('.r3') as HTMLElement | null);
    if (!el) return;
    if (on) el.setAttribute('data-pano', '');
    else el.removeAttribute('data-pano');
  }

  // ---------- the eye ----------

  /**
   * Puts the eye on a spot. 'arrive' faces the first crop window (flying in when animate is true);
   * 'jump' keeps the way you look and moves at once, as a photo only looks right from its own spot.
   */
  private placeEye(spot: PanoSpot, how: 'arrive' | 'jump', animate = false): void {
    const ctx = this.ctx;
    if (!ctx) return;
    let target: PointFt;
    let fovDeg = this.room.camera.fov;
    if (ctx.panos?.generated) {
      // Each illustration faces its own subject. Orient the viewer toward it on arrival.
      target = headingTarget(spot);
      target.zFt += 0.16;
      fovDeg = 82;
    } else if (how === 'arrive') {
      target = arrivalTarget(ctx.model, spot);
      fovDeg = ARRIVE_FOV;
    } else {
      const { eye, target: t } = this.room.currentPose();
      const d: Vec3 = [t.xFt - eye.xFt, t.yFt - eye.yFt, t.zFt - eye.zFt];
      const l = Math.hypot(...d) || 1;
      target = { xFt: spot.eye.xFt + d[0] / l, yFt: spot.eye.yFt + d[1] / l, zFt: spot.eye.zFt + d[2] / l };
    }
    this.eyeSpotId = spot.id;
    void this.room.flyTo({ eye: spot.eye, target, fovDeg, letterbox: null, controls: 'look' }, animate);
    // Keep Walk's own idea of where you stand in step, so its floor plan and turns start from here.
    const walk = this.room.getLayer('walk') as unknown as WalkLike | undefined;
    if (walk && 'at' in walk) {
      walk.at = { ...spot.eye };
      walk.standingOn = null;
    }
    this.room.invalidate();
  }

  /** Go to another photo spot: in Walk the eye jumps there with a cross-fade once its photo is in. */
  goTo(id: string): void {
    const ctx = this.ctx;
    if (!ctx || !this.spot(id)) return;
    this.failed.delete(id); // picking a spot is a fresh try
    if (ctx.ui.view !== 'walk') {
      this.currentId = id;
      this.eyeSpotId = null;
      ctx.act.setUi({ view: 'walk', hoverId: null });
      this.notify();
      return;
    }
    if (id === this.eyeSpotId && !this.pendingJump) return;
    this.pendingJump = id;
    this.syncPhoto();
    this.notify();
  }

  // ---------- photos ----------

  /** The spot whose photo should be on screen now, or null. */
  private wantedPhoto(): string | null {
    const ctx = this.ctx;
    if (!ctx || !panoActive(ctx)) return null;
    if (ctx.ui.view === 'walk') return this.pendingJump ?? this.currentId;
    if (ctx.ui.view === 'camera') {
      const cam = viewCamera(ctx.model, ctx.ui.cameraId);
      return cam ? (nearestSpot(this.spots(), cam.position)?.spot.id ?? null) : null;
    }
    return null;
  }

  private syncPhoto(): void {
    const want = this.wantedPhoto();
    if (!want) return;
    const tex = this.textures.get(want);
    if (!tex) {
      void this.load(want);
      return;
    }
    const spot = this.spot(want)!;
    let outgoing: PanoSpot | undefined;
    if (this.pendingJump === want && this.ctx?.ui.view === 'walk') {
      if (this.ctx.panos?.generated && this.cur) {
        // The illustrations face opposite directions. Keep the outgoing image
        // centred on the new eye during the fade so it doesn't stretch across the room.
        const { eye, target } = this.room.currentPose();
        const yaw = Math.atan2(target.yFt - eye.yFt, target.xFt - eye.xFt) * 180 / Math.PI;
        outgoing = { ...this.cur.spot, eye: spot.eye, headingDeg: spot.headingDeg + this.cur.spot.headingDeg - yaw };
      }
      this.pendingJump = null;
      this.currentId = want;
      this.placeEye(spot, 'jump');
    }
    if (this.cur?.id === want) {
      this.cur.spot = spot;
      this.setUniforms();
      return;
    }
    // A new photo: cross-fade from the one on screen, or fade in from the plain ground.
    const shown = this.cur && this.alpha > 0.01 && this.photoMesh.visible;
    // Going back to the photo we were fading from: it becomes the current one again, so it must not be freed.
    if (this.prev && this.prev.id !== this.cur?.id && this.prev.id !== want) this.free(this.prev.id);
    this.prev = shown ? this.cur : null;
    if (this.prev && outgoing) this.prev = { ...this.prev, spot: outgoing };
    if (!shown && this.cur) this.free(this.cur.id);
    this.cur = { id: want, tex, spot };
    this.mix = this.prev ? 0 : 1;
    if (!this.prev) this.alpha = 0;
    this.setUniforms();
    this.room.invalidate();
  }

  private setUniforms(): void {
    const u = this.photoMesh.material.uniforms;
    const put = (p: Photo, which: 'Cur' | 'Prev') => {
      u[`u${which}`].value = p.tex;
      (u[`u${which}Origin`].value as THREE.Vector3).set(...toThree(p.spot.eye));
      u[`u${which}Head`].value = headingRad(p.spot.headingDeg);
    };
    u.uMix.value = this.mix;
    u.uAlpha.value = this.alpha;
    if (!this.cur) return;
    put(this.cur, 'Cur');
    put(this.prev ?? this.cur, 'Prev');
  }

  private async load(id: string): Promise<void> {
    if (this.loading.has(id) || this.textures.has(id) || this.failed.has(id)) return;
    const spot = this.spot(id);
    if (!spot) return;
    if (!ownUrl(spot.url)) {
      this.error = 'This panorama is unavailable.';
      this.notify();
      return;
    }
    this.loading.add(id);
    this.error = null;
    this.notify();
    try {
      const res = await fetch(spot.url, { mode: 'same-origin', redirect: 'error' }); // never another site, even by a redirect
      if (!res.ok) throw new Error(String(res.status));
      const bitmap = await createImageBitmap(await res.blob());
      if (this.disposed) {
        bitmap.close();
        return;
      }
      if (this.wantedPhoto() !== id) {
        // Another spot was picked while this one loaded: never upload it.
        bitmap.close();
      } else {
        if (this.prev && this.cur && this.prev.id !== this.cur.id) {
          // A third photo arriving in the middle of a fade: end the fade first, so the GPU never holds three.
          this.free(this.prev.id);
          this.mix = 1;
          this.setUniforms();
        }
        const tex = new THREE.Texture(bitmap as unknown as HTMLImageElement);
        tex.flipY = false; // row 0 is the top of the picture, as v = 0 in the shader
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.anisotropy = this.room.renderer.capabilities.getMaxAnisotropy();
        tex.needsUpdate = true;
        // Upload now (with its mipmaps), then let the decoded picture go: the GPU copy is all we draw.
        this.room.renderer.initTexture(tex);
        bitmap.close();
        this.textures.set(id, tex);
      }
    } catch {
      this.failed.add(id);
      if (!this.disposed) this.error = 'Could not load this panorama. Pick a spot to retry.';
    } finally {
      this.loading.delete(id);
    }
    if (this.disposed) return;
    // Keep at most two: drop anything that is neither on screen nor wanted.
    const keep = new Set([this.cur?.id, this.prev?.id, this.wantedPhoto()]);
    for (const k of [...this.textures.keys()]) if (!keep.has(k)) this.free(k);
    this.syncPhoto();
    this.notify();
    this.room.invalidate();
  }

  private free(id: string): void {
    const tex = this.textures.get(id);
    if (!tex) return;
    this.textures.delete(id);
    tex.dispose();
    if (this.prev?.id === id) this.prev = null;
    if (this.cur?.id === id) this.cur = null;
  }

  get busy(): boolean {
    return this.loading.size > 0;
  }

  // ---------- per frame ----------

  frame(dt: number, ctx: LayerCtx): boolean {
    if (!panoActive(ctx)) return false;
    const view = ctx.ui.view;
    let moving = false;

    // Walk: the eye may only stand on a photo spot. Anything that moved it off (Walk's floor plan,
    // its keys, the eye height) brings it to the photo spot nearest to where it was going.
    if (view === 'walk' && this.eyeSpotId && !this.room.dragging) {
      const at = this.spot(this.eyeSpotId);
      const end = this.room.currentPose().eye;
      if (at && Math.hypot(end.xFt - at.eye.xFt, end.yFt - at.eye.yFt, end.zFt - at.eye.zFt) > ON_SPOT_FT * 2) {
        const near = nearestSpot(this.spots(), end);
        if (near && near.spot.id !== this.eyeSpotId) this.goTo(near.spot.id);
        else this.placeEye(at, 'jump');
      }
    }

    // Show the photo in Walk once the eye is on its spot, and in Camera view.
    let show = false;
    if (this.cur && (view === 'walk' || view === 'camera')) {
      if (view === 'camera') show = true;
      else {
        const p = this.room.camera.position;
        const [x, y, z] = toThree(this.cur.spot.eye);
        show = Math.hypot(p.x - x, p.y - y, p.z - z) < SHOW_NEAR_FT;
      }
    }
    const step = dt / FADE_S;
    const alphaTo = show ? 1 : 0;
    if (this.alpha !== alphaTo) {
      this.alpha = show ? Math.min(1, this.alpha + step) : 0;
      moving = true;
    }
    if (this.mix < 1) {
      this.mix = Math.min(1, this.mix + step);
      if (this.mix >= 1 && this.prev) {
        const old = this.prev;
        this.prev = null;
        if (old.id !== this.cur?.id) this.free(old.id);
      }
      moving = true;
    }
    const visible = this.alpha > 0.001 && !!this.cur;
    if (this.photoMesh.visible !== visible) {
      this.photoMesh.visible = visible;
      this.ground.visible = !visible || view === 'overview';
      moving = true;
    }
    if (moving) this.setUniforms();
    return moving;
  }

  // ---------- building ----------

  private buildBox(ctx: LayerCtx): void {
    const s = ctx.model.shell;
    const pts = [...this.spots().map((p) => p.eye), ...ctx.model.cameras.map((c) => c.position)];
    const b = photoBox(s, pts, 1);
    const key = JSON.stringify(b);
    if (key === this.boxKey) return;
    this.boxKey = key;
    const size = { xFt: b.max.xFt - b.min.xFt, yFt: b.max.yFt - b.min.yFt, zFt: b.max.zFt - b.min.zFt };
    this.photoMesh.geometry.dispose();
    this.photoMesh.geometry = new THREE.BoxGeometry(size.xFt, size.zFt, size.yFt);
    this.photoMesh.position.set(...toThree({ xFt: (b.min.xFt + b.max.xFt) / 2, yFt: (b.min.yFt + b.max.yFt) / 2, zFt: (b.min.zFt + b.max.zFt) / 2 }));
  }

  /** The plain ground and the room's outline: what Overview shows instead of a photo from above. */
  private buildGround(ctx: LayerCtx): void {
    const { widthFt: W, depthFt: D, ceilingFt: H } = ctx.model.shell;
    const key = JSON.stringify([W, D, H]);
    if (key === this.groundKey) return;
    this.groundKey = key;
    clearGroup(this.ground);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshBasicMaterial({ color: COLOR.ground, depthWrite: false }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(...toThree({ xFt: W / 2, yFt: D / 2, zFt: -0.01 }));
    floor.renderOrder = -900;
    this.ground.add(floor);
    this.ground.add(boxLines(W, D, H, COLOR.outline, false));
  }

  private buildTuneLines(ctx: LayerCtx): void {
    const on = this.tune && ctx.ui.view === 'walk';
    const { widthFt: W, depthFt: D, ceilingFt: H } = ctx.model.shell;
    const key = on ? JSON.stringify([W, D, H]) : '';
    if (key === this.tuneKey) return;
    this.tuneKey = key;
    clearGroup(this.tuneLines);
    if (on) this.tuneLines.add(boxLines(W, D, H, COLOR.tune, true));
  }

  private buildRings(ctx: LayerCtx): void {
    const view = ctx.ui.view;
    const spots = this.spots();
    const shown = view === 'camera' || ctx.panos?.generated ? [] : spots.filter((s) => !(view === 'walk' && s.id === (this.pendingJump ?? this.currentId)));
    const key = JSON.stringify([view, shown.map((s) => [s.id, s.label, s.eye.xFt, s.eye.yFt]), this.hotId]);
    if (key === this.ringKey) return;
    this.ringKey = key;
    clearGroup(this.rings);
    for (const s of shown) {
      const g = new THREE.Group();
      g.name = `pano:spot:${s.id}`;
      g.position.set(...toThree({ xFt: s.eye.xFt, yFt: s.eye.yFt, zFt: 0.03 }));
      const color = s.id === this.hotId ? COLOR.hot : COLOR.ring;
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.55, 0.78, 48),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide }),
      );
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.16, 24), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide }));
      // A wider disc you cannot see, so the ring is easy to hit.
      const hit = new THREE.Mesh(new THREE.CircleGeometry(1.1, 24), new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }));
      hit.userData.pick = { kind: 'pano-spot', id: s.id };
      for (const m of [ring, dot, hit]) {
        m.rotation.x = -Math.PI / 2;
        m.renderOrder = 8;
        g.add(m);
      }
      const el = document.createElement('div');
      el.className = 'r3p-spot-label';
      el.textContent = s.label;
      const label = new CSS2DObject(el);
      label.position.set(0, 0.2, 0);
      label.center.set(0.5, -0.6);
      g.add(label);
      this.rings.add(g);
    }
  }

  // ---------- input ----------

  pointer(e: RoomPointer, ctx: LayerCtx): PointerReply {
    if (!panoActive(ctx) || ctx.ui.view === 'camera') return;
    const hit = e.pick();
    const ring = hit?.kind === 'pano-spot' ? hit.id : null;
    if (e.type === 'hover') {
      if (ring !== this.hotId) {
        this.hotId = ring;
        this.buildRings(ctx);
        this.room.invalidate();
      }
      if (ring) {
        this.room.setCursor('pointer');
        return 'handled';
      }
      // In Walk the floor is a photo: no landing ring from Walk, unless the pointer is on a camera or target.
      if (ctx.ui.view === 'walk' && !(hit && (hit.kind === 'camera' || hit.kind === 'target'))) {
        this.room.setCursor(null);
        return 'handled';
      }
      return;
    }
    if (e.type !== 'click' || e.button !== 0) return;
    if (ring) {
      this.goTo(ring);
      return 'handled';
    }
    if (ctx.ui.view !== 'walk') return;
    // A floor click in Walk goes to the photo spot nearest to where you clicked, never in between.
    if (hit && (hit.kind === 'camera' || hit.kind === 'target' || hit.kind === 'keep-out')) return;
    const p = e.ray.dir[2] < -1e-3 ? e.hitPlane(0) : null;
    if (p) {
      const near = nearestSpot(this.spots(), p);
      if (near && near.spot.id !== this.currentId) this.goTo(near.spot.id);
    }
    return 'handled';
  }

  private handleKey(e: KeyboardEvent): void {
    const ctx = this.ctx;
    if (!ctx || !panoActive(ctx) || ctx.ui.view !== 'walk' || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target as HTMLElement | null;
    if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
    if (!this.room.container.isConnected || this.room.container.offsetParent === null) return;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      // Up goes to the next photo spot ahead, down to the one behind. Walk never steps off a spot.
      e.preventDefault();
      const { eye, target } = this.room.currentPose();
      const s = e.key === 'ArrowUp' ? 1 : -1;
      const next = this.currentId ? spotAhead(this.spots(), this.currentId, [s * (target.xFt - eye.xFt), s * (target.yFt - eye.yFt), 0]) : null;
      if (next) this.goTo(next.id);
      return;
    }
    if (!this.tune) return;
    const spot = this.currentSpot();
    const moved = spot && nudgeSpot(spot, e.key, e.shiftKey);
    if (!spot || !moved) return;
    e.preventDefault();
    this.tuned.set(spot.id, moved);
    this.ringKey = '';
    this.buildBox(ctx);
    this.buildRings(ctx);
    if (this.cur?.id === spot.id) this.cur.spot = moved;
    this.setUniforms();
    this.placeEye(moved, 'jump');
    this.notify();
  }

  private handleWheel(e: WheelEvent): void {
    const ctx = this.ctx;
    if (!ctx || !panoActive(ctx) || ctx.ui.view !== 'walk') return;
    e.preventDefault();
    const cam = this.room.camera;
    cam.fov = wheelFov(cam.fov, e.deltaY);
    cam.updateProjectionMatrix();
    this.room.invalidate();
  }

  // ---------- panel feed ----------

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };

  private notify(): void {
    this.version++;
    for (const fn of this.listeners) fn();
  }

  dispose(): void {
    this.disposed = true;
    window.removeEventListener('keydown', this.onKeyDown, true);
    this.room.container.removeEventListener('wheel', this.onWheel);
    this.room.camera.layers.disable(PHOTO_LAYER);
    this.markShell(false);
    for (const id of [...this.textures.keys()]) this.free(id);
    this.cur = null;
    this.prev = null;
    this.listeners.clear();
    disposeTree(this.photoMesh);
    clearGroup(this.ground);
    clearGroup(this.rings);
    clearGroup(this.tuneLines);
    clearGroup(this.group);
  }
}

/** The room box as lines: floor, ceiling and the four corners. `over` draws on top of everything (the line-up helper). */
function boxLines(W: number, D: number, H: number, color: number, over: boolean): THREE.LineSegments {
  const at = (x: number, y: number, z: number) => toThree({ xFt: x, yFt: y, zFt: z });
  const loop = (z: number) => [at(0, 0, z), at(W, 0, z), at(W, 0, z), at(W, D, z), at(W, D, z), at(0, D, z), at(0, D, z), at(0, 0, z)];
  const posts = [at(0, 0, 0), at(0, 0, H), at(W, 0, 0), at(W, 0, H), at(W, D, 0), at(W, D, H), at(0, D, 0), at(0, D, H)];
  const pts = [...loop(0), ...loop(H), ...posts].flat();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color, depthTest: !over, transparent: over, opacity: over ? 0.9 : 1 }));
  lines.renderOrder = over ? 20 : -800;
  return lines;
}

// ---------- panel ----------

function useLayer(room: RoomScene | null): PanoLayer | undefined {
  const layer = room?.getLayer<PanoLayer>('pano');
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => (layer ? layer.subscribe(bump) : undefined), [layer]);
  return layer;
}

function TuneBox({ layer }: { layer: PanoLayer }) {
  const spot = layer.currentSpot();
  const [copied, setCopied] = useState(false);
  if (!spot) return null;
  const text = spotSource(spot);
  return (
    <div className="r3p-tune" role="group" aria-label="Line up the 360 photo">
      <b>{`Line-up: ${spot.label}`}</b>
      <code>{text}</code>
      <span className="r3p-dim">[ and ] turn the photo. A D move across, W S move toward the rear or front wall, R F move up or down. Shift moves four times as far.</span>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard?.writeText(text).then(() => setCopied(true), () => setCopied(false));
        }}
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

function PanoPanel(props: LayerPanelProps) {
  const layer = useLayer(props.room);
  if (!layer || !panoActive(props)) return null;
  const view = props.ui.view;
  const spots = layer.spots();
  const loading = layer.busy;
  const buttons = spots.map((s) => {
    const on = view === 'walk' && s.id === layer.currentId;
    return (
      <button key={s.id} type="button" className={on ? 'on' : ''} aria-pressed={on} onClick={() => layer.goTo(s.id)}>
        {s.label}
      </button>
    );
  });
  return (
    <>
      {view === 'overview' && (
        <div className="r3p-hint" role="group" aria-label="Panorama viewpoints">
          <span>Pick a spot to look around</span>
          {buttons}
        </div>
      )}
      {view === 'walk' && (
        <div className="r3p-spots" role="group" aria-label="Panorama viewpoints">
          <span className="r3p-cap">Spots</span>
          {buttons}
          <span className="r3p-dim r3p-help">{props.panos?.generated ? 'Drag to look around. Scroll to zoom.' : spots.length > 1 ? 'Drag to look. The wheel zooms. Click a ring or press the up arrow to go to the next spot.' : 'Drag to look. The wheel zooms.'}</span>
        </div>
      )}
      {(loading || layer.error) && <div className="r3p-status" role="status">{layer.error ?? 'Loading panorama'}</div>}
      {layer.tune && view === 'walk' && <TuneBox layer={layer} />}
    </>
  );
}

const def: LayerDef = {
  id: 'pano',
  // Above every other layer, so a floor click in Walk reaches this layer before Walk steps there.
  order: 60,
  provides: ['look:scan'],
  create: (room) => new PanoLayer(room),
  Panel: PanoPanel,
  panelSlot: 'overlay',
  notes(ctx) {
    if (!panoActive(ctx) || ctx.ui.view === 'overview') return [];
    const out = ctx.panos?.credit ? [ctx.panos.credit] : [];
    if (ctx.ui.view === 'camera') {
      const cam = viewCamera(ctx.model, ctx.ui.cameraId);
      const near = cam && ctx.panos ? nearestSpot(ctx.panos.spots, cam.position) : null;
      if (cam && near) out.push(nearestPhotoNote(Math.hypot(near.spot.eye.xFt - cam.position.xFt, near.spot.eye.yFt - cam.position.yFt, near.spot.eye.zFt - cam.position.zFt)));
    }
    return out;
  },
};
export default def;
