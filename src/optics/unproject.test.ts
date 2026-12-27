// cameraBasis and unprojectPx: the 3D room draws frustums and crop windows from these, so they must
// agree with projectPx exactly. A three.js camera built from the same basis must land on the same pixels.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { FIXTURES } from '../fixtures';
import { boxCorners, cameraBasis, distanceFt, hfovAtZoom, projectPx, unprojectPx, vfovAtZoom } from './index';
import type { PointFt } from './index';
import { framingAim } from '../checks/views';

const RAD = Math.PI / 180;
/** Design (x, y, z) to three.js (x, z, y): the swap the 3D room uses. */
const m = (v: [number, number, number]) => new THREE.Vector3(v[0], v[2], v[1]);
const mp = (p: PointFt) => new THREE.Vector3(p.xFt, p.zFt, p.yFt);

function threeCamera(camera: PointFt, aim: PointFt, zoom: number): THREE.PerspectiveCamera {
  const { forward, right, up } = cameraBasis(camera, aim);
  const aspect = Math.tan((hfovAtZoom(zoom) / 2) * RAD) / Math.tan((vfovAtZoom(zoom) / 2) * RAD);
  const cam = new THREE.PerspectiveCamera(vfovAtZoom(zoom), aspect, 0.001, 500);
  cam.position.copy(mp(camera));
  const f = m(forward).negate();
  cam.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(m(right), m(up), f));
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  return cam;
}

const viaThree = (cam: THREE.PerspectiveCamera, p: PointFt) => {
  const v = mp(p).project(cam);
  return { x: 1920 * (1 + v.x), y: 1080 * (1 - v.y) };
};

describe('cameraBasis and unprojectPx', () => {
  it('the optics aspect is tan(h/2)/tan(v/2), about 1.780, not 16/9', () => {
    const a = Math.tan((hfovAtZoom(1) / 2) * RAD) / Math.tan((vfovAtZoom(1) / 2) * RAD);
    expect(a).toBeCloseTo(1.78, 2);
    expect(Math.abs(a - 16 / 9)).toBeGreaterThan(1e-3);
  });

  it('gives a right-handed basis in three.js once the axes are swapped', () => {
    const { forward, right, up } = cameraBasis({ xFt: 13, yFt: 20, zFt: 9 }, { xFt: 13, yFt: 8, zFt: 3 });
    const det = new THREE.Matrix4().makeBasis(m(right), m(up), m(forward).negate()).determinant();
    expect(det).toBeCloseTo(1, 9);
  });

  it('round-trips: unprojectPx then projectPx lands on the same pixel, at any zoom and depth', () => {
    const cam = { xFt: 13, yFt: 20, zFt: 9 };
    const aim = { xFt: 11, yFt: 6, zFt: 3.5 };
    for (const zoom of [1, 2.9, 6, 12, 20])
      for (const px of [{ x: 0, y: 0 }, { x: 3840, y: 2160 }, { x: 1234.5, y: 99 }, { x: -200, y: 2500 }])
        for (const depth of [0.5, 7, 30]) {
          const p = unprojectPx(cam, aim, zoom, px, depth);
          const back = projectPx(cam, aim, zoom, p)!;
          expect(back.x).toBeCloseTo(px.x, 6);
          expect(back.y).toBeCloseTo(px.y, 6);
          const { forward } = cameraBasis(cam, aim);
          const axial = (p.xFt - cam.xFt) * forward[0] + (p.yFt - cam.yFt) * forward[1] + (p.zFt - cam.zFt) * forward[2];
          expect(axial).toBeCloseTo(depth, 9);
        }
  });

  it('the frame centre unprojects onto the aim line', () => {
    const cam = { xFt: 0, yFt: 8, zFt: 7 };
    const aim = { xFt: 16.2, yFt: 8.8, zFt: 5.5 };
    const p = unprojectPx(cam, aim, 6, { x: 1920, y: 1080 }, distanceFt(cam, aim));
    expect(distanceFt(p, aim)).toBeLessThan(1e-9);
  });

  it('a straight-down camera keeps +x on the right', () => {
    const { right } = cameraBasis({ xFt: 5, yFt: 5, zFt: 10 }, { xFt: 5, yFt: 5, zFt: 0 });
    expect(right).toEqual([1, 0, 0]);
  });

  it('a THREE.PerspectiveCamera from the basis matches projectPx to 1e-6 px on all three fixtures', () => {
    let compared = 0;
    for (const design of Object.values(FIXTURES)) {
      for (const camera of design.cameras)
        for (const framing of camera.framings) {
          const aim = framingAim(design, framing);
          if (!aim) continue;
          const cam = threeCamera(camera, aim, framing.zoom);
          const points: PointFt[] = [aim, ...design.room.targets, ...design.room.keepOut.flatMap((k) => boxCorners(k))];
          for (const p of points) {
            const want = projectPx(camera, aim, framing.zoom, p);
            if (!want) continue;
            const got = viaThree(cam, p);
            expect(Math.abs(got.x - want.x)).toBeLessThan(1e-6);
            expect(Math.abs(got.y - want.y)).toBeLessThan(1e-6);
            compared++;
          }
        }
    }
    expect(compared).toBeGreaterThan(100);
  });
});
