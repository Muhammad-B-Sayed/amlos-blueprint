// U4. The trainer's room control app: switch Mode, see what trainees see, check each camera, fix a picture mid-session.
// It never edits the Design. Mode, refocus and zoom nudge are live room state.
import { useEffect, useMemo, useState } from 'react';
import type { Camera, Design, Mode } from '../../contract';
import { roomZoom, useStore } from '../../state';
import { AppWindow, Chip, Icon, SidePanel, TileFrame, Toolbar, ToolbarButton } from '../../ui/kit';
import { REFOCUS_MS } from '../../ui/grid';
import { LiveCameraPicture, LiveViewerGrid } from '../viewer/LiveGrid';
import { LiveNotice } from '../viewer/LiveNotice';
import { useTabTitle } from '../viewer/tabTitle';
import {
  ZOOM_MAX,
  ZOOM_MIN,
  ZOOM_STEP,
  canNudge,
  framingFor,
  framingWords,
  modeSummary,
  permissionLines,
  plural,
  refocusedWords,
  stillSource,
  zoomFixedReason,
  zoomText,
} from './model';
import './room-control.css';

/** The clock, ticking every 15 seconds, so "Refocused just now" ages. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(t);
  }, []);
  return now;
}

function ModeButtons({ design, mode, who }: { design: Design; mode: Mode | undefined; who: string }) {
  const setMode = useStore((s) => s.setMode);
  return (
    <div className="rc-modes" role="group" aria-label="Mode">
      {design.modes.map((m) => {
        const on = m.id === mode?.id;
        return (
          <button key={m.id} type="button" className={on ? 'rc-mode on' : 'rc-mode'} aria-pressed={on} onClick={() => setMode(m.id)}>
            <span className="rc-mode-label">{m.label}</span>
            <small>{on ? `On ${who} screens now` : `Switch to ${m.label}`}</small>
            <small className="rc-mode-sum">{modeSummary(design, m)}</small>
          </button>
        );
      })}
    </div>
  );
}

/** A small still of what the camera frames in this Mode, or a camera icon when it frames nothing. */
function CameraStill({ design, camera, mode }: { design: Design; camera: Camera; mode: Mode | undefined }) {
  const still = stillSource(design, camera, mode);
  return (
    <div className="rc-still">
      {still ? (
        <TileFrame name={still.label}>
          <LiveCameraPicture source={still} animated={false} />
        </TileFrame>
      ) : (
        <div className="rc-still-none">
          <Icon name="cam" />
        </div>
      )}
    </div>
  );
}

function FixCamera({ design, camera, mode, now }: { design: Design; camera: Camera; mode: Mode | undefined; now: number }) {
  const refocus = useStore((s) => s.refocus);
  const nudgeZoom = useStore((s) => s.nudgeZoom);
  const zoom = useStore((s) => roomZoom(s, camera.id));
  const offset = useStore((s) => s.cameraLive[camera.id]?.zoomOffset ?? 0);
  const refocusedAt = useStore((s) => s.cameraLive[camera.id]?.refocusedAt ?? null);
  const nudge = canNudge(camera, mode);
  const fixedReason = zoomFixedReason(design, camera, mode);
  const refocused = refocusedWords(refocusedAt, now);
  // While the tiles still show "Refocusing", say the same here. Success comes after.
  // Worked out while drawing, so success is never shown first. The timer only redraws when the tiles finish.
  const focusing = refocusedAt !== null && Date.now() - refocusedAt < REFOCUS_MS;
  const [, redraw] = useState(0);
  useEffect(() => {
    if (refocusedAt === null) return;
    const left = REFOCUS_MS - (Date.now() - refocusedAt);
    if (left <= 0) return;
    const t = window.setTimeout(() => redraw((n) => n + 1), left + 20);
    return () => window.clearTimeout(t);
  }, [refocusedAt]);
  return (
    <section className="rc-fix" aria-label={`Fix ${camera.label}`}>
      <div className="rc-fix-head">
        <CameraStill design={design} camera={camera} mode={mode} />
        <div className="rc-fix-name">
          <b>{camera.label}</b>
          <span>{framingWords(design, camera, mode)}</span>
        </div>
        {!nudge && (
          <div className="rc-cam-zoom" title="Zoom the camera holds now">
            <b>{zoomText(zoom)}</b>
            <small>{offset ? `nudged ${offset > 0 ? '+' : ''}${offset.toFixed(1)}x` : 'as designed'}</small>
          </div>
        )}
      </div>
      <div className="rc-fix-row">
        <button
          type="button"
          className="rc-big"
          aria-label={`Refocus ${camera.label}`}
          title="Refocus from this app is assumed until the SDK confirms it. The approval page lists it."
          onClick={() => refocus(camera.id)}
        >
          <Icon name="focus" />
          Refocus
        </button>
        <span role="status">
          {focusing ? (
            <span className="rc-done going">Refocusing…</span>
          ) : (
            refocused && (
              <span className="rc-done">
                <Icon name="check" small />
                {refocused}
              </span>
            )
          )}
        </span>
      </div>
      {nudge ? (
        <div className="rc-fix-row">
          <button
            type="button"
            className="rc-big sq"
            aria-label={`Zoom ${camera.label} out by ${ZOOM_STEP}`}
            disabled={zoom === null || zoom <= ZOOM_MIN}
            onClick={() => nudgeZoom(camera.id, -ZOOM_STEP)}
          >
            <Icon name="minus" />
          </button>
          <span className="rc-zoom-now">
            <b>{zoomText(zoom)}</b>
            <small>{offset ? `nudged ${offset > 0 ? '+' : ''}${offset.toFixed(1)}x` : 'as designed'}</small>
          </span>
          <button
            type="button"
            className="rc-big sq"
            aria-label={`Zoom ${camera.label} in by ${ZOOM_STEP}`}
            disabled={zoom === null || zoom >= ZOOM_MAX}
            onClick={() => nudgeZoom(camera.id, ZOOM_STEP)}
          >
            <Icon name="plus" />
          </button>
          {offset !== 0 && (
            <button type="button" className="btn" onClick={() => nudgeZoom(camera.id, -offset)}>
              Back to {zoomText(zoom === null ? null : zoom - offset)}
            </button>
          )}
        </div>
      ) : (
        <div className="hint">{fixedReason}</div>
      )}
    </section>
  );
}

