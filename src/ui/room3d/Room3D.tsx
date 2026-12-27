// The 3D room workspace: toolbar, canvas, plain notes, zoom slider and panels around one RoomScene.
// Used as the builder's "3D room" tab and on room.html. The Design comes in as a prop and every
// edit goes out through onChange, once per drop. Layers are found in ./layers/ (see LayerDef).
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { CheckResult, Design } from '../../contract';
import { runChecks } from '../../checks';
import { framingsFor } from '../../checks/views';
import { defaultCameraId } from '../camview/layout';
import { Segmented } from '../kit';
import { setZoom } from './edit';
import { roomModel } from './model';
import { DEFAULT_SHOW } from './show';
import { RoomScene, type DragPreview, type LayerDef, type LayerPanelProps, type LookMode, type ReadyPanos, type ReadyScan, type RoomActions, type UiState, type ViewMode } from './RoomScene';
import { EYE_FT } from './types';
import { viewCamera, walkSpot } from './layers/views';
import './room3d.css';
import type { Venue } from './venue';

// ---------- layer discovery ----------

type LayerModule = { default?: LayerDef | LayerDef[] };
const FOUND = import.meta.glob<LayerModule>(['./layers/*.ts', './layers/*.tsx', '!./layers/*.test.ts', '!./layers/*.test.tsx'], { eager: true });

/** Every LayerDef, with replaced ones dropped. A def is dropped when another lists its id in `replaces`, or a later def reuses its id. */
export function resolveLayers(defs: LayerDef[]): LayerDef[] {
  const replaced = new Set(defs.flatMap((d) => d.replaces ?? []));
  const byId = new Map<string, LayerDef>();
  for (const d of defs) if (!replaced.has(d.id) || (d.replaces ?? []).includes(d.id)) byId.set(d.id, d);
  return [...byId.values()].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export const FOUND_LAYERS: LayerDef[] = Object.keys(FOUND)
  .sort()
  .flatMap((path) => {
    const d = FOUND[path].default;
    return d ? (Array.isArray(d) ? d : [d]) : [];
  })
  .filter((d): d is LayerDef => !!d && typeof d.create === 'function' && typeof d.id === 'string');

// ---------- the component ----------

export type Room3DMode = { id: string; label: string; sceneId: string };

export type Room3DProps = {
  design: Design;
  checks: CheckResult[];
  sceneId: string;
  /** One call per committed edit (a drop, a zoom release, Undo move). */
  onChange: (next: Design) => void;
  /** With modes, a Mode picker shows in the toolbar. */
  modes?: Room3DMode[];
  modeId?: string;
  onModeChange?: (modeId: string) => void;
  /** Extra panel in the right column, such as the Checks strip on room.html. A function gets what is on screen, so it follows a drag. */
  side?: ReactNode | ((live: { design: Design; checks: CheckResult[] }) => ReactNode);
  /** Extra row under the canvas. */
  footer?: ReactNode;
  initialView?: ViewMode;
  /** Start with an unobstructed overview when space is shared with the builder. */
  initialClean?: boolean;
  /** Layer defs beyond the ones in ./layers/. */
  layers?: LayerDef[];
  /** A ready-made scan (room.html's sample). With one, the room opens in the Scan look. */
  scan?: ReadyScan | null;
  /** A real building drawn in place of the plain box in the Model look (room.html's hall). Display only. */
  venue?: Venue | null;
  /** Ready-made 360 photos of the real room. With them the Scan look is a look-around at each photo's spot. */
  panos?: ReadyPanos | null;
};

type Preview = { design: Design; checks: CheckResult[]; committed: boolean };

const VIEWS: { id: ViewMode; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'walk', label: 'Walk' },
  { id: 'camera', label: 'Camera' },
];

const strip = (d: Design) => JSON.stringify({ ...d, version: 0, status: 'draft' });
const UNDO_DEPTH = 20;

