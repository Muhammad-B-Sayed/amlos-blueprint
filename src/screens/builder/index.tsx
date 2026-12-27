// The builder: the preview on the left, conversation with the assistant on the right.
// Everything reads from the store; every control changes it.
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { diffDesigns, viewerScreenLabel } from '../../approval';
import type { Design } from '../../contract';
import { TEMPLATE_LABELS } from '../../fixtures';
import { draftModeIdOf, useStore } from '../../state';
import { APP_NAME, AppWindow, Button, CallToAction, Chip, Icon, Segmented, navigate, tabKeys, type IconName } from '../../ui/kit';
import { ViewerGrid } from '../../ui/grid';
import { CameraView, defaultCameraId } from '../../ui/camview';
import { RoomPlan } from '../../ui/plan';
import { ChecksList } from './Checks';
import { Conversation } from './Conversation';
import { appHref, approvalBlock, changedSourceIds, checksHeadline, statusChip } from './logic';
import { ToolPanel, type PanelId } from './ToolPanels';
import './builder.css';

// The 3D room pulls in three.js, so it loads only when its tab opens.
const Room3D = lazy(() => import('../../ui/room3d/Room3D'));

export type BuilderTab = 'screen' | 'plan' | 'room3d' | 'camera' | 'checks';
const TABS: { id: BuilderTab; label: string }[] = [
  { id: 'screen', label: 'Screen' },
  { id: 'plan', label: 'Room plan' },
  { id: 'room3d', label: '3D room' },
  { id: 'camera', label: 'Camera view' },
  { id: 'checks', label: 'Checks' },
];

/** With a failed Check the preview pane opens on the camera that shows it; otherwise on the trainee's screen. */
const firstTab = (failCount: number): BuilderTab => (failCount > 0 ? 'camera' : 'screen');

export default function BuilderScreen({ initialTab }: { initialTab?: BuilderTab } = {}) {
  const design = useStore((s) => s.design);
  const phase = useStore((s) => s.phase);
  const failCount = useStore((s) => s.failCount);
  const checks = useStore((s) => s.checks);
  const chooseFix = useStore((s) => s.chooseFix);
  // A new description was sent from the start screen and its Design is not here yet. Whatever Design the store
  // still holds is from before, so only the conversation shows.
  const pending = phase === 'drafting' || phase === 'asking';

  const [tab, setTab] = useState<BuilderTab>(() => initialTab ?? firstTab(useStore.getState().failCount));
  const [pickedCamId, setPickedCamId] = useState<string | null>(null);

  useEffect(() => setPickedCamId(null), [design.id]);

  // When the first Design arrives, open the pane where its problem shows.
  const wasPending = useRef(pending);
  useEffect(() => {
    if (wasPending.current && !pending) {
      setTab(firstTab(useStore.getState().failCount));
      setPickedCamId(null);
    }
    wasPending.current = pending;
  }, [pending]);

  // After a fix its button is gone, so keyboard focus moves to the Check status instead of being lost.
  const statusRef = useRef<HTMLButtonElement>(null);
  const focusStatus = useRef(false);
  useEffect(() => {
    if (!focusStatus.current) return;
    focusStatus.current = false;
    statusRef.current?.focus();
  }, [checks]);

  const showCamera = useCallback((camId: string) => {
    setPickedCamId(camId);
    setTab('camera');
  }, []);

  // The 3D room shows a fix's result itself, so a fix applied there keeps that tab open.
  const tabRef = useRef(tab);
  tabRef.current = tab;

  // Choose a fix, then show the camera that now frames what changed, so the result is in the same place as the problem.
  const fix = useCallback(
    (fixId: string) => {
      const before = useStore.getState().design;
      focusStatus.current = true;
      chooseFix(fixId);
      const after = useStore.getState().design;
      if (after === before) return;
      const changed = changedSourceIds(before, after);
      const src = after.sources.find((s) => changed.has(s.id) && s.cameraId && after.cameras.some((c) => c.id === s.cameraId));
      if (src?.cameraId && tabRef.current === 'room3d') setPickedCamId(src.cameraId);
      else if (src?.cameraId) showCamera(src.cameraId);
    },
    [chooseFix, showCamera],
  );

  const chip = statusChip(design);
  const block = approvalBlock(design, failCount);

  return (
    <AppWindow
      title={APP_NAME}
      subtitle={pending ? 'New Design' : `${design.brand.name}, ${TEMPLATE_LABELS[design.template].toLowerCase()}`}
      right={
        pending ? (
          <Chip dot="blue">Designing</Chip>
        ) : (
          <>
            <Chip dot={chip.dot}>
              <span data-testid="design-status">{chip.text}</span>
            </Chip>
            <DeliveredApps design={design} />
            <ApprovalAction design={design} block={block} />
          </>
        )
      }
    >
      <div className={pending ? 'bt solo' : 'bt'}>
        <Conversation pending={pending} onFix={fix} onShowCamera={showCamera} />
        {!pending && (
          <BuildPane tab={tab} setTab={setTab} pickedCamId={pickedCamId} setPickedCamId={setPickedCamId} onFix={fix} showCamera={showCamera} statusRef={statusRef} />
        )}
      </div>
    </AppWindow>
  );
}

