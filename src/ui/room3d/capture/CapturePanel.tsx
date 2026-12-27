// The Capture panel: how to record a room, importing a scan file, the line-up, and the coverage
// check in plain words. Reads the scan layer's own store; nothing here touches the Design.
import { useEffect, useRef, useState, useSyncExternalStore, type DragEvent } from 'react';
import type { LayerPanelProps } from '../RoomScene';
import type { ScanLayer, ScanState } from './scanLayer';
import { flipped, lift, resize, shift, turn, upAxisOf, type LineUp } from './lineup';
import { countText, roomSizeText, sizeText } from './files';
import { summarize } from './findings';

const NONE: ScanState | null = null;
const noop = () => () => {};

function useScan(layer: ScanLayer | undefined): ScanState | null {
  return useSyncExternalStore(layer?.subscribe ?? noop, layer ? layer.getSnapshot : () => NONE);
}

export function ScanStatus({ room }: LayerPanelProps) {
  const layer = room?.getLayer<ScanLayer>('scan');
  const s = useScan(layer);
  // An error shows over the canvas for a few seconds; the Capture panel keeps it.
  const [errorShown, setErrorShown] = useState<string | null>(null);
  const error = s?.error ?? null;
  useEffect(() => {
    setErrorShown(error);
    if (!error) return;
    const t = window.setTimeout(() => setErrorShown(null), 8000);
    return () => window.clearTimeout(t);
  }, [error]);
  if (!s || !layer) return null;
  const busy = s.status === 'loading' || s.status === 'reading';
  if (!busy && !errorShown && !(s.lining && s.status === 'ready')) return null;
  return (
    <div className="r3-scan-status" role="status">
      {s.status === 'loading' && (
        <>
          <b>{s.source?.kind === 'imported' ? `Opening ${s.source.name}` : 'Loading the sample scan'}</b>
          <div className="r3-scan-bar">
            <i style={{ width: `${Math.round((s.progress ?? 0.05) * 100)}%` }} />
          </div>
          <span>{s.progress === null ? 'Reading the file' : `${Math.round(s.progress * 100)}%`}</span>
        </>
      )}
      {s.status === 'reading' && <b>Reading the scan points for the coverage check</b>}
      {errorShown && !busy && <b>{errorShown}</b>}
      {s.lining && s.status === 'ready' && (
        <span>
          Line-up view. The blue outline is the room in the Design, {s.room ? roomSizeText(s.room) : ''}, and the yellow line is its front wall. Drag the scan until its walls sit on the outline. Shift and drag turns it.
        </span>
      )}
    </div>
  );
}

export function CapturePanel(props: LayerPanelProps) {
  const layer = props.room?.getLayer<ScanLayer>('scan');
  const s = useScan(layer);
  const [open, setOpen] = useState(true);
  const has = !!s && s.status !== 'none' && s.status !== 'error' ? true : !!s?.splats;
  return (
    <section className="r3-capture" aria-label="Capture">
      <button type="button" className="r3-capture-head" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <b>Capture</b>
        <span>{open ? 'Hide' : 'Show'}</span>
      </button>
      {open && layer && s && (
        <div className="r3-capture-body">
          <Status s={s} />
          {s.status === 'ready' && s.coverage && <Coverage layer={layer} s={s} />}
          {s.status === 'ready' && s.lineUp && <LineUpBox layer={layer} s={s} />}
          <Import layer={layer} s={s} />
          <Protocol open={!has} />
        </div>
      )}
    </section>
  );
}

function Status({ s }: { s: ScanState }) {
  if (s.status === 'none') return <p className="r3-capture-note">No scan loaded yet. Record the room, turn the recording into a scan file, then import it below.</p>;
  if (s.status === 'error' && !s.splats) return <p className="r3-capture-error">{s.error}</p>;
  if (!s.source) return null;
  const what = s.source.kind === 'ready' ? 'Sample scan' : `Imported: ${s.source.name}`;
  return (
    <div className="r3-capture-src">
      <b>{what}</b>
      {s.status === 'ready' && <span>{`${countText(s.splats)} splats, ${countText(s.pointsRead)} read for the check.`}</span>}
      {s.status !== 'ready' && s.status !== 'error' && <span>Loading</span>}
      {s.source.kind === 'imported' && <span>Kept in this page only. Reloading the page forgets it.</span>}
    </div>
  );
}

