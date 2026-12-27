// The small panels the builder toolbar opens: Template, Logo, Cameras, Views and Modes.
import { useRef, useState, type ChangeEvent } from 'react';
import type { Corner, Template } from '../../contract';
import { TEMPLATE_LABELS } from '../../fixtures';
import { draftModeIdOf, useStore } from '../../state';
import { Button, Icon } from '../../ui/kit';
import { LOGO_TYPES, logoProblem } from '../start/logic';

export type PanelId = 'template' | 'logo' | 'cameras' | 'views' | 'modes';

const CORNERS: { id: Corner; label: string }[] = [
  { id: 'tl', label: 'Top left' },
  { id: 'tr', label: 'Top right' },
  { id: 'bl', label: 'Bottom left' },
  { id: 'br', label: 'Bottom right' },
];

const PERMISSION_WORDS = { locked: 'Locked', choose: 'Choose', arrange: 'Arrange' } as const;

export function ToolPanel({ id, onClose, onViewCamera }: { id: PanelId; onClose: () => void; onViewCamera?: (cameraId: string) => void }) {
  const titles: Record<PanelId, string> = {
    template: 'Template',
    logo: 'Logo',
    cameras: 'Cameras',
    views: 'Views in this Mode',
    modes: 'Modes',
  };
  return (
    <div className={`bld-pop ${id}`} role="dialog" aria-label={titles[id]}>
      <div className="bld-pop-head">
        <b>{titles[id]}</b>
        <button type="button" className="bld-x" onClick={onClose} aria-label="Close panel">
          Close
        </button>
      </div>
      <div className="bld-pop-body">
        {id === 'template' && <TemplatePanel onDone={onClose} />}
        {id === 'logo' && <LogoPanel />}
        {id === 'cameras' && <CamerasPanel onViewCamera={onViewCamera} />}
        {id === 'views' && <ViewsPanel />}
        {id === 'modes' && <ModesPanel />}
      </div>
    </div>
  );
}

function TemplatePanel({ onDone }: { onDone: () => void }) {
  const current = useStore((s) => s.design.template);
  const loadDesign = useStore((s) => s.loadDesign);
  const busy = useStore((s) => s.busy);
  return (
    <>
      <div className="hint">Loads the ready Design for a template. It replaces the current Design and clears the chat.</div>
      {(Object.keys(TEMPLATE_LABELS) as Template[]).map((t) => (
        <button
          key={t}
          type="button"
          className={t === current ? 'bld-row on' : 'bld-row'}
          disabled={busy}
          onClick={() => {
            loadDesign(t);
            onDone();
          }}
        >
          <b>{TEMPLATE_LABELS[t]}</b>
          <span>{t === current ? 'In use now. Click to load it fresh.' : 'Load the ready Design'}</span>
        </button>
      ))}
    </>
  );
}

function LogoPanel() {
  const corner = useStore((s) => s.design.brand.logoCorner);
  // The Design's own logo, not the picture last picked: a second start may have one waiting.
  const logo = useStore((s) => (s.design.brand.logoAssetId ? s.assets[s.design.brand.logoAssetId] : undefined));
  const moveLogo = useStore((s) => s.moveLogo);
  const setLogo = useStore((s) => s.setLogo);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // Same limits as the start screen: PNG, SVG or JPEG, up to 300 KB.
  function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const problem = logoProblem(file);
    if (problem) {
      setError(problem);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setError(null);
      setLogo(String(reader.result));
    };
    reader.onerror = () => setError('That file could not be read. Try another one.');
    reader.readAsDataURL(file);
  }

  return (
    <>
      <div className="bld-logo">
        <span className="bld-logo-pic">{logo ? <img src={logo} alt="Your logo" /> : <Icon name="image" />}</span>
        <div className="bld-logo-btns">
          <input ref={fileInput} type="file" accept={LOGO_TYPES.join(',')} onChange={onFile} hidden aria-label="Logo file" />
          <Button primary onClick={() => fileInput.current?.click()}>
            {logo ? 'Choose another' : 'Choose a file'}
          </Button>
          {logo && (
            <Button
              onClick={() => {
                setLogo(null);
                setError(null);
              }}
            >
              Remove
            </Button>
          )}
        </div>
      </div>
      <div className="hint">PNG, SVG or JPEG, up to 300 KB.</div>
      {error && (
        <p className="bld-error" role="alert">
          {error}
        </p>
      )}
      <div className="hint">{logo ? "Where the logo sits on the trainee's screen." : 'The corner applies once a logo is added.'}</div>
      <div className="bld-corners">
        {CORNERS.map((c) => (
          <button key={c.id} type="button" className={c.id === corner ? 'bld-corner on' : 'bld-corner'} aria-pressed={c.id === corner} onClick={() => moveLogo(c.id)}>
            <span className={`bld-corner-dot ${c.id}`}>{logo ? <img src={logo} alt="" /> : null}</span>
            {c.label}
          </button>
        ))}
      </div>
    </>
  );
}

