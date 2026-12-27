// A fixed, read-only view through the same lens as the 3D editor. The SVG above it
// owns crop measurements and privacy boundaries, even when WebGL is unavailable.
import type { CameraViewProps } from '../camview';
import { RoomScene } from './RoomScene';
import looks from './layers/looks';
import { cameraPose } from './layers/views';
import { roomModel } from './model';
import { DEFAULT_SHOW } from './show';
import { EYE_FT } from './types';

export function lensPreview(host: HTMLElement) {
  const room = new RoomScene(host);
  room.addLayer(looks.create(room), looks.order);
  const noop = () => {};
  return {
    update({ design, sceneId, cameraId, checks }: CameraViewProps) {
      const model = roomModel(design, sceneId, checks);
      const cam = model.cameras.find(c => c.id === cameraId);
      if (!cam?.aim) return false;
      room.setContext({
        design, baseDesign: design, model, sceneId, checks,
        ui: {
          view: 'camera', cameraId, look: 'model', selectedId: null, hoverId: null,
          spotId: null, eyeFt: EYE_FT.standing, drag: null, resetTick: 0,
          show: { ...DEFAULT_SHOW, clean: true },
        },
        act: { setUi: noop, preview: noop, commit: noop },
      });
      void room.flyTo(cameraPose(cam), false);
      return true;
    },
    dispose: () => room.dispose(),
  };
}