export default function RoomControlScreen() {
  const design = useStore((s) => s.liveDesign);
  const mode = useStore((s) => s.liveMode);
  const liveStatus = useStore((s) => s.liveStatus);
  const viewerRoleId = useStore((s) => s.viewerRoleId);
  const now = useNow();
  const lines = useMemo(() => permissionLines(design, mode), [design, mode]);
  const watching = design.roles.find((r) => r.id === viewerRoleId);
  const who = watching ? plural(watching.label).toLowerCase() : 'viewers';
  const whoOne = watching ? watching.label.toLowerCase() : 'viewer';
  const shownLine = lines.find((l) => l.role.id === viewerRoleId) ?? lines[0];
  const otherLines = lines.filter((l) => l !== shownLine);

  const panel = (
    <SidePanel title="Cameras" note="If a picture looks wrong">
      <div className="rc-fixes" id="rc-fix-panel">
        {design.cameras.map((c) => (
          <FixCamera key={c.id} design={design} camera={c} mode={mode} now={now} />
        ))}
        <p className="hint">
          Changes here last for this session only. The approved setup stays as it is.
        </p>
      </div>
    </SidePanel>
  );

  const toolbar = (
    <Toolbar
      left={
        <ToolbarButton
          icon="eye"
          label={`${watching?.label ?? 'Viewer'}'s screen`}
          onClick={() => window.open(`${window.location.pathname}${window.location.search}#/viewer`, '_blank')}
        />
      }
      middle={
        // Only a phone-width window needs a way down to the cameras: wider ones show them beside the stage.
        <span className="rc-narrow-only">
          <ToolbarButton icon="focus" label="Cameras" onClick={() => document.getElementById('rc-fix-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} />
        </span>
      }
      right={
        <Chip dot={liveStatus === 'preview' ? null : 'green'}>
          {liveStatus === 'preview' ? `Previewing draft ${design.version}` : `Approved version ${design.version}`}
        </Chip>
      }
    />
  );

  useTabTitle(`${design.brand.name}, room control`);

  return (
    <div className="rc">
      <AppWindow
        title={design.brand.name}
        subtitle="Room control"
        markIcon="cam"
        right={
          <>
            {mode && <Chip dot="blue">{mode.label}</Chip>}
            <LiveNotice />
          </>
        }
        panel={panel}
        toolbar={toolbar}
      >
        <ModeButtons design={design} mode={mode} who={whoOne} />

        <div className="rc-live">
          <div className="rc-live-main">
            <div className="rc-section">
              <h2>{`What ${who} see now`}</h2>
              {shownLine && (
                <span className={`rc-perm ${shownLine.permission}`}>
                  <Icon name={shownLine.permission === 'locked' ? 'lock' : 'grid'} small />
                  {shownLine.text}
                </span>
              )}
            </div>
            {otherLines.map((l) => (
              <div key={l.role.id} className="hint">
                {l.text}.
              </div>
            ))}
            <div className="rc-preview">
              <div className="rc-preview-frame">
                <LiveViewerGrid interactive={false} />
              </div>
            </div>
          </div>
        </div>
      </AppWindow>
    </div>
  );
}
