// The 3D room. Import it lazily (React.lazy(() => import('./Room3D'))): this folder pulls in three.js.
// live.html must never reach it; tools/check-live-bundle.mjs fails the build check if it does.
export { default as Room3D, resolveLayers, FOUND_LAYERS, type Room3DProps, type Room3DMode } from './Room3D';
export * from './RoomScene';
export * from './types';
export * from './coords';
export { roomModel, roomShell, sceneChecks, targetSolid, keepOutSolid, objectShape, nearestWall, frustumAt, rectAtDepth } from './model';
export { moveCamera, moveTarget, setZoom, snap, type MoveTo } from './edit';
