// Built-in layer: the model's labels as HTML tags pinned in 3D (three's CSS2DRenderer).
// Crop labels carry the Checks' own numbers ("Probe hand, 185 px, needs 960") in the status colour.
// Styles are .r3-label in room3d.css. Replace with id 'labels'.
// Clean view hides every label. A crop label hides with its camera's view (showsView); camera names
// stay. A target whose crop labels are all hidden gets its plain name back, so nothing goes unnamed.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import type { Layer, LayerCtx, LayerDef } from '../RoomScene';
import { clearGroup } from '../RoomScene';
import { toThree } from '../coords';
import { showsView } from '../edit';
import { overlaysOn } from '../show';
import type { RoomLabel } from '../types';

/** The camera whose crop a crop label belongs to (its id is `crop:${cameraId}:${sourceId}`). */
function cropOf(l: RoomLabel, ctx: LayerCtx) {
  return ctx.model.crops.find((c) => `crop:${c.id}` === l.id);
}

function shows(l: RoomLabel, ctx: LayerCtx): boolean {
  const { view, cameraId } = ctx.ui;
  if (!overlaysOn(ctx.ui)) return false;
  if (l.kind === 'crop') {
    const c = cropOf(l, ctx);
    if (!c || !showsView(ctx.ui, ctx.model.cameras, c.cameraId)) return false;
    if (view === 'camera') return c.cameraId === cameraId;
    return true;
  }
  if (view === 'camera') return false;
  if (view === 'walk') return l.kind === 'camera';
  return true;
}

/** Plain name labels for targets that are only named on crop labels, when all of those are hidden. */
function unnamed(ctx: LayerCtx, list: RoomLabel[]): RoomLabel[] {
  if (ctx.ui.view !== 'overview' || !overlaysOn(ctx.ui)) return [];
  const named = new Set(list.map((l) => (l.kind === 'crop' ? cropOf(l, ctx)?.targetId : l.subjectId)));
  const out: RoomLabel[] = [];
  for (const id of new Set(ctx.model.crops.map((c) => c.targetId))) {
    if (named.has(id) || ctx.model.labels.some((l) => l.kind === 'target' && l.subjectId === id)) continue;
    const t = ctx.design.room.targets.find((x) => x.id === id);
    if (!t) continue;
    const s = ctx.model.solids.find((x) => x.from === 'target' && x.id === id);
    let anchor = { xFt: t.xFt, yFt: t.yFt, zFt: t.zFt };
    if (s) {
      const b = s.bounds;
      const yAt = s.kind === 'table' ? b.yFt + Math.min(0.4, b.depthFt / 2) : b.yFt + b.depthFt / 2;
      anchor = { xFt: b.xFt + b.widthFt / 2, yFt: yAt, zFt: b.zFt + b.heightFt + 0.3 };
    }
    out.push({ id: `target:${id}`, kind: 'target', subjectId: id, anchor, text: t.label, lines: [t.label], status: 'idle' });
  }
  return out;
}

class LabelsLayer implements Layer {
  readonly id = 'labels';
  readonly group = new THREE.Group();
  private key = '';

  constructor() {
    this.group.name = 'labels';
  }

  update(ctx: LayerCtx): void {
    const shown = ctx.model.labels.filter((l) => shows(l, ctx));
    const list = [...shown, ...unnamed(ctx, shown)];
    const key = JSON.stringify([list, ctx.ui.selectedId]);
    if (key === this.key) return;
    this.key = key;
    clearGroup(this.group);
    for (const l of list) {
      const el = document.createElement('div');
      el.className = `r3-label r3-label-${l.kind}`;
      el.dataset.status = l.status;
      if (l.subjectId === ctx.ui.selectedId) el.classList.add('on');
      for (const [i, line] of l.lines.entries()) {
        const span = document.createElement(i === 0 ? 'b' : 'span');
        span.textContent = line;
        el.appendChild(span);
      }
      const o = new CSS2DObject(el);
      o.position.set(...toThree(l.anchor));
      // Crop labels sit just above their window; the rest are centred on their point.
      o.center.set(0.5, l.kind === 'crop' ? 1 : 0.5);
      o.name = l.id;
      this.group.add(o);
    }
  }

  dispose(): void {
    clearGroup(this.group);
  }
}

const def: LayerDef = { id: 'labels', order: 30, create: () => new LabelsLayer() };
export default def;