/** These two are not parts of the design tool. They open what the room's people get, each in its own tab. */
function DeliveredApps({ design }: { design: Design }) {
  return (
    <span className="bld-apps" role="group" aria-label="The delivered apps, each opens in a new tab">
      <span className="bld-apps-cap" aria-hidden="true">
        Delivered apps
      </span>
      <button type="button" className="bt-app" onClick={() => window.open(appHref('room'), '_blank')}>
        <Icon name="video" small />
        Room control
      </button>
      <button type="button" className="bt-app" onClick={() => window.open(appHref('viewer'), '_blank')}>
        <Icon name="grid" small />
        {viewerScreenLabel(design)}
      </button>
    </span>
  );
}

function ApprovalAction({ design, block }: { design: Design; block: string | null }) {
  const canSend = useStore((s) => s.canSendForApproval && !s.busy);
  const sendForApproval = useStore((s) => s.sendForApproval);
  return (
    <span className="bt-send">
      {block && (
        <span className="bld-reason" id="bld-reason">
          {block}
        </span>
      )}
      {design.status !== 'draft' ? (
        <CallToAction onClick={() => navigate('approval')}>Open approval</CallToAction>
      ) : (
        <CallToAction
          disabled={!canSend}
          describedBy={block ? 'bld-reason' : undefined}
          onClick={() => {
            sendForApproval();
            navigate('approval');
          }}
        >
          Send for approval
        </CallToAction>
      )}
    </span>
  );
}

type BuildPaneProps = {
  tab: BuilderTab;
  setTab: (t: BuilderTab) => void;
  pickedCamId: string | null;
  setPickedCamId: (id: string) => void;
  onFix: (id: string) => void;
  showCamera: (id: string) => void;
  statusRef: React.RefObject<HTMLButtonElement | null>;
};

