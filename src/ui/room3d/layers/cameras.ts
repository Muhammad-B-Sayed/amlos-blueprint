// Built-in layer: each camera as a small body turned toward its aim, its view volume as lines
// (from model.cameras[].frustum) and its crop windows (the Checks' own rectangles) coloured by
// status. Camera bodies are tagged { kind: 'camera', id }. The looks layer may replace it (id 'cameras').
// Bodies always draw. A camera's cone and crop windows draw only when its view is shown (show.ts,
// through showsView in edit.ts), so several cameras never pile their lines on top of each other.
import * as THREE from 'three';
import type { Layer, LayerCtx, LayerDef } from '../RoomScene';
import { clearGroup } from '../RoomScene';
import { dirToThree, toThree } from '../coords';
import { showsView } from '../edit';
import { buildPtz } from '../looks/ptz';
import type { CameraPose, CropWindow, Quad } from '../types';
import { STATUS_COLOR } from '../types';

const v3 = (p: Parameters<typeof toThree>[0]) => new THREE.Vector3(...toThree(p));

/** The camera's turn as a three.js quaternion: three.js cameras look down -z, so the columns are right, up, -forward. */
export function poseQuaternion(pose: CameraPose): THREE.Quaternion {
  const r = new THREE.Vector3(...dirToThree(pose.basis.right));
  const u = new THREE.Vector3(...dirToThree(pose.basis.up));
  const f = new THREE.Vector3(...dirToThree(pose.basis.forward)).negate();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, f));
}

function quadLoop(q: Quad): THREE.Vector3[] {
  return [...q, q[0]].map(v3);
}

function lines(points: THREE.Vector3[], color: number, opts: { overlay?: boolean; opacity?: number } = {}): THREE.LineSegments {
  const geo = new THREE.BufferGeometry().setFromPoints(points);
  const mat = new THREE.LineBasicMaterial({ color, transparent: opts.opacity !== undefined, opacity: opts.opacity ?? 1, depthTest: !opts.overlay });
  const l = new THREE.LineSegments(geo, mat);
  if (opts.overlay) l.renderOrder = 10;
  return l;
}

function quadFill(q: Quad, color: number, opacity: number, overlay = false): THREE.Mesh {
  const geo = new THREE.BufferGeometry().setFromPoints(q.map(v3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, depthTest: !overlay });
  const m = new THREE.Mesh(geo, mat);
  if (overlay) m.renderOrder = 9;
  return m;
}

/** Segment pairs for a quad's four edges. */
function edges(q: Quad): THREE.Vector3[] {
  const p = q.map(v3);
  return [p[0], p[1], p[1], p[2], p[2], p[3], p[3], p[0]];
}

export function cropObject(w: CropWindow, scan: boolean): THREE.Group {
  const g = new THREE.Group();
  g.name = `crop:${w.id}`;
  const color = STATUS_COLOR[w.status];
  g.add(lines(edges(w.corners), color, { overlay: true }));
  if (!scan) g.add(quadFill(w.corners, color, w.status === 'pass' ? 0.12 : 0.22, true));
  return g;
}

function cameraBody(pose: CameraPose): THREE.Group {
  const g = new THREE.Group();
  g.name = `camera-body:${pose.id}`;
  g.position.copy(v3(pose.position));
  const { mount, head, meshes } = buildPtz({ statusColor: STATUS_COLOR[pose.status] });
  // The base and yoke turn with the pan only; the head takes the full aim.
  const forward = new THREE.Vector3(...dirToThree(pose.basis.forward));
  mount.rotation.y = Math.atan2(-forward.x, -forward.z);
  head.quaternion.copy(poseQuaternion(pose));
  if (pose.mount === 'ceiling') {
    // A ceiling camera hangs upside down, head included (the camera flips its own picture).
    mount.rotation.z = Math.PI;
    head.rotateZ(Math.PI);
  }
  g.add(mount, head);
  for (const m of meshes) m.userData.pick = { kind: 'camera', id: pose.id };
  return g;
}

class CamerasLayer implements Layer {
  readonly id = 'cameras';
  readonly group = new THREE.Group();
  private key = '';

  constructor() {
    this.group.name = 'cameras';
  }

  update(ctx: LayerCtx): void {
    const { model, ui } = ctx;
    this.group.visible = !(ctx.panos?.generated && ui.look === 'scan' && !ui.scan);
    const key = JSON.stringify([model.cameras, ui.look, ui.view, ui.cameraId, ui.selectedId, ui.hoverId, ui.show]);
    if (key === this.key) return;
    this.key = key;
    clearGroup(this.group);
    const scan = ui.look === 'scan';
    // In Walk the eye stands inside the cones and windows, so a see-through fill would tint the whole room.
    const linesOnly = scan || ui.view === 'walk';
    for (const pose of model.cameras) {
      const through = ui.view === 'camera' && ui.cameraId === pose.id;
      const g = new THREE.Group();
      g.name = `camera:${pose.id}`;
      if (!through) g.add(cameraBody(pose));
      const color = STATUS_COLOR[pose.status];
      const picked = ui.selectedId === pose.id || ui.hoverId === pose.id;
      const shown = showsView(ui, model.cameras, pose.id);
      if (shown && pose.frustum && !through && ui.view !== 'camera') {
        const apex = v3(pose.position);
        const far = pose.frustum.far.map(v3);
        const pts = [...far.flatMap((c) => [apex, c]), ...edges(pose.frustum.far)];
        g.add(lines(pts, color, { opacity: picked ? 1 : 0.8 }));
        if (!linesOnly) {
          // Faint sides, so the volume reads as a solid wedge in the Model look.
          for (let i = 0; i < 4; i++) {
            const geo = new THREE.BufferGeometry().setFromPoints([apex, far[i], far[(i + 1) % 4]]);
            const side = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: picked ? 0.1 : 0.05, side: THREE.DoubleSide, depthWrite: false }));
            g.add(side);
          }
        }
      }
      // In Camera view only the crops of the camera you look through are drawn; they land exactly on its frame.
      if (shown && (ui.view !== 'camera' || through)) for (const w of pose.crops) g.add(cropObject(w, linesOnly));
      this.group.add(g);
    }
  }

  dispose(): void {
    clearGroup(this.group);
  }
}

export const quadPoints = quadLoop;

const def: LayerDef = { id: 'cameras', order: 20, create: () => new CamerasLayer() };
export default def;
