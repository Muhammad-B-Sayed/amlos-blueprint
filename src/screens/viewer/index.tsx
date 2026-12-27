// The trainee's screen. Task U3. Follows the Mode the trainer picks in the room control app.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../../state';
import { AppWindow, Button, CallToAction, Chip, Segmented, SidePanel, Toolbar, ToolbarButton } from '../../ui/kit';
import { operatorWord } from '../../ui/grid';
import { SimTile } from '../../ui/tiles';
import { LiveViewerGrid } from './LiveGrid';
import { useTabTitle } from './tabTitle';
import { resetViewerLayout } from './reset';
import './viewer.css';

type Panel = 'views' | 'layout' | null;

export default function ViewerScreen() {
  const design = useStore((s) => s.liveDesign);
  const liveStatus = useStore((s) => s.liveStatus);
  const mode = useStore((s) => s.liveMode);
  const tiles = useStore((s) => s.liveTiles);
  const permission = useStore((s) => s.viewerPermission);
  const roleId = useStore((s) => s.viewerRoleId);
  const viewerPlace = useStore((s) => s.viewerPlace);
  const viewerEnlarge = useStore((s) => s.viewerEnlarge);
  const setViewerRole = useStore((s) => s.setViewerRole);

  const [panel, setPanel] = useState<Panel>('views');
  const [left, setLeft] = useState(false);
  const fullscreen = useFullscreen();
  const nextSlot = useRef(0);

  const scene = useMemo(() => design.scenes.find((s) => s.id === mode?.sceneId), [design, mode]);
  const viewerRoles = useMemo(() => design.roles.filter((r) => r.app === 'viewer'), [design]);
  const role = viewerRoles.find((r) => r.id === roleId);
  const label = (id: string) => design.sources.find((s) => s.id === id)?.label ?? id;

  const freeTiles = tiles.filter((t) => !t.pinned);
  const pinnedTiles = tiles.filter((t) => t.pinned);
  const onScreen = new Set(tiles.map((t) => t.sourceId));
  const offered = (mode?.offeredSourceIds ?? []).map((id) => design.sources.find((s) => s.id === id)).filter((s) => s !== undefined);
  const isDefault = !tiles.some((t) => t.enlarged || (scene?.tiles[t.slot] && scene.tiles[t.slot].sourceId !== t.sourceId));

  // The Layout panel only makes sense in Arrange.
  const showPanel: Panel = panel === 'layout' && permission !== 'arrange' ? null : panel;

  function addToScreen(sourceId: string) {
    if (freeTiles.length === 0) return;
    // Fill free tiles in turn, like the mock, skipping the enlarged one so the big picture stays put.
    const candidates = freeTiles.filter((t) => !t.enlarged);
    const pool = candidates.length ? candidates : freeTiles;
    const target = pool[nextSlot.current % pool.length];
    nextSlot.current += 1;
    viewerPlace(sourceId, target.slot);
  }

  const modeNotice = useModeNotice(design.id, mode?.id, mode?.label);

  const togglePanel = (p: Exclude<Panel, null>) => setPanel(showPanel === p ? null : p);
  const roleWords = role?.label ?? 'Viewer';
  const boss = operatorWord(design);
  const NOTE = { locked: `set by your ${boss}`, choose: 'yours to choose', arrange: 'yours to arrange' } as const;

  // The delivered screen carries the customer's name, in the window and on the browser tab.
  useTabTitle(`${design.brand.name}, ${roleWords}'s screen`);
  // Before any sign-off this page is the Designer's own preview. After it, it is what a Viewer gets:
  // no version, no word about drafts, and no way to step into another Role.
  const preview = liveStatus === 'preview';

  return (
    <AppWindow
      title={design.brand.name}
      subtitle={`${roleWords}'s screen`}
      markIcon="shield"
      markColor="#0f8a4b"
      center={
        preview && viewerRoles.length > 1 ? (
          <Segmented options={viewerRoles.map((r) => ({ id: r.id, label: `Watch as ${r.label}` }))} value={roleId ?? ''} onChange={setViewerRole} />
        ) : undefined
      }
      right={
        <>
          {preview && <span className="sub">{`Previewing draft ${design.version}`}</span>}
          <Chip>{mode?.label ?? 'No Mode'}</Chip>
        </>
      }
      panel={
        left || !showPanel ? undefined : showPanel === 'views' ? (
          <SidePanel title="Views" note={NOTE[permission]} narrow>
            <div className="views">
              {permission === 'locked' ? (
                <div className="hint">Your {boss} has set this screen for {mode?.label ?? 'this Mode'}. It changes when they switch Mode.</div>
              ) : (
                <>
                  {offered.length === 0 && <div className="hint">No extra Views are offered in {mode?.label ?? 'this Mode'}.</div>}
                  {offered.map((src) => (
                    <div key={src.id} className="view">
                      <div className="tile">
                        <SimTile source={src} animated={false} />
                      </div>
                      <div>
                        <b>{src.label}</b>
                        {onScreen.has(src.id) ? (
                          <span>On screen</span>
                        ) : freeTiles.length > 0 ? (
                          <button type="button" onClick={() => addToScreen(src.id)}>
                            Add to screen
                          </button>
                        ) : (
                          <span>No free tile</span>
                        )}
                      </div>
                    </div>
                  ))}
                  {pinnedTiles.length > 0 && (
                    <div className="hint">
                      {joinWords(pinnedTiles.map((t) => label(t.sourceId)))} {pinnedTiles.length === 1 ? 'is' : 'are'} pinned by your {boss}.
                    </div>
                  )}
                  {freeTiles.length > 0 && (
                    <div className="hint">
                      {permission === 'arrange'
                        ? 'Use Swap on a tile to change it. Drag a tile onto another to trade places, or enlarge one.'
                        : 'Use Swap on a tile to change what it shows.'}
                    </div>
                  )}
                </>
              )}
            </div>
          </SidePanel>
        ) : (
          <SidePanel title="Layout" note="only on your screen" narrow>
            <div className="views">
              <Button primary={!tiles.some((t) => t.enlarged)} onClick={() => viewerEnlarge(null)}>
                Equal size
              </Button>
              {freeTiles.map((t) => (
                <Button key={t.slot} primary={t.enlarged} onClick={() => viewerEnlarge(t.slot)}>
                  {t.enlarged ? `Make ${label(t.sourceId)} smaller` : `Enlarge ${label(t.sourceId)}`}
                </Button>
              ))}
              {pinnedTiles.length > 0 && <div className="hint">Pinned tiles keep their size. An enlarged tile only takes space from the other free tiles.</div>}
            </div>
          </SidePanel>
        )
      }
      toolbar={
        left ? undefined : (
          <Toolbar
            middle={
              <>
                <ToolbarButton icon="eye" label="Views" active={showPanel === 'views'} onClick={() => togglePanel('views')} count={permission === 'locked' ? undefined : offered.length} countTone="quiet" />
                {permission === 'arrange' && <ToolbarButton icon="grid" label="Layout" active={showPanel === 'layout'} onClick={() => togglePanel('layout')} />}
                {permission !== 'locked' && <ToolbarButton icon="reset" label="Reset" onClick={resetViewerLayout} disabled={isDefault} />}
                {fullscreen.supported && <ToolbarButton icon="expand" label={fullscreen.on ? 'Exit full screen' : 'Full screen'} active={fullscreen.on} onClick={fullscreen.toggle} />}
              </>
            }
            right={
              <CallToAction tone="leave" onClick={() => setLeft(true)}>
                Leave
              </CallToAction>
            }
          />
        )
      }
    >
      {left ? (
        <div className="v-left">
          <div>
            <b>You left the session.</b>
            <div className="hint">Your own arrangement is kept for when you come back.</div>
            <CallToAction onClick={() => setLeft(false)}>Rejoin</CallToAction>
          </div>
        </div>
      ) : (
        <>
          <LiveViewerGrid interactive />
          {modeNotice && (
            <div className="v-notice" key={modeNotice.key} aria-hidden="true">
              Your {boss} switched to {modeNotice.label}
            </div>
          )}
          {/* Always in the page, so a screen reader hears the Mode change. */}
          <div className="sr-only" role="status">
            {modeNotice ? `Your ${boss} switched to ${modeNotice.label}` : ''}
          </div>
        </>
      )}
    </AppWindow>
  );
}

/** "Your trainer switched to Briefing" for two seconds after the Mode changes. Not on first load or a new Design. */
function useModeNotice(designId: string, modeId: string | undefined, label: string | undefined) {
  const [notice, setNotice] = useState<{ key: number; label: string } | null>(null);
  const last = useRef({ designId, modeId });
  useEffect(() => {
    const prev = last.current;
    last.current = { designId, modeId };
    if (prev.designId !== designId || prev.modeId === modeId || !label) return;
    setNotice({ key: Date.now(), label });
    const t = window.setTimeout(() => setNotice(null), 2000);
    return () => window.clearTimeout(t);
  }, [designId, modeId, label]);
  return notice;
}

function joinWords(words: string[]): string {
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/** Full screen for the whole page, following Escape and the browser's own controls. */
function useFullscreen() {
  const [on, setOn] = useState(false);
  const supported = typeof document !== 'undefined' && !!document.documentElement?.requestFullscreen;
  useEffect(() => {
    const sync = () => setOn(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', sync);
    sync();
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const toggle = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void document.documentElement.requestFullscreen().catch(() => {});
  };
  return { on, supported, toggle };
}
