// Built-in layer: moves the eye when the view changes. Overview orbits the room from above the
// rear; Walk stands at a named spot at eye height; Camera sits in a camera with its exact field of
// view, letterboxed to the optics' aspect. Draws nothing. The walk layer replaces it (id 'views').
import * as THREE from 'three';
import type { Layer, LayerCtx, LayerDef, ViewPose } from '../RoomScene';
import type { CameraPose, RoomModel, WalkSpot } from '../types';

/** The Overview pose for a room: above and behind the rear wall, looking at the floor's centre. */
export function overviewPose(model: RoomModel): ViewPose {
  const { widthFt: W, depthFt: D } = model.shell;
  const span = Math.max(W, D);
  return {
    eye: { xFt: W * 0.5 + span * 0.32, yFt: D + span * 0.78, zFt: span * 1.12 },
    target: { xFt: W / 2, yFt: D / 2 - D * 0.04, zFt: 0.5 },
    fovDeg: 40,
    letterbox: null,
    controls: 'orbit',
  };
}

/** The spot Walk opens on: the one asked for, else the door, else the first. */
export function walkSpot(model: RoomModel, spotId: string | null): WalkSpot | undefined {
  return model.spots.find((s) => s.id === spotId) ?? model.spots.find((s) => s.kind === 'door') ?? model.spots[0];
}

export function walkPose(spot: WalkSpot, eyeFt: number): ViewPose {
  const eye = spot.kind === 'camera' ? spot.eye : { ...spot.eye, zFt: eyeFt };
  return { eye, target: spot.lookAt, fovDeg: 62, letterbox: null, controls: 'look' };
}

/** The camera Camera view looks through: the one asked for, else the first with something to frame. */
export function viewCamera(model: RoomModel, cameraId: string | null): CameraPose | undefined {
  return model.cameras.find((c) => c.id === cameraId) ?? model.cameras.find((c) => c.aim) ?? model.cameras[0];
}

/** Sitting in the camera: same position, aim and vertical angle as the optics, letterboxed to tan(h/2)/tan(v/2). */
export function cameraPose(pose: CameraPose): ViewPose {
  return { eye: pose.position, target: pose.lookAt, fovDeg: pose.vfovDeg, letterbox: pose.aspect, controls: 'locked', near: 0.05 };
}

class ViewsLayer implements Layer {
  readonly id = 'views';
  readonly group = new THREE.Group();
  private key = '';

  update(ctx: LayerCtx): void {
    const { ui, model } = ctx;
    let pose: ViewPose;
    let key: string;
    if (ui.view === 'walk') {
      const spot = walkSpot(model, ui.spotId);
      if (!spot) return;
      pose = walkPose(spot, ui.eyeFt);
      key = JSON.stringify(['walk', spot, ui.eyeFt, ui.resetTick]);
    } else if (ui.view === 'camera') {
      const cam = viewCamera(model, ui.cameraId);
      if (!cam) return;
      pose = cameraPose(cam);
      key = JSON.stringify(['camera', cam.id, cam.position, cam.lookAt, cam.vfovDeg, ui.resetTick]);
    } else {
      pose = overviewPose(model);
      key = JSON.stringify(['overview', model.shell.widthFt, model.shell.depthFt, ui.resetTick]);
    }
    if (key === this.key) return;
    const first = this.key === '';
    this.key = key;
    void ctx.room.flyTo(pose, !first);
  }

  dispose(): void {}
}

const def: LayerDef = { id: 'views', order: -10, create: () => new ViewsLayer() };
export default def;