export default function Room3D({ design, checks, sceneId, onChange, modes, modeId, onModeChange, side, footer, initialView = 'overview', initialClean = false, layers: extra, scan = null, venue = null, panos = null }: Room3DProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [noWebGL, setNoWebGL] = useState(false);
  const [room, setRoom] = useState<RoomScene | null>(null);
  const defs = useMemo(() => resolveLayers([...FOUND_LAYERS, ...(extra ?? [])]), [extra]);

  const [settings, setUiState] = useState<UiState>(() => ({
    view: initialView,
    look: scan || (panos && !venue) ? 'scan' : 'model', // a drawn venue with photos opens as the drawing
    selectedId: null,
    hoverId: null,
    cameraId: defaultCameraId(design, checks, sceneId) || null,
    spotId: null,
    eyeFt: EYE_FT.standing,
    drag: null,
    resetTick: 0,
    show: { ...DEFAULT_SHOW, clean: initialClean },
  }));
  // An illustration cannot stand in for a measured lens view. Keep the editor's
  // overlay preferences intact when the user switches back to the model.
  const illustrating = !!panos?.generated && settings.look === 'scan' && !settings.scan;
  const ui = useMemo<UiState>(() => illustrating
    ? { ...settings, view: 'walk', show: { ...settings.show, clean: true } }
    : settings, [settings, illustrating]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [undo, setUndo] = useState<Design[]>([]);
  const [zoomDraft, setZoomDraft] = useState<number | null>(null);

  const shown = preview?.design ?? design;
  const shownChecks = preview?.checks ?? checks;
  const model = useMemo(() => roomModel(shown, sceneId, shownChecks), [shown, sceneId, shownChecks]);

  // Refs so the actions stay the same object for the life of the scene.
  const designRef = useRef(design);
  designRef.current = design;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const pending = useRef<{ next: Design | null } | null>(null);
  const raf = useRef(0);
  const lastCommit = useRef<string | null>(null);

  const setUi = useCallback((patch: Partial<UiState>) => {
    setUiState((u) => {
      const keys = Object.keys(patch) as (keyof UiState)[];
      return keys.some((k) => u[k] !== patch[k]) ? { ...u, ...patch } : u;
    });
  }, []);

  const act = useMemo<RoomActions>(
    () => ({
      setUi,
      preview(next: Design | null, drag?: DragPreview) {
        if (drag) setUi({ drag });
        pending.current = { next };
        if (raf.current) return;
        // The Checks rerun on the preview at most once per animation frame.
        raf.current = requestAnimationFrame(() => {
          raf.current = 0;
          const p = pending.current;
          pending.current = null;
          if (!p) return;
          setPreview(p.next ? { design: p.next, checks: runChecks(p.next), committed: false } : null);
        });
      },
      commit(next: Design) {
        cancelAnimationFrame(raf.current);
        raf.current = 0;
        pending.current = null;
        const before = designRef.current;
        if (strip(next) === strip(before)) {
          setPreview(null);
          return;
        }
        // Keep showing the result until the host hands the new Design back, so nothing jumps.
        setPreview({ design: next, checks: runChecks(next), committed: true });
        setUndo((u) => [...u.slice(-(UNDO_DEPTH - 1)), before]);
        lastCommit.current = strip(next);
        onChangeRef.current(next);
        // If the host turned the edit down, the Design never changes; stop showing the preview.
        window.setTimeout(() => setPreview((p) => (p?.committed && p.design === next ? null : p)), 800);
      },
    }),
    [setUi],
  );

  // The host's Design changed: drop a committed preview, and forget Undo if the change came from elsewhere.
  const prevDesign = useRef(design);
  useEffect(() => {
    const before = prevDesign.current;
    prevDesign.current = design;
    if (before === design) return;
    setPreview((p) => (p?.committed ? null : p));
    const ours = lastCommit.current !== null && strip(design) === lastCommit.current;
    lastCommit.current = null;
    if (ours) return;
    if (before.id !== design.id) {
      setUndo([]);
      setUiState((u) => ({ ...u, selectedId: null, hoverId: null, cameraId: defaultCameraId(design, checks, sceneId) || null, spotId: null }));
      return;
    }
    setUndo([]);
    // A fix or a chat edit: point at the camera that now gives a View it did not give before, else the one
    // whose framing changed in this Scene, so the result is in view (Camera view follows it, the zoom slider shows it).
    const handedOver = design.sources.find((s) => s.cameraId && before.sources.find((o) => o.id === s.id)?.cameraId !== s.cameraId)?.cameraId;
    const reframed = design.cameras
      .filter((c) => {
        const old = before.cameras.find((o) => o.id === c.id);
        return !old || JSON.stringify(framingsFor(old, sceneId)) !== JSON.stringify(framingsFor(c, sceneId)) || old.xFt !== c.xFt || old.yFt !== c.yFt || old.zFt !== c.zFt;
      })
      .map((c) => c.id);
    const changed = handedOver && design.cameras.some((c) => c.id === handedOver) ? handedOver : reframed[0];
    if (changed) setUiState((u) => ({ ...u, cameraId: changed, selectedId: changed }));
  }, [design, checks, sceneId]);

  // Make the scene and its layers once.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let r: RoomScene;
    try {
      r = new RoomScene(host);
    } catch (error) {
      if (!(error instanceof Error) || !/WebGL context/i.test(error.message)) throw error;
      setNoWebGL(true);
      return;
    }
    for (const d of defs) r.addLayer(d.create(r), d.order ?? 0);
    setRoom(r);
    return () => {
      cancelAnimationFrame(raf.current);
      raf.current = 0;
      r.dispose();
      setRoom(null);
    };
  }, [defs]);

  useEffect(() => {
    room?.setContext({ model, design: shown, baseDesign: design, checks: shownChecks, sceneId, ui, act, scan, venue, panos });
  }, [room, model, shown, design, shownChecks, sceneId, ui, act, scan, venue, panos]);

  // For scripts and the screenshot tool: window.__room3d.setUi({ view: 'camera' }).
  useEffect(() => {
    const w = window as unknown as { __room3d?: unknown };
    w.__room3d = { setUi, get ui() { return ui; }, get model() { return model; }, room };
    return () => {
      if ((w.__room3d as { room?: unknown } | undefined)?.room === room) delete w.__room3d;
    };
  }, [setUi, ui, model, room]);

  // ---------- toolbar actions ----------

  const scanReady = defs.some((d) => d.provides?.includes('look:scan')) && (!!scan || !!ui.scan || !!panos);
  const ownSpots = defs.some((d) => d.provides?.includes('ui:spots'));
  const setView = (view: ViewMode) => setUi({
    view, hoverId: null,
    ...(illustrating && view !== 'walk' ? { look: 'model' } : {}),
    ...(view === 'camera' && initialClean ? { show: { ...settings.show, clean: false } } : {}),
  });
  const setLook = (look: LookMode) => {
    if (look === 'scan' && !scanReady) return;
    setUi(panos?.generated && look === 'scan' && !ui.scan ? { look, view: 'walk' } : { look });
  };
  const resetView = () => setUiState((u) => ({ ...u, resetTick: u.resetTick + 1 }));
  const undoMove = () => {
    const last = undo[undo.length - 1];
    if (!last) return;
    setUndo((u) => u.slice(0, -1));
    setPreview(null);
    lastCommit.current = strip(last);
    onChangeRef.current(last);
  };

  // The zoom slider follows the selected camera in Overview and the camera you look through in Camera view.
  const zoomCamId = ui.view === 'camera' ? viewCamera(model, ui.cameraId)?.id : ui.selectedId;
  const zoomCam = design.cameras.find((c) => c.id === zoomCamId);
  const zoomFraming = zoomCam ? framingsFor(zoomCam, sceneId) : [];
  const shownZoom = zoomCam && zoomFraming.length === 1 ? (framingsFor(shown.cameras.find((c) => c.id === zoomCam.id) ?? zoomCam, sceneId)[0]?.zoom ?? 1) : null;
  const zoomTo = (z: number) => {
    if (!zoomCam) return;
    setZoomDraft(z);
    const next = setZoom(design, zoomCam.id, sceneId, z);
    act.preview(next === design ? null : next, { kind: 'zoom', id: zoomCam.id });
  };
  const zoomDone = () => {
    if (zoomDraft === null || !zoomCam) return;
    const next = setZoom(design, zoomCam.id, sceneId, zoomDraft);
    setZoomDraft(null);
    setUi({ drag: null });
    if (next !== design) act.commit(next);
    else act.preview(null);
  };

  const panelProps: LayerPanelProps = { model, design: shown, baseDesign: design, checks: shownChecks, sceneId, ui, act, room, scan, venue, panos };
  const notes = useMemo(() => {
    const out: string[] = [];
    if (ui.look === 'model') out.push(venue?.note ?? 'Built from the Design. Furniture shapes and finishes are estimates.');
    if (ui.view === 'camera') out.push('Simulated CR-N300 framing. No camera connected.');
    if (illustrating) return [panos?.credit ?? 'AI reconstruction. Room details are approximate.'];
    for (const d of defs) for (const n of d.notes?.({ model, design: shown, baseDesign: design, checks: shownChecks, sceneId, ui, act, scan, venue, panos }) ?? []) if (!out.includes(n)) out.push(n);
    return out;
  }, [illustrating, defs, model, shown, design, shownChecks, sceneId, ui, act, scan, venue, panos]);

  const spot = ui.view === 'walk' ? walkSpot(model, ui.spotId) : undefined;
  const selectedLabel = ui.selectedId
    ? (design.cameras.find((c) => c.id === ui.selectedId)?.label ?? design.room.targets.find((t) => t.id === ui.selectedId)?.label)
    : undefined;
  const panels = (slot: 'side' | 'toolbar' | 'overlay') =>
    defs.filter((d) => d.Panel && (!illustrating || d.id === 'pano') && (d.panelSlot ?? 'side') === slot).map((d) => {
      const P = d.Panel!;
      return <P key={d.id} {...panelProps} />;
    });
  const sidePanels = panels('side');
  const sideNode = typeof side === 'function' ? side({ design: shown, checks: shownChecks }) : side;

  if (noWebGL) return (
    <div className="r3" role="status" style={{ alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <strong>3D preview needs WebGL 2</strong>
      <p>Enable hardware acceleration or try another browser. The builder still supports room plans and framing diagrams.</p>
    </div>
  );

  return (
    <div className="r3" data-view={ui.view} data-look={ui.look} data-full={ui.full ? '' : undefined}>
      <div className="r3-bar" role="toolbar" aria-label="3D room">
        <div className="r3-group">
          <span className="r3-cap">View</span>
          <Segmented options={VIEWS} value={ui.view} onChange={(id) => setView(id as ViewMode)} />
        </div>
        <div className="r3-group">
          <span className="r3-cap">Look</span>
          <div className="seg" role="group" aria-label="Look">
            <button type="button" className={ui.look === 'model' ? 'on' : ''} aria-pressed={ui.look === 'model'} onClick={() => setLook('model')}>
              Model
            </button>
            <button
              type="button"
              className={ui.look === 'scan' ? 'on' : ''}
              aria-pressed={ui.look === 'scan'}
              disabled={!scanReady}
              title={scanReady ? undefined : 'No scan loaded yet'}
              onClick={() => setLook('scan')}
            >
              {panos && !scan && !ui.scan ? (panos.generated ? 'AI panorama' : '360 photos') : 'Scan'}
            </button>
          </div>
        </div>
        {modes && modes.length > 0 && onModeChange && (
          <div className="r3-group">
            <span className="r3-cap">Mode</span>
            <Segmented options={modes.map((m) => ({ id: m.id, label: m.label }))} value={modeId ?? ''} onChange={onModeChange} />
          </div>
        )}
        {panels('toolbar')}
        <div className="r3-group r3-right">
          <button type="button" className="btn" onClick={resetView}>
            Reset view
          </button>
          <button type="button" className="btn" onClick={undoMove} disabled={undo.length === 0}>
            Undo move
          </button>
          <button type="button" className="btn" aria-pressed={!!ui.full} onClick={() => setUiState((u) => ({ ...u, full: !u.full }))}>
            {ui.full ? 'Exit full screen' : 'Full screen'}
          </button>
        </div>
      </div>

      <div className="r3-main">
        <div className="r3-stage">
          <div className="r3-host" ref={hostRef} />
          {ui.view === 'overview' && (!ui.show.clean || selectedLabel) && (
            <div className="r3-hint">
              {selectedLabel ? `${selectedLabel} selected. Drag to move it, Esc cancels.` : 'Drag a camera or a target to move it. Drag empty space to turn the view.'}
            </div>
          )}
          {ui.view === 'walk' && !ownSpots && (
            <div className="r3-spots" role="group" aria-label="Where to stand">
              {model.spots.map((s) => (
                <button key={s.id} type="button" className={s.id === spot?.id ? 'on' : ''} aria-pressed={s.id === spot?.id} onClick={() => setUi({ spotId: s.id })}>
                  {s.label}
                </button>
              ))}
              <span className="r3-sep" />
              {(['sitting', 'standing'] as const).map((h) => (
                <button key={h} type="button" className={ui.eyeFt === EYE_FT[h] ? 'on' : ''} aria-pressed={ui.eyeFt === EYE_FT[h]} onClick={() => setUi({ eyeFt: EYE_FT[h] })}>
                  {h === 'sitting' ? 'Sitting' : 'Standing'}
                </button>
              ))}
            </div>
          )}
          {!illustrating && zoomCam && shownZoom !== null && (
            <label className="r3-zoom">
              <span>{`${zoomCam.label} zoom in ${model.sceneLabel}`}</span>
              <input
                type="range"
                min={1}
                max={20}
                step={0.1}
                value={zoomDraft ?? shownZoom}
                onChange={(e) => zoomTo(Number(e.target.value))}
                onPointerUp={zoomDone}
                onKeyUp={zoomDone}
                onBlur={zoomDone}
              />
              <b>{`${Math.round((zoomDraft ?? shownZoom) * 10) / 10}x`}</b>
            </label>
          )}
          <div className="r3-notes">
            {notes.map((n) => (
              <span key={n}>{n}</span>
            ))}
          </div>
          {panels('overlay')}
        </div>
        {!illustrating && (sideNode || sidePanels.length > 0) && (
          <aside className="r3-side">
            {sideNode}
            {sidePanels}
          </aside>
        )}
      </div>
      {footer}
    </div>
  );
}