function CamerasPanel({ onViewCamera }: { onViewCamera?: (cameraId: string) => void }) {
  const design = useStore((s) => s.design);
  const modeId = useStore(draftModeIdOf);
  const mode = design.modes.find((m) => m.id === modeId) ?? design.modes[0];
  const label = (id: string) => design.room.targets.find((t) => t.id === id)?.label ?? id;
  return (
    <>
      {design.cameras.map((c) => {
        const framing = c.framings.find((f) => f.sceneId === mode?.sceneId);
        return (
          <div key={c.id} className="bld-item">
            <b>
              <Icon name="cam" small /> {c.label} <span className="bld-dim">{c.model}</span>
            </b>
            <span>
              {c.xFt} ft from the left wall, {c.yFt} ft from the front wall, {c.zFt} ft high
            </span>
            <span>
              {framing
                ? framing.targetIds.length > 0
                  ? `In ${mode?.label}: ${framing.zoom}x zoom on ${framing.targetIds.map(label).join(', ')}`
                  : `In ${mode?.label}: ${framing.zoom}x zoom, a wide shot of the room`
                : `Not used in ${mode?.label ?? 'this Mode'}`}
            </span>
            {onViewCamera && (
              <button type="button" className="bld-cam-btn" onClick={() => onViewCamera(c.id)}>
                Show camera view
              </button>
            )}
          </div>
        );
      })}
    </>
  );
}

function ViewsPanel() {
  const design = useStore((s) => s.design);
  const modeId = useStore(draftModeIdOf);
  const swapTileSource = useStore((s) => s.swapTileSource);
  const mode = design.modes.find((m) => m.id === modeId) ?? design.modes[0];
  const scene = design.scenes.find((s) => s.id === mode?.sceneId);
  if (!mode || !scene) return <div className="hint">This Mode has no Scene.</div>;
  return (
    <>
      <div className="hint">Pick what each tile shows in {mode.label}.</div>
      {scene.tiles.map((t, i) => (
        <label key={i} className="bld-item">
          <b>
            Tile {i + 1}
            {t.pinned && (
              <span className="bld-tag">
                <Icon name="pin" small />
                Pinned
              </span>
            )}
          </b>
          <select value={t.sourceId} onChange={(e) => swapTileSource(scene.id, i, e.target.value)} aria-label={`View for tile ${i + 1}`}>
            {design.sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      ))}
      {mode.offeredSourceIds.length > 0 && (
        <div className="hint">
          Offered to viewers: {mode.offeredSourceIds.map((id) => design.sources.find((s) => s.id === id)?.label ?? id).join(', ')}.
        </div>
      )}
    </>
  );
}

function ModesPanel() {
  const design = useStore((s) => s.design);
  const modeId = useStore(draftModeIdOf);
  const setMode = useStore((s) => s.setDraftMode);
  return (
    <>
      {design.modes.map((m) => {
        const scene = design.scenes.find((s) => s.id === m.sceneId);
        const perms = design.roles
          .filter((r) => m.permission[r.id])
          .map((r) => `${r.label}: ${PERMISSION_WORDS[m.permission[r.id]]}`)
          .join(', ');
        return (
          <button key={m.id} type="button" className={m.id === modeId ? 'bld-row on' : 'bld-row'} onClick={() => setMode(m.id)}>
            <b>{m.label}</b>
            <span>
              {scene?.tiles.length ?? 0} tiles, {scene?.tiles.filter((t) => t.pinned).length ?? 0} pinned, {m.offeredSourceIds.length} Views offered
            </span>
            {perms && <span>{perms}</span>}
          </button>
        );
      })}
    </>
  );
}
