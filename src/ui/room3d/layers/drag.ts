// Built-in layer: in Overview, drag a camera or a target across the floor. It snaps to 0.25 ft and
// stays in the room (edit.ts). While dragging, the Design is a preview and the Checks rerun on it;
// on release one Design change is committed. Esc cancels. The editor layer may replace it (id 'drag').
import * as THREE from 'three';
import type { Design } from '../../../contract';
import type { PointFt } from '../../../optics';
import type { DragPreview, Layer, LayerCtx, LayerDef, RoomPointer } from '../RoomScene';
import { moveCamera, moveTarget } from '../edit';

type Grab = { kind: 'camera' | 'target'; id: string; planeZ: number; dx: number; dy: number; base: Design; last: Design };

class DragLayer implements Layer {
  readonly id = 'drag';
  readonly group = new THREE.Group();
  private grab: Grab | null = null;

  update(): void {}

  pointer(e: RoomPointer, ctx: LayerCtx) {
    if (ctx.ui.view !== 'overview') {
      if (e.type === 'hover' && ctx.ui.hoverId) ctx.act.setUi({ hoverId: null });
      return;
    }
    switch (e.type) {
      case 'hover': {
        const hit = e.pick();
        const id = hit && (hit.kind === 'camera' || hit.kind === 'target') ? hit.id : null;
        if (id !== ctx.ui.hoverId) ctx.act.setUi({ hoverId: id });
        ctx.room.setCursor(id ? 'grab' : null);
        return;
      }
      case 'down': {
        if (e.button !== 0) return;
        const hit = e.pick();
        if (!hit || (hit.kind !== 'camera' && hit.kind !== 'target')) return;
        const kind: 'camera' | 'target' = hit.kind === 'camera' ? 'camera' : 'target';
        const base = ctx.baseDesign;
        const at: PointFt | undefined = hit.kind === 'camera' ? base.cameras.find((c) => c.id === hit.id) : base.room.targets.find((t) => t.id === hit.id);
        if (!at) return;
        this.grab = { kind, id: hit.id, planeZ: hit.point.zFt, dx: at.xFt - hit.point.xFt, dy: at.yFt - hit.point.yFt, base, last: base };
        const drag: DragPreview = { kind, id: hit.id };
        ctx.act.setUi({ selectedId: hit.id, drag });
        ctx.room.setCursor('grabbing');
        return 'claim' as const;
      }
      case 'move': {
        const g = this.grab;
        if (!g) return;
        const p = e.hitPlane(g.planeZ);
        if (!p) return;
        const to = { xFt: p.xFt + g.dx, yFt: p.yFt + g.dy };
        const next = g.kind === 'camera' ? moveCamera(g.base, g.id, to) : moveTarget(g.base, g.id, to);
        if (next === g.last) return;
        g.last = next;
        ctx.act.preview(next === g.base ? null : next, { kind: g.kind, id: g.id });
        return;
      }
      case 'up': {
        const g = this.grab;
        this.grab = null;
        ctx.room.setCursor(null);
        if (!g) return;
        if (g.last !== g.base) ctx.act.commit(g.last);
        else ctx.act.preview(null);
        ctx.act.setUi({ drag: null });
        return;
      }
      case 'cancel': {
        this.grab = null;
        ctx.room.setCursor(null);
        ctx.act.preview(null);
        ctx.act.setUi({ drag: null });
        return;
      }
      case 'click': {
        const hit = e.pick();
        if (!hit || (hit.kind !== 'camera' && hit.kind !== 'target')) ctx.act.setUi({ selectedId: null });
        return;
      }
    }
  }

  onKey(e: KeyboardEvent, ctx: LayerCtx) {
    if (e.key === 'Escape' && ctx.ui.selectedId) {
      ctx.act.setUi({ selectedId: null });
      return true;
    }
  }

  dispose(): void {
    this.grab = null;
  }
}

const def: LayerDef = { id: 'drag', order: 40, create: () => new DragLayer() };
export default def;