/** What you are building: the trainee's screen, the room plan, a camera's view or the Checks, one at a time. */
function BuildPane({ tab, setTab, pickedCamId, setPickedCamId, onFix, showCamera, statusRef }: BuildPaneProps) {
  const design = useStore((s) => s.design);
  const modeId = useStore(draftModeIdOf);
  const setMode = useStore((s) => s.setDraftMode);
  const checks = useStore((s) => s.checks);
  const failCount = useStore((s) => s.failCount);
  const warnCount = useStore((s) => s.warnCount);
  const applyRoomEdit = useStore((s) => s.applyRoomEdit);
  const [panel, setPanel] = useState<PanelId | null>(null);

  useEffect(() => {
    if (!panel) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setPanel(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [panel]);

  const mode = design.modes.find((m) => m.id === modeId) ?? design.modes[0];
  const sceneId = mode?.sceneId ?? '';
  const activeCamId = pickedCamId && design.cameras.some((c) => c.id === pickedCamId) ? pickedCamId : defaultCameraId(design, checks, sceneId);
  const recent = useRecentChange(design);
  // The camera that now frames what changed, so the Designer can look at the result of a change.
  const recentCam = useMemo(() => {
    if (!recent) return undefined;
    const src = design.sources.find((s) => recent.sourceIds.has(s.id) && s.cameraId);
    return src?.cameraId ? design.cameras.find((c) => c.id === src.cameraId) : undefined;
  }, [recent, design]);
  const tilesInMode = design.scenes.find((s) => s.id === sceneId)?.tiles.length ?? 0;
  const head = checksHeadline(failCount, warnCount);
  const toggle = (id: PanelId) => setPanel((p) => (p === id ? null : id));
  const { widthFt: w, depthFt: d, ceilingFt: c } = design.room;
  const tools: { id: PanelId; icon: IconName; label: string; count?: number }[] = [
    { id: 'template', icon: 'file', label: 'Template' },
    { id: 'logo', icon: 'image', label: 'Logo' },
    { id: 'cameras', icon: 'cam', label: 'Cameras', count: design.cameras.length },
    { id: 'views', icon: 'eye', label: 'Views', count: tilesInMode },
    { id: 'modes', icon: 'layers', label: 'Modes', count: design.modes.length },
  ];

  return (
    <section className="bt-build" aria-label="What you are building">
      <div className="bt-build-head">
        <div className="bt-mode">
          <span className="bt-cap">Mode</span>
          <Segmented options={design.modes.map((m) => ({ id: m.id, label: m.label }))} value={mode?.id ?? ''} onChange={setMode} />
        </div>
        <div className="bt-tools" role="group" aria-label="Design settings">
          {tools.map((t) => (
            <button key={t.id} type="button" className={panel === t.id ? 'bt-tool on' : 'bt-tool'} aria-expanded={panel === t.id} onClick={() => toggle(t.id)}>
              <Icon name={t.icon} small />
              {t.label}
              {t.count !== undefined && <span className="bt-count">{t.count}</span>}
            </button>
          ))}
        </div>
      </div>
      <div className="bt-tabrow">
        <div className="bt-tabs" role="tablist" aria-label="What to show" onKeyDown={(e) => tabKeys(e, TABS.map((t) => t.id), tab, (id) => setTab(id as BuilderTab))}>
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`bt-tab-${t.id}`}
              aria-controls="bt-tabpanel"
              aria-selected={tab === t.id}
              tabIndex={tab === t.id ? 0 : -1}
              className={tab === t.id ? 'on' : ''}
              onClick={() => setTab(t.id)}
            >
              {t.label}
              {t.id === 'checks' && failCount > 0 && (
                <span className="bt-fails" aria-label={`, ${failCount} failed`}>
                  {failCount}
                </span>
              )}
            </button>
          ))}
        </div>
        <div className="bt-status-wrap" role="status">
          <button type="button" ref={statusRef} className={`bt-status ${head.tone}`} onClick={() => setTab('checks')} aria-label={`${head.text}. Open Checks`}>
            <i aria-hidden="true" />
            {head.text}
          </button>
        </div>
      </div>

      <div className="bt-tabpanel" id="bt-tabpanel" role="tabpanel" aria-labelledby={`bt-tab-${tab}`}>
        {tab === 'screen' && (
          <div className="bt-screen">
            <div className="bt-window">
              <div className="bt-window-bar">
                <span className="bt-window-dots" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                {`${viewerScreenLabel(design)}, ${mode?.label ?? 'no Mode'}. Preview.`}
              </div>
              <div className="bt-window-body">
                <ViewerGrid interactive={false} />
              </div>
            </div>
          </div>
        )}
        {tab === 'plan' && (
          <div className="bld-sheet">
            <div className="bld-sheet-head">
              <span className="bld-sheet-title">{`Room plan, ${w} by ${d} ft, ${c} ft ceiling`}</span>
            </div>
            <div className="bld-sheet-body">
              <div className="bld-plan">{mode && <RoomPlan design={design} sceneId={mode.sceneId} checks={checks} />}</div>
            </div>
          </div>
        )}
        {tab === 'room3d' && mode && (
          <Suspense fallback={<div className="bld-sheet dark" style={{ alignItems: 'center', justifyContent: 'center', color: 'var(--dim)' }}>Loading 3D</div>}>
            <Room3D initialClean design={design} checks={checks} sceneId={mode.sceneId} onChange={applyRoomEdit} />
          </Suspense>
        )}
        {tab === 'camera' && (
          <div className="bld-sheet dark">
            <div className="bld-sheet-head">
              <span className="bld-sheet-title">{`Camera view, ${mode?.label ?? 'no Mode'}`}</span>
              {design.cameras.length > 0 && (
                <div className="bld-cam-pick" role="group" aria-label="Choose camera">
                  {design.cameras.map((cam) => (
                    <button key={cam.id} type="button" className={cam.id === activeCamId ? 'on' : ''} aria-pressed={cam.id === activeCamId} onClick={() => setPickedCamId(cam.id)}>
                      {cam.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="bld-sheet-body">{mode && <CameraView design={design} sceneId={mode.sceneId} cameraId={activeCamId} checks={checks} />}</div>
          </div>
        )}
        {tab === 'checks' && <ChecksList onFix={onFix} />}
      </div>

      {/* Its own row under the content, so it never covers it. It stays as "Last change" once the first few seconds pass. */}
      {recent && recent.lines.length > 0 && (
        <div className={recent.fresh ? 'bld-changed fresh' : 'bld-changed'} role="status">
          <span>
            <b>{recent.fresh ? 'Changed just now' : 'Last change'}</b>
            {recent.lines.slice(0, 2).join(' ')}
            {recent.lines.length > 2 && ` And ${recent.lines.length - 2} more.`}
          </span>
          {recentCam && (tab !== 'camera' || activeCamId !== recentCam.id) && (
            <Button primary onClick={() => showCamera(recentCam.id)}>
              See {recentCam.label}'s view
            </Button>
          )}
        </div>
      )}

      {panel && (
        <ToolPanel
          id={panel}
          onClose={() => setPanel(null)}
          onViewCamera={(id) => {
            setPanel(null);
            showCamera(id);
          }}
        />
      )}
    </section>
  );
}

type RecentChange = { lines: string[]; sourceIds: Set<string>; fresh: boolean };

/** What the last change did. It is marked fresh for a few seconds, then stays as a quiet "Last change" line. */
function useRecentChange(design: Design): RecentChange | null {
  const prev = useRef(design);
  const [recent, setRecent] = useState<RecentChange | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = design;
    if (before === design) return;
    if (before.id !== design.id || before.template !== design.template) {
      setRecent(null);
      return;
    }
    const lines = diffDesigns(before, design);
    const sourceIds = changedSourceIds(before, design);
    if (lines.length > 0 || sourceIds.size > 0) setRecent({ lines, sourceIds, fresh: true });
  }, [design]);
  useEffect(() => {
    if (!recent?.fresh) return;
    const t = window.setTimeout(() => setRecent((r) => (r ? { ...r, fresh: false } : r)), 12_000);
    return () => window.clearTimeout(t);
  }, [recent]);
  return recent;
}
