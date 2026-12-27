// The trainee's tile grid. Task U3. The builder's preview and the room control app use it with interactive={false}.
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { useStore, currentMode, draftModeIdOf } from '../../state';
import type { ViewerTile } from '../../state';
import { Icon, TileFrame, type TileTag } from '../kit';
import { gridLayout, rectStyle, type TileRect } from './layout';
import { LivePicture, REFOCUS_MS } from './LivePicture';
import type { ArtKey, Corner } from '../../contract';
import './grid.css';

export type ViewerGridProps = {
  interactive?: boolean; // false gives a plain preview with no controls, for the builder and the room control app
  live?: boolean; // true on the viewer and room control screens: show the approved copy once there is one, not the draft
};

export { REFOCUS_MS };

/** A tile narrower than this (width over height, on screen) may show its whole picture letterboxed instead of a crop. */
const FIT_BELOW_ASPECT = 1.3;
/** Pictures with writing on them, which a narrow crop would cut off. */
const TEXT_ART: ReadonlySet<ArtKey> = new Set<ArtKey>(['whiteboard', 'blackboard', 'slides', 'chart', 'scan']);

/** The grid a Viewer sees in the current Mode: at most four tiles, with the customer's logo in its corner. */
export function ViewerGrid({ interactive = false, live = false }: ViewerGridProps) {
  const design = useStore((s) => (live ? s.liveDesign : s.design));
  const draftModeId = useStore(draftModeIdOf);
  const liveMode = useStore((s) => s.liveMode);
  const tiles = useStore((s) => (live ? s.liveTiles : s.viewerTiles));
  const permission = useStore((s) => s.viewerPermission);
  const checks = useStore((s) => (live ? s.liveChecks : s.checks));
  const cameraLive = useStore((s) => s.cameraLive);
  const assets = useStore((s) => s.assets);
  const viewerPlace = useStore((s) => s.viewerPlace);
  const viewerSwap = useStore((s) => s.viewerSwap);
  const viewerEnlarge = useStore((s) => s.viewerEnlarge);

  const mode = useMemo(() => (live ? liveMode : currentMode({ design, modeId: draftModeId })), [live, liveMode, design, draftModeId]);
  const modeId = mode?.id ?? '';
  const offered = useMemo(
    () => (mode ? mode.offeredSourceIds.map((id) => design.sources.find((s) => s.id === id)).filter((s) => s !== undefined) : []),
    [design, mode],
  );
  // Crop-sharpness failures by Source id, so a tile can blur and say why.
  const soft = useMemo(() => {
    const m = new Map<string, number | undefined>();
    for (const c of checks) if (c.checkId === 'crop-sharpness' && c.status === 'fail') m.set(c.subjectId, c.numbers.pixels);
    return m;
  }, [checks]);

  const canChoose = interactive && permission !== 'locked';
  const canArrange = interactive && permission === 'arrange';

  const [menuSlot, setMenuSlot] = useState<number | null>(null);
  const [dragSlot, setDragSlot] = useState<number | null>(null);
  const [overSlot, setOverSlot] = useState<number | null>(null);
  const menuCell = useRef<HTMLDivElement | null>(null);

  // Close the Swap menu on a click elsewhere, on Escape, or when the Mode or permission changes.
  useEffect(() => setMenuSlot(null), [modeId, permission]);
  useEffect(() => {
    if (menuSlot === null) return;
    const onDown = (e: PointerEvent) => {
      if (menuCell.current && !menuCell.current.contains(e.target as Node)) setMenuSlot(null);
    };
    // Keyboard: focus starts on the first choice, arrows move, Escape or Tab closes and hands focus back to Swap.
    const items = () => Array.from(menuCell.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ?? []);
    const trigger = () => menuCell.current?.querySelector<HTMLButtonElement>('.swap');
    items()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Tab') {
        if (e.key === 'Escape') trigger()?.focus();
        setMenuSlot(null);
        return;
      }
      const list = items();
      if (list.length === 0) return;
      const at = list.indexOf(document.activeElement as HTMLButtonElement);
      let next = -1;
      if (e.key === 'ArrowDown') next = at < 0 ? 0 : (at + 1) % list.length;
      else if (e.key === 'ArrowUp') next = at < 0 ? list.length - 1 : (at - 1 + list.length) % list.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = list.length - 1;
      if (next < 0) return;
      e.preventDefault();
      list[next]?.focus();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuSlot]);

  // "Refocusing" shows for two seconds after a camera's refocusedAt changes. Re-render when the newest one runs out.
  const [, tick] = useState(0);
  const now = Date.now();
  const refocusEnds = Object.values(cameraLive)
    .map((c) => (c.refocusedAt ?? 0) + REFOCUS_MS)
    .filter((end) => end > now);
  const nextEnd = refocusEnds.length ? Math.min(...refocusEnds) : null;
  useEffect(() => {
    if (nextEnd === null) return;
    const t = setTimeout(() => tick((n) => n + 1), Math.max(0, nextEnd - Date.now()) + 20);
    return () => clearTimeout(t);
  }, [nextEnd]);

  // The stage's shape decides which way the free tiles' area splits when one is enlarged.
  const box = useRef<HTMLDivElement | null>(null);
  const [aspect, setAspect] = useState(16 / 9);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth > 0 && el.clientHeight > 0) setAspect(el.clientWidth / el.clientHeight);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // A calm fade when the trainer switches Mode, so the new tiles settle in rather than jump.
  const lastMode = useRef(modeId);
  const lastDesign = useRef(design.id);
  useEffect(() => {
    const changed = lastMode.current !== modeId && lastDesign.current === design.id;
    lastMode.current = modeId;
    lastDesign.current = design.id;
    const el = box.current;
    if (!changed || !el || typeof el.animate !== 'function') return;
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const anim = el.animate(
      reduce ? [{ opacity: 0.3 }, { opacity: 1 }] : [{ opacity: 0.15, transform: 'scale(.985)' }, { opacity: 1, transform: 'none' }],
      { duration: 420, easing: 'cubic-bezier(.2,.7,.2,1)' },
    );
    return () => anim.cancel();
  }, [modeId, design.id]);

  const shown = tiles.slice(0, 4);
  const enlargedIndex = shown.findIndex((t) => t.enlarged);
  const rects = gridLayout(
    shown.map((t) => t.pinned),
    enlargedIndex >= 0 ? enlargedIndex : null,
    aspect,
  );
  const gap = interactive ? 8 : 4;
  // The logo sits inside whichever tile holds the chosen corner of the stage, and that tile moves
  // its own labels aside so the logo never covers them.
  const logoSrc = design.brand.logoAssetId ? assets[design.brand.logoAssetId] : undefined;
  const corner = design.brand.logoCorner;
  const logoIndex = logoSrc ? rects.findIndex((r) => cornerOf(r, corner)) : -1;

  const dropOk = (t: ViewerTile) => canArrange && dragSlot !== null && dragSlot !== t.slot && !t.pinned;

  return (
    <div
      ref={box}
      className={['vgrid', interactive ? 'live' : 'preview', enlargedIndex >= 0 ? 'has-large' : ''].join(' ').trim()}
      data-interactive={interactive}
    >
      {shown.map((t, i) => {
        const source = design.sources.find((s) => s.id === t.sourceId);
        if (!source) return null;
        const camera = source.cameraId ? cameraLive[source.cameraId] : undefined;
        const refocusing = camera?.refocusedAt != null && now - camera.refocusedAt < REFOCUS_MS;
        const blurry = soft.has(source.id);
        const pixels = soft.get(source.id);

        const tags: TileTag[] = [];
        if (interactive && permission === 'locked' && i === 0) tags.push({ icon: 'lock', label: `Locked by your ${operatorWord(design)}` });
        if (t.pinned) tags.push({ icon: 'pin', label: 'Pinned' });
        if (refocusing) tags.push({ icon: 'focus', label: 'Refocusing' });

        const free = !t.pinned;
        const swappable = canChoose && free && offered.length > 0;
        const badge = blurry && !swappable ? { tone: 'fail' as const, text: pixels ? `${Math.round(pixels)} px, too small` : 'Too few pixels' } : undefined;

        const dragProps = canArrange && free
          ? {
              draggable: true,
              onDragStart: (e: DragEvent) => {
                e.dataTransfer.setData('text/plain', String(t.slot));
                e.dataTransfer.effectAllowed = 'move';
                setDragSlot(t.slot);
                setMenuSlot(null);
              },
              onDragEnd: () => {
                setDragSlot(null);
                setOverSlot(null);
              },
            }
          : {};
        const dropProps = canArrange
          ? {
              onDragOver: (e: DragEvent) => {
                if (!dropOk(t)) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (overSlot !== t.slot) setOverSlot(t.slot);
              },
              onDragLeave: () => overSlot === t.slot && setOverSlot(null),
              onDrop: (e: DragEvent) => {
                e.preventDefault();
                const from = Number(e.dataTransfer.getData('text/plain'));
                if (Number.isInteger(from) && dropOk(t)) viewerSwap(from, t.slot);
                setDragSlot(null);
                setOverSlot(null);
              },
            }
          : {};

        const cls = ['vcell', t.enlarged ? 'large' : '', i === logoIndex ? `logo-${corner}` : '', dragSlot === t.slot ? 'dragging' : '', overSlot === t.slot ? 'drop' : '', canArrange && free ? 'movable' : ''].join(' ').replace(/\s+/g, ' ').trim();
        return (
          <div
            key={t.slot}
            className={cls}
            style={rectStyle(rects[i], gap)}
            ref={menuSlot === t.slot ? menuCell : undefined}
            onDoubleClick={canArrange && free ? () => viewerEnlarge(t.slot) : undefined}
            {...dragProps}
            {...dropProps}
          >
            <TileFrame
              name={source.label}
              tags={tags}
              badge={badge}
              outline={blurry ? 'bad' : undefined}
              logo={i === logoIndex && logoSrc ? { src: logoSrc, corner } : undefined}
              className={refocusing ? 'refocusing' : undefined}
              onSwap={swappable ? () => setMenuSlot(menuSlot === t.slot ? null : t.slot) : undefined}
            >
              <LivePicture
                live={live}
                source={source}
                blurry={blurry}
                fit={(rects[i].w * aspect) / rects[i].h < FIT_BELOW_ASPECT && ((enlargedIndex >= 0 && !t.enlarged && !t.pinned) || TEXT_ART.has(source.art))}
              />
              {canArrange && free && shown.length > 1 && (
                <button
                  type="button"
                  className="vg-enlarge"
                  aria-label={`${t.enlarged ? 'Make smaller' : 'Enlarge'} ${source.label}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    viewerEnlarge(t.slot);
                  }}
                >
                  <Icon name={t.enlarged ? 'shrink' : 'expand'} small />
                  {t.enlarged ? 'Make smaller' : 'Enlarge'}
                </button>
              )}
            </TileFrame>
            {menuSlot === t.slot && swappable && (
              <div className="vg-menu" role="menu" aria-label={`Show in this tile instead of ${source.label}`}>
                <div className="vg-menu-h">Show here</div>
                {offered.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    role="menuitem"
                    className={o.id === t.sourceId ? 'on' : ''}
                    disabled={o.id === t.sourceId}
                    onClick={() => {
                      menuCell.current?.querySelector<HTMLButtonElement>('.swap')?.focus();
                      viewerPlace(o.id, t.slot);
                      setMenuSlot(null);
                    }}
                  >
                    {o.label}
                    {o.id === t.sourceId && <small>Showing</small>}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
      {shown.length === 0 && <div className="vg-empty">Nothing to show in this Mode yet.</div>}
    </div>
  );
}

/** Whether a tile's rectangle reaches the given corner of the stage. */
function cornerOf(r: TileRect, corner: Corner): boolean {
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  const xOk = corner.endsWith('l') ? near(r.x, 0) : near(r.x + r.w, 1);
  const yOk = corner.startsWith('t') ? near(r.y, 0) : near(r.y + r.h, 1);
  return xOk && yOk;
}

/** What a Viewer calls the person running the room, from the Design's room control Role: "trainer", "lecturer". */
export function operatorWord(design: { roles: { label: string; app: string }[] }): string {
  const label = design.roles.find((r) => r.app === 'room-control')?.label ?? 'Trainer';
  return label.charAt(0).toLowerCase() + label.slice(1);
}