function Coverage({ layer, s }: { layer: ScanLayer; s: ScanState }) {
  const sum = summarize(s.coverage!, new Set(s.dismissed));
  // Ceiling advice folds into one line; "Show me" steps through its parts.
  const ceiling = sum.findings.filter((f) => f.advice);
  const at = ceiling.findIndex((f) => f.key === s.focusKey);
  const nextCeiling = ceiling.length ? ceiling[(at + 1) % ceiling.length].key : '';
  return (
    <div className="r3-capture-block">
      <h3>Coverage check</h3>
      <p className="r3-capture-big" data-verdict={sum.verdict}>
        {sum.sentence}
      </p>
      <p className="r3-capture-note">{sum.next}</p>
      {!s.accepted && <p className="r3-capture-note">The line-up is not confirmed yet, so these numbers may move.</p>}
      {sum.findings.length > 0 && (
        <ul className="r3-findings">
          {sum.findings.filter((f) => !f.advice).map((f) => (
            <li key={f.key} data-advice={f.advice} data-action={f.finding.action} className={s.focusKey === f.key ? 'on' : ''}>
              <span>{f.text}</span>
              <div>
                <button type="button" className="r3-mini" onClick={() => layer.showMe(f.key)}>
                  Show me
                </button>
                {!f.advice && (
                  <button type="button" className="r3-mini" onClick={() => layer.dismiss(f.key, true)} title="Nothing is there to record, such as a doorway. Leaves the percentage.">
                    This is an opening
                  </button>
                )}
              </div>
            </li>
          ))}
          {ceiling.length > 0 && (
            <li data-advice="true" className={ceiling.some((f) => f.key === s.focusKey) ? 'on' : ''}>
              <span>{ceiling.length === 1 ? ceiling[0].text : `Ceiling: thin or not recorded in ${ceiling.length} parts. Fine unless a camera hangs there.`}</span>
              <div>
                <button type="button" className="r3-mini" onClick={() => layer.showMe(nextCeiling)}>
                  {ceiling.length > 1 && ceiling.some((f) => f.key === s.focusKey) ? 'Show the next part' : 'Show me'}
                </button>
              </div>
            </li>
          )}
        </ul>
      )}
      {s.coverage!.moreFindings > 0 && <p className="r3-capture-note">{`${s.coverage!.moreFindings} smaller ${s.coverage!.moreFindings === 1 ? 'part' : 'parts'} not listed.`}</p>}
      {sum.dismissed.length > 0 && (
        <ul className="r3-findings r3-findings-off">
          {sum.dismissed.map((f) => (
            <li key={f.key}>
              <span>{`${f.text.split(':')[0]}: marked as an opening`}</span>
              <div>
                <button type="button" className="r3-mini" onClick={() => layer.dismiss(f.key, false)}>
                  Undo
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <label className="r3-capture-cells">
        <input type="checkbox" checked={s.cellsOn} onChange={(e) => layer.setCellsOn(e.target.checked)} />
        <span>Show every thin or missing part on the walls</span>
      </label>
      <p className="r3-capture-legend">
        <i data-k="empty" /> not recorded <i data-k="thin" /> thin. "Show me" marks one part in the Scan look.
      </p>
    </div>
  );
}

function LineUpBox({ layer, s }: { layer: ScanLayer; s: ScanState }) {
  const l = s.lineUp!;
  const room = s.room!;
  const set = (next: LineUp) => layer.setLineUp(next);
  const fit = s.fit?.fit;
  const fromFit = !!s.fit && sameLineUp(l, s.fit.lineUp);
  const fromSaved = !!s.saved && sameLineUp(l, s.saved);
  return (
    <div className="r3-capture-block">
      <h3>Line-up</h3>
      <p className="r3-capture-note">{`Line the scan up to the room size in the Design: ${roomSizeText(room)}, ${Math.round(room.ceilingFt * 10) / 10} ft high.`}</p>
      <p className="r3-capture-note">
        {fromSaved
          ? 'Using the saved line-up for this scan.'
          : fromFit
            ? `Automatic fit, a first guess.${fit?.poor ? ` ${fit.note ?? ''}` : ' Check it by eye: it can land turned 180 degrees.'}`
            : s.accepted
              ? 'Line-up confirmed.'
              : 'Adjusted by hand.'}
      </p>
      {!s.lining ? (
        <button type="button" className="btn" onClick={() => layer.openLineUp(true)}>
          Open the line-up view
        </button>
      ) : (
        <>
          <p className="r3-capture-note">Drag the scan in the view to move it. Hold Shift and drag to turn it.</p>
          <div className="r3-nudge">
            <span>Turn</span>
            <button type="button" className="r3-mini" onClick={() => set(turn(l, -0.5, room))} aria-label="Turn left half a degree">
              -0.5°
            </button>
            <button type="button" className="r3-mini" onClick={() => set(turn(l, 0.5, room))} aria-label="Turn right half a degree">
              +0.5°
            </button>
            <button type="button" className="r3-mini" onClick={() => set(turn(l, -5, room))}>
              -5°
            </button>
            <button type="button" className="r3-mini" onClick={() => set(turn(l, 5, room))}>
              +5°
            </button>
            <button type="button" className="r3-mini" onClick={() => set(turn(l, 90, room))}>
              Turn 90 degrees
            </button>
            <button type="button" className="r3-mini" onClick={() => set(turn(l, 180, room))}>
              Turn 180 degrees
            </button>
          </div>
          <div className="r3-nudge">
            <span>Size</span>
            <button type="button" className="r3-mini" onClick={() => set(resize(l, 1 / 1.01, room))}>
              -1%
            </button>
            <button type="button" className="r3-mini" onClick={() => set(resize(l, 1.01, room))}>
              +1%
            </button>
            <button type="button" className="r3-mini" onClick={() => set(resize(l, 1 / 1.1, room))}>
              -10%
            </button>
            <button type="button" className="r3-mini" onClick={() => set(resize(l, 1.1, room))}>
              +10%
            </button>
            <em>{`${l.scale.toFixed(3)} ft per scan unit`}</em>
          </div>
          <div className="r3-nudge">
            <span>Move</span>
            <button type="button" className="r3-mini" onClick={() => set(shift(l, -0.25, 0))} aria-label="Move left">
              Left
            </button>
            <button type="button" className="r3-mini" onClick={() => set(shift(l, 0.25, 0))} aria-label="Move right">
              Right
            </button>
            <button type="button" className="r3-mini" onClick={() => set(shift(l, 0, -0.25))} aria-label="Move toward the front wall">
              Front
            </button>
            <button type="button" className="r3-mini" onClick={() => set(shift(l, 0, 0.25))} aria-label="Move toward the rear wall">
              Rear
            </button>
            <em>0.25 ft steps</em>
          </div>
          <FloorHint layer={layer} s={s} />
          <div className="r3-nudge">
            <span>Floor</span>
            <button type="button" className="r3-mini" onClick={() => set(lift(l, -0.1))}>
              Lower 0.1 ft
            </button>
            <button type="button" className="r3-mini" onClick={() => set(lift(l, 0.1))}>
              Raise 0.1 ft
            </button>
            <button type="button" className="r3-mini" onClick={() => set(lift(l, 0.5))}>
              Raise 0.5 ft
            </button>
          </div>
          <div className="r3-nudge">
            <span>Up</span>
            <button type="button" className="r3-mini" onClick={() => layer.setUpright(flipped(l.upright))}>
              Flip upright
            </button>
            <button type="button" className={`r3-mini${upAxisOf(l.upright) === 'y' ? ' on' : ''}`} aria-pressed={upAxisOf(l.upright) === 'y'} onClick={() => upAxisOf(l.upright) !== 'y' && layer.setUpright('y-up')}>
              Y is up
            </button>
            <button type="button" className={`r3-mini${upAxisOf(l.upright) === 'z' ? ' on' : ''}`} aria-pressed={upAxisOf(l.upright) === 'z'} onClick={() => upAxisOf(l.upright) !== 'z' && layer.setUpright('z-up')}>
              Z is up
            </button>
          </div>
          <p className="r3-capture-note">{`Turn ${(Math.round(l.yawDeg * 10) / 10).toFixed(1)} degrees, ${l.upright.replace('-', ' ')} in the file.`}{fit ? ` Automatic fit quality ${Math.round(fit.quality * 100)}%.` : ''}</p>
          <div className="r3-capture-actions">
            <button type="button" className="btn primary" onClick={() => layer.accept()}>
              Looks right
            </button>
            {s.saved && (
              <button type="button" className="btn" onClick={() => layer.resetToSaved()}>
                Back to the saved line-up
              </button>
            )}
            <button type="button" className="btn" onClick={() => layer.resetToFit()}>
              {s.saved ? 'Try the automatic fit' : 'Start again from the automatic fit'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/** Where the scan's floor sits, measured from the points, with a one-press fix. */
function FloorHint({ layer, s }: { layer: ScanLayer; s: ScanState }) {
  const f = s.floorFt;
  if (f === null || !s.lineUp) return <p className="r3-capture-note">The scan's floor is not clear yet. Line up the walls first.</p>;
  if (Math.abs(f) < 0.15) return <p className="r3-capture-note">The scan's floor sits on the room's floor.</p>;
  const ft = `${Math.abs(Math.round(f * 10) / 10)} ft`;
  return (
    <div className="r3-capture-warn">
      <span>{`The scan's floor sits ${ft} ${f > 0 ? 'above' : 'below'} the room's floor.`}</span>
      <div className="r3-capture-actions">
        <button type="button" className="btn" onClick={() => layer.setLineUp(lift(s.lineUp!, -f))}>
          Put the scan's floor on the floor
        </button>
      </div>
    </div>
  );
}

const sameLineUp = (a: LineUp, b: LineUp) =>
  a.upright === b.upright && Math.abs(a.yawDeg - b.yawDeg) < 1e-6 && Math.abs(a.scale - b.scale) < 1e-9 && Math.abs(a.offsetXFt - b.offsetXFt) < 1e-6 && Math.abs(a.offsetYFt - b.offsetYFt) < 1e-6 && Math.abs(a.floorHeight - b.floorHeight) < 1e-9;

function Import({ layer, s }: { layer: ScanLayer; s: ScanState }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) layer.importFile(f);
  };
  return (
    <div className="r3-capture-block">
      <h3>Import a scan</h3>
      <div
        className={`r3-drop${over ? ' over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        <span>Drop a .spz, .sog, .ply or .splat file here, or</span>
        <button type="button" className="btn" onClick={() => input.current?.click()}>
          Choose a file
        </button>
        <input
          ref={input}
          type="file"
          accept=".spz,.sog,.ply,.splat"
          aria-label="Scan file"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) layer.importFile(f);
            e.target.value = '';
          }}
        />
      </div>
      <p className="r3-capture-note">The file stays on this computer. It is read in this page, never uploaded, and never saved in the Design. Reloading the page forgets it.</p>
      <p className="r3-capture-note">This page does not turn a video into a scan. A scanning app on the phone or headset, or a processing step on a computer, makes the scan file.</p>
      {s.pendingHuge && (
        <div className="r3-capture-warn">
          <span>{`${s.pendingHuge.name} is ${sizeText(s.pendingHuge.bytes)}. Files over 150 MB load slowly and can run out of memory.`}</span>
          <div className="r3-capture-actions">
            <button type="button" className="btn" onClick={() => layer.confirmHuge(true)}>
              Load anyway
            </button>
            <button type="button" className="btn" onClick={() => layer.confirmHuge(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {s.error && s.splats > 0 && <p className="r3-capture-error">{s.error}</p>}
    </div>
  );
}

function Protocol({ open }: { open: boolean }) {
  return (
    <details className="r3-capture-block r3-protocol" open={open}>
      <summary>
        <h3>How to record the room</h3>
      </summary>
      <p className="r3-capture-note">With a phone (a slow video or a scanning app) or a headset scan.</p>
      <ol>
        <li>Turn the lights on. Clear people out of the room.</li>
        <li>Walk slowly around the edge of the room, facing the centre.</li>
        <li>Walk around again facing each wall in turn.</li>
        <li>Stop at every corner and sweep slowly from floor to ceiling and back.</li>
        <li>Overlap each pass with the last one. Move slowly, no quick turns.</li>
        <li>Get close-ups of the places cameras will hang, and of the things they must see: the table, the screen, the board.</li>
      </ol>
      <p className="r3-capture-note">Turn the recording into a scan file with a scanning app, then import it here. If the coverage check lists a part to record again, go back and record just that part.</p>
    </details>
  );
}
