// Scan and capture: the captured room as a Gaussian splat in the Scan look, lined up to the
// Design, with a coverage check and the Capture panel. Spark loads only when a scan is shown.
// The work lives in ../capture/; this file registers it.
import type { Layer, LayerDef, LayerPanelProps } from '../RoomScene';
import * as THREE from 'three';
import { ScanLayer } from '../capture/scanLayer';
import { CapturePanel, ScanStatus } from '../capture/CapturePanel';
import './scan.css';

/** With 360 photos and no splat loaded, the 360 photos look owns the Scan look: no Capture panel, no "no scan" line. */
function Capture(props: LayerPanelProps) {
  return props.panos && !props.ui.scan ? null : <CapturePanel {...props} />;
}

const scan: LayerDef = {
  id: 'scan',
  // Above the editor's drag (40), so a drag in the line-up view moves the scan. Outside it the layer ignores the pointer.
  order: 45,
  provides: ['look:scan'],
  create: (room) => new ScanLayer(room),
  Panel: Capture,
  panelSlot: 'side',
  notes(ctx) {
    if (ctx.ui.look !== 'scan') return [];
    if (ctx.ui.scan?.source === 'imported') return ['Imported scan, kept on this computer only.'];
    return ctx.scan?.credit ? [ctx.scan.credit] : [];
  },
};

/** Loading progress, errors and the line-up hint over the canvas. Draws nothing in 3D. */
const status: LayerDef = {
  id: 'scan-status',
  order: 4,
  create: (): Layer => ({ id: 'scan-status', group: new THREE.Group(), update() {}, dispose() {} }),
  Panel: ScanStatus,
  panelSlot: 'overlay',
};

export default [scan, status];
