# src/optics: CR-N300 camera math

Import everything from `src/optics` (index.ts). Plain functions, no model. Distances in feet, target sizes in inches, angles in degrees, pixels of the 3840 × 2160 frame. Room axes: origin at the front-left corner, x across the front wall, y toward the rear, z up. Contract `Camera`, `Target` and `KeepOutArea` objects can be passed as they are. Nothing clamps zoom; test it with `zoomInRange`.

Examples use the fixture: Camera A (13, 20, 9), Camera B (0, 8, 7), bed (13, 8, 3), whiteboard (13, 0, 5), room 26 × 20.

## Lens (lens.ts)

- `CR_N300`: constants. 65.6/3.6 deg horizontal, 39.8/2.0 vertical, zoom 1 to 20, pan ±170, tilt -30 to +100, 3840 × 2160, 30 fps.
- `hfovAtZoom(zoom)` / `vfovAtZoom(zoom)`: view angle. Zoom divides tan(half angle). `hfovAtZoom(1)` = 65.6; at 20x it gives 3.69, not the nominal 3.6.
- `frameWidthFt(distanceFt, hfovDeg)`: frame width. `frameWidthFt(13.4, 65.6)` = 17.3. `frameHeightFt(d, vfovDeg)` is the same for height.
- `cropPixels(distanceFt, hfovDeg, targetWidthIn)`: pixels of 3840 across the target. `cropPixels(13.4, 65.6, 10)` = 185.
- `zoomToFrame(distanceFt, targetWidthIn, margin = 0.1)`: zoom that makes the frame target × (1 + margin) wide. `zoomToFrame(13.6, 16)` = 12.0.
- `zoomInRange(z)`, `clampZoom(z)`, `focalMmAtZoom(z)`, `SENSOR_WIDTH_MM` (4.73).

## Room geometry (geometry.ts)

- `distanceFt(a, b)`: 3D distance between two `{xFt, yFt, zFt}`. Camera A to bed = 13.4. `planDistanceFt` ignores z.
- `aimPoint(points)`: centre of several targets, the aim for a framing with more than one target.
- `targetPixels(camera, zoom, target)`: `cropPixels` from the camera to a Target's widthIn. Camera A, zoom 1, 10-inch hand = 185.
- `letterPixels(camera, zoom, board, textHeightIn = 1.5)`: letter height in pixels. Camera A to whiteboard, zoom 1: 18 (24 for 2 in).
- `panTiltDeg(camera, aim, homeBearing = 0)`: tilt is up-positive (Camera A to bed: -26.6). Pan is the plan bearing minus `homeBearing`, wrapped to ±180.
- `homeBearingDeg(camera, room)`: resting direction, toward the room centre. Pass it to `panTiltDeg` for pan from rest.
- `reach(camera, aim, zoom, room, mount = 'upright')`: `{pan, tilt, zoom, panOk, tiltOk, zoomOk, ok}` against the CR-N300 limits, pan from rest. `'ceiling'` flips tilt so straight down is in range.
- `projectPx(camera, aim, zoom, point)`: where a point lands, `{x, y}` with (0, 0) top-left, or null if behind the camera. The aim lands at (1920, 1080).
- `pointInFrame(camera, aim, zoom, point)`: true if the point is inside the full frame.
- `boxInFrame(camera, aim, zoom, box)`: `'all' | 'part' | 'none'`. A box is `{xFt, yFt, zFt?, widthFt, depthFt, heightFt}` from its lowest corner; zFt defaults to 0, like a KeepOutArea.
- `boxTouchesRect(camera, aim, zoom, box, rect)`: true if any part of the box shows in a pixel rect `{left, top, right, bottom}`, such as a crop. Use it for Keep-out. Ignores walls that might hide it.
- `targetRectPx(camera, aim, zoom, target, margin = 0)`: a Target's pixel rect (width × height inches, grown by margin), or null. Can spill past the frame; test with `rectInsideFrame`. `clampRectToFrame` trims it; `FULL_FRAME` is the whole frame.
- `viewCone(camera, aim, zoom, lengthFt?)`: top-down cone for drawing: `{apex, left, right, bearingDeg, halfAngleDeg}`, plan points in feet. Length defaults to the plan distance to the aim. Camera B, zoom 1: half angle 32.8.

Bearings: 0 deg points along +x, 90 along +y (toward the rear). Camera aims have no roll.
