// Stand-in fixes for the failing probe hand. Task B2 builds the real ones in src/fixes/.
import type { Design, Fix, ProposeFixes } from '../contract';
import { IDS } from '../fixtures/ultrasound-lab';
import { clone } from './util';

function moveHand(design: Design, cameraId: string, zoom: number): Design {
  const next = clone(design);
  const hand = next.sources.find((s) => s.id === IDS.srcHand);
  if (!hand) return next;
  hand.cameraId = cameraId;
  for (const cam of next.cameras) {
    const f = cam.framings.find((fr) => fr.sceneId === IDS.sceneScanning);
    if (!f) continue;
    if (cam.id === cameraId) {
      f.targetIds = [IDS.tgtHand];
      f.zoom = zoom;
    } else {
      f.targetIds = f.targetIds.filter((t) => t !== IDS.tgtHand);
    }
  }
  return next;
}

export function zoomCameraBOnHand(design: Design): Design {
  return moveHand(design, IDS.camB, 12);
}

export function addOverheadCamera(design: Design): Design {
  const withCam = clone(design);
  if (!withCam.cameras.some((c) => c.id === 'cam-c')) {
    withCam.cameras.push({
      id: 'cam-c',
      label: 'Camera C',
      model: 'CR-N300',
      xFt: 13,
      yFt: 8,
      zFt: 10,
      framings: withCam.scenes.map((s) => ({ sceneId: s.id, targetIds: [], zoom: 1 })),
    });
  }
  return moveHand(withCam, 'cam-c', 6);
}

export const proposeFixes: ProposeFixes = (_design, failed) => {
  if (failed.checkId !== 'crop-sharpness' || failed.subjectId !== IDS.srcHand) return [];
  const fixes: Fix[] = [
    { id: 'fix-zoom-b-hand', label: 'Zoom Camera B on the hand', cost: 'No new equipment', apply: zoomCameraBOnHand },
    { id: 'fix-overhead-camera', label: 'Add an overhead camera', cost: 'One more camera', apply: addOverheadCamera },
  ];
  return fixes;
};
