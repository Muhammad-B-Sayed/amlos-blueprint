import { create } from 'zustand';
import { DesignSchema, isQuestions, type AgentTurn, type CheckResult, type Design, type DraftDesign, type EditDesign, type Mode, type Permission, type Template } from '../contract';
import { FIXTURES, fixtureFor } from '../fixtures';
import { READY_LOGOS } from '../fixtures/logos';
import { runChecks } from '../checks';
import { proposeFixes } from '../fixes';
import { diffDesigns } from '../approval/diff';
import type {
  ChatMessage,
  DerivedState,
  FixOffer,
  LiveStatus,
  PersistedState,
  Store,
  ViewerLayout,
  ViewerTile,
} from './types';

export const STORAGE_KEY = 'sightline-state-v2';
export const TAB_KEY = 'sightline-tab-v2';
export const LOGO_ASSET_ID = 'asset-logo';
const MAX_QUESTIONS = 2;
const ZOOM_MIN = 1;
const ZOOM_MAX = 20;

// ---------- storage, safe in tests and private windows ----------

const memory = new Map<string, string>();
type Area = 'shared' | 'tab';
function area(which: Area): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    return (which === 'shared' ? window.localStorage : window.sessionStorage) ?? null;
  } catch {
    return null;
  }
}
const storage = {
  get(key: string, which: Area = 'shared'): string | null {
    try {
      const a = area(which);
      if (a) return a.getItem(key);
    } catch {
      /* fall through */
    }
    return memory.get(key) ?? null;
  },
  set(key: string, value: string, which: Area = 'shared'): void {
    try {
      const a = area(which);
      if (a) return a.setItem(key, value);
    } catch {
      /* fall through */
    }
    memory.set(key, value);
  },
};

// ---------- helpers ----------

let msgCounter = 0;
function msg(from: ChatMessage['from'], text: string): ChatMessage {
  msgCounter += 1;
  return { id: `m-${Date.now().toString(36)}-${msgCounter}`, from, text };
}

function initialPersisted(template: Template = 'hands-on-training'): PersistedState {
  const design = fixtureFor(template);
  // The ready Designs carry a made-up logo, so the customer's brand shows from the first screen.
  const logo = READY_LOGOS[template];
  design.brand.logoAssetId = logoId(logo);
  return {
    design,
    approved: null,
    reviewerName: null,
    approvedAt: null,
    chat: [],
    phase: 'idle',
    template: design.template,
    description: '',
    pendingQuestions: [],
    answers: [],
    modeId: design.modes[design.modes.length - 1]?.id ?? '',
    draftModeId: '',
    viewerLayouts: {},
    viewerRoleChoice: null,
    cameraLive: {},
    assets: { [LOGO_ASSET_ID]: logo, [logoId(logo)]: logo },
  };
}

function pickPersisted(s: PersistedState): PersistedState {
  return {
    design: s.design,
    approved: s.approved,
    reviewerName: s.reviewerName,
    approvedAt: s.approvedAt,
    chat: s.chat,
    phase: s.phase,
    template: s.template,
    description: s.description,
    pendingQuestions: s.pendingQuestions,
    answers: s.answers,
    modeId: s.modeId,
    draftModeId: s.draftModeId,
    viewerLayouts: s.viewerLayouts,
    viewerRoleChoice: s.viewerRoleChoice,
    cameraLive: s.cameraLive,
    assets: s.assets,
  };
}

type TabState = Pick<PersistedState, 'viewerLayouts' | 'viewerRoleChoice' | 'draftModeId'>;

/** The part that stays in one tab, so each Viewer keeps their own arrangement. */
function pickTab(s: TabState): TabState {
  return { viewerLayouts: s.viewerLayouts, viewerRoleChoice: s.viewerRoleChoice, draftModeId: s.draftModeId };
}

/** The part every tab shares. */
function pickShared(s: PersistedState): Omit<PersistedState, keyof TabState> {
  const { viewerLayouts: _l, viewerRoleChoice: _r, draftModeId: _d, ...shared } = pickPersisted(s);
  return shared;
}

// ---------- the assistant, bound from outside ----------

/** The assistant's two calls. The design tool binds them in src/main.tsx; the delivered apps never do. */
export type Assistant = { draftDesign: DraftDesign; editDesign: EditDesign };

let assistant: Assistant | null = null;

/** Binds the assistant the store's start, answer and sendChat actions call. */
export function bindAssistant(a: Assistant | null): void {
  assistant = a;
}

function boundAssistant(action: string): Assistant | null {
  if (!assistant) console.error(`[sightline] ${action} needs the assistant, which this page does not load. Nothing happened.`);
  return assistant;
}

// ---------- derived state, memoised on object identity ----------

const checksCache = new WeakMap<Design, { checks: CheckResult[]; fixOffers: FixOffer[] }>();
let diffCache: { approved: Design; design: Design; diff: string[] } | null = null;

function checksFor(design: Design) {
  let hit = checksCache.get(design);
  if (!hit) {
    const checks = runChecks(design);
    const fixOffers = checks
      .filter((c) => c.status === 'fail')
      .map((check) => ({ check, fixes: proposeFixes(design, check) }));
    hit = { checks, fixOffers };
    checksCache.set(design, hit);
  }
  return hit;
}

function diffFor(approved: Design | null, design: Design): string[] {
  if (!approved || design.status === 'approved') return [];
  if (diffCache?.approved !== approved || diffCache.design !== design) {
    diffCache = { approved, design, diff: diffDesigns(approved, design) };
  }
  return diffCache.diff;
}

function liveStatusFor(approved: Design | null, design: Design): LiveStatus {
  if (!approved) return 'preview';
  if (design.status !== 'approved' || design.version !== approved.version) return 'waiting';
  return 'approved';
}

/** Pick `modeId` from `design`, falling back to `design`'s last Mode if it is missing. */
export function modeFor(design: Design, modeId: string): Mode | undefined {
  return design.modes.find((m) => m.id === modeId) ?? design.modes[design.modes.length - 1];
}

/**
 * The id of the Mode the design tool is looking at: its own pick when the draft has that Mode,
 * otherwise the room's Mode. Picking a Mode in the design tool never changes the room's Mode.
 */
export function draftModeIdOf(s: Pick<PersistedState, 'design' | 'modeId' | 'draftModeId'>): string {
  return s.draftModeId && s.design.modes.some((m) => m.id === s.draftModeId) ? s.draftModeId : s.modeId;
}

/** The current Mode in the draft (`design`). The builder preview uses it. Live screens read `liveMode`. */
export function currentMode(s: Pick<PersistedState, 'design' | 'modeId'> & { draftModeId?: string }): Mode | undefined {
  const id = draftModeIdOf({ ...s, draftModeId: s.draftModeId ?? '' });
  return s.design.modes.find((m) => m.id === id) ?? s.design.modes[0];
}

function viewerRole(design: Design, choice: string | null) {
  const viewers = design.roles.filter((r) => r.app === 'viewer');
  return viewers.find((r) => r.id === choice) ?? viewers[0] ?? null;
}

function validLayout(design: Design, saved: ViewerLayout | undefined): ViewerLayout | undefined {
  if (!saved || saved.sourceIds.length === 0) return undefined;
  const known = new Set(design.sources.map((x) => x.id));
  return saved.sourceIds.every((id) => known.has(id)) ? saved : undefined;
}

function computeViewerTiles(
  liveDesign: Design,
  mode: Mode | undefined,
  viewerLayouts: Record<string, ViewerLayout>,
  permission: Permission,
): ViewerTile[] {
  const scene = mode && liveDesign.scenes.find((sc) => sc.id === mode.sceneId);
  if (!mode || !scene) return [];
  const layout = permission === 'locked' ? undefined : validLayout(liveDesign, viewerLayouts[mode.id]);
  const known = new Set(liveDesign.sources.map((x) => x.id));
  return scene.tiles.slice(0, 4).map((t, slot) => {
    if (t.pinned) return { slot, sourceId: t.sourceId, pinned: true, enlarged: false };
    const own = layout?.sourceIds[slot];
    const ok = own !== undefined && known.has(own) && (own === t.sourceId || mode.offeredSourceIds.includes(own));
    return {
      slot,
      sourceId: ok ? own : t.sourceId,
      pinned: false,
      enlarged: permission === 'arrange' && layout?.enlarged === slot,
    };
  });
}

function derive(s: PersistedState): DerivedState {
  const { checks, fixOffers } = checksFor(s.design);
  const failCount = checks.filter((c) => c.status === 'fail').length;
  const warnCount = checks.filter((c) => c.status === 'warn').length;
  const liveDesign = s.approved ?? s.design;
  const liveStatus = liveStatusFor(s.approved, s.design);
  const liveMode = modeFor(liveDesign, s.modeId);
  const liveChecks = liveDesign === s.design ? checks : checksFor(liveDesign).checks;
  const liveFailCount = liveDesign === s.design ? failCount : liveChecks.filter((c) => c.status === 'fail').length;
  const liveWarnCount = liveDesign === s.design ? warnCount : liveChecks.filter((c) => c.status === 'warn').length;
  const role = viewerRole(liveDesign, s.viewerRoleChoice);
  const viewerPermission: Permission = (role && liveMode?.permission[role.id]) || 'locked';
  const liveTiles = computeViewerTiles(liveDesign, liveMode, s.viewerLayouts, viewerPermission);
  // The builder preview (src/ui/grid) draws the draft, so viewerTiles stays on the draft.
  const draftMode = currentMode(s);
  let viewerTiles = liveTiles;
  if (liveDesign !== s.design || draftMode !== liveMode) {
    const draftRole = viewerRole(s.design, s.viewerRoleChoice);
    const draftPermission: Permission = (draftRole && draftMode?.permission[draftRole.id]) || 'locked';
    viewerTiles = computeViewerTiles(s.design, draftMode, s.viewerLayouts, draftPermission);
  }
  return {
    checks,
    fixOffers,
    failCount,
    warnCount,
    diff: diffFor(s.approved, s.design),
    liveDesign,
    liveStatus,
    liveMode,
    liveChecks,
    liveFailCount,
    liveWarnCount,
    viewerRoleId: role?.id ?? null,
    viewerPermission,
    viewerTiles,
    liveTiles,
    canSendForApproval: failCount === 0 && s.design.status === 'draft',
  };
}

function loadTab(): TabState {
  try {
    const parsed = JSON.parse(storage.get(TAB_KEY, 'tab') ?? '{}') as Partial<TabState>;
    const viewerLayouts: TabState['viewerLayouts'] = {};
    for (const [modeId, l] of Object.entries(parsed.viewerLayouts ?? {})) {
      if (l && Array.isArray(l.sourceIds) && l.sourceIds.every((x) => typeof x === 'string')) {
        viewerLayouts[modeId] = { sourceIds: l.sourceIds, enlarged: typeof l.enlarged === 'number' ? l.enlarged : null };
      }
    }
    return {
      viewerLayouts,
      viewerRoleChoice: typeof parsed.viewerRoleChoice === 'string' ? parsed.viewerRoleChoice : null,
      draftModeId: typeof parsed.draftModeId === 'string' ? parsed.draftModeId : '',
    };
  } catch {
    return { viewerLayouts: {}, viewerRoleChoice: null, draftModeId: '' };
  }
}

const PHASES: PersistedState['phase'][] = ['idle', 'asking', 'drafting', 'ready'];

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

function isChatMessage(v: unknown): v is PersistedState['chat'][number] {
  return isRecord(v) && typeof v.id === 'string' && typeof v.text === 'string' && (v.from === 'designer' || v.from === 'agent');
}

function isCameraLive(v: unknown): boolean {
  return (
    isRecord(v) &&
    typeof v.zoomOffset === 'number' &&
    Number.isFinite(v.zoomOffset) &&
    (v.refocusedAt === null || typeof v.refocusedAt === 'number')
  );
}

/** Shared state from another tab or an earlier visit, joined with this tab's own part. */
function loadPersisted(tab: TabState = loadTab()): PersistedState | null {
  const raw = storage.get(STORAGE_KEY);
  return raw ? parsePersisted(raw, tab) : null;
}

/** Saved text back to state. Null if the Design in it is not valid; bad entries elsewhere are dropped. */
export function parsePersisted(raw: string, tab: TabState): PersistedState | null {
  try {
    const parsed = JSON.parse(raw) as PersistedState;
    if (!DesignSchema.safeParse(parsed.design).success) return null;
    const approved = parsed.approved && DesignSchema.safeParse(parsed.approved).success ? parsed.approved : null;
    const base = initialPersisted();
    const assets = isRecord(parsed.assets)
      ? Object.fromEntries(Object.entries(parsed.assets).filter((e): e is [string, string] => typeof e[1] === 'string'))
      : base.assets;
    // Older saved state pointed a Design at the shared slot. Give it the picture's own id.
    const slot = assets[LOGO_ASSET_ID];
    for (const d of [parsed.design, approved]) {
      if (d && d.brand.logoAssetId === LOGO_ASSET_ID && slot) {
        d.brand.logoAssetId = logoId(slot);
        assets[logoId(slot)] = slot;
      }
    }
    const live = approved ?? parsed.design;
    const modeValid = live.modes.some((m) => m.id === parsed.modeId) || parsed.design.modes.some((m) => m.id === parsed.modeId);
    return {
      ...base,
      ...parsed,
      approved,
      reviewerName: approved && typeof parsed.reviewerName === 'string' ? parsed.reviewerName : null,
      approvedAt: approved && typeof parsed.approvedAt === 'number' ? parsed.approvedAt : null,
      chat: Array.isArray(parsed.chat) ? parsed.chat.filter(isChatMessage) : [],
      pendingQuestions: strings(parsed.pendingQuestions),
      answers: strings(parsed.answers),
      cameraLive: isRecord(parsed.cameraLive)
        ? Object.fromEntries(Object.entries(parsed.cameraLive).filter((e) => isCameraLive(e[1])))
        : {},
      assets,
      phase: PHASES.includes(parsed.phase) ? parsed.phase : base.phase,
      template: parsed.template in FIXTURES ? parsed.template : parsed.design.template,
      description: typeof parsed.description === 'string' ? parsed.description : '',
      modeId: modeValid ? parsed.modeId : (live.modes[live.modes.length - 1]?.id ?? ''),
      ...pickTab(tab),
    };
  } catch {
    return null;
  }
}

// ---------- the store ----------

function startupState(): PersistedState {
  const saved = loadPersisted();
  if (!saved) return initialPersisted();
  // A draft that was in flight when the page closed will never answer.
  if (saved.phase === 'drafting') return { ...saved, phase: saved.chat.length > 1 ? 'ready' : 'idle' };
  return saved;
}

const startState = startupState();

export const useStore = create<Store>()((set, get) => {
  /** Merge a change into the persisted state and recompute everything derived. */
  function update(change: Partial<PersistedState> & { busy?: boolean; lastError?: string | null }) {
    const next = { ...pickPersisted(get()), ...change };
    set({ ...change, ...derive(next) });
  }

  /** Commit a changed Design: new version, back to draft, Checks rerun. */
  function changeDesign(next: Design, extra: Partial<PersistedState> = {}) {
    const s = get();
    const cur = s.design;
    if (JSON.stringify(next) === JSON.stringify(cur)) return false;
    const design: Design = { ...next, version: cur.version + 1, status: 'draft' };
    const keepMode =
      design.modes.some((m) => m.id === s.modeId) || (s.approved?.modes.some((m) => m.id === s.modeId) ?? false);
    const modeId = keepMode ? s.modeId : (design.modes[design.modes.length - 1]?.id ?? '');
    update({ ...extra, design, modeId });
    return true;
  }

  function say(...messages: ChatMessage[]) {
    update({ chat: [...get().chat, ...messages] });
  }

  function failMessages(): ChatMessage[] {
    return get()
      .checks.filter((c) => c.status === 'fail')
      .map((c) => msg('agent', `${c.message} Pick a fix in Checks.`));
  }

  async function handleTurn(turn: AgentTurn) {
    const s = get();
    if (isQuestions(turn)) {
      const room = MAX_QUESTIONS - s.answers.length;
      const questions = turn.questions.slice(0, Math.max(room, 0));
      if (questions.length === 0) {
        // No questions left to ask (at most two in all) and no Design either.
        update({ busy: false, phase: 'ready', pendingQuestions: [] });
        say(msg('agent', 'The assistant did not return a Design. Try describing the room again.'));
        return;
      }
      update({ busy: false, phase: 'asking', pendingQuestions: questions });
      say(msg('agent', questions[0]));
      return;
    }
    const design: Design = structuredClone(turn.design);
    design.status = 'draft';
    const assets = { ...s.assets };
    const picked = assets[LOGO_ASSET_ID];
    if (picked) {
      design.brand.logoAssetId = logoId(picked);
      assets[logoId(picked)] = picked;
    }
    update({
      busy: false,
      phase: 'ready',
      pendingQuestions: [],
      design,
      assets,
      approved: null,
      reviewerName: null,
      approvedAt: null,
      modeId: design.modes[design.modes.length - 1]?.id ?? '',
      draftModeId: '',
      viewerLayouts: {},
      viewerRoleChoice: null,
      cameraLive: {},
    });
    say(msg('agent', turn.message), ...failMessages());
  }

  function agentError(err: unknown) {
    console.error('[sightline] agent call failed', err);
    update({ busy: false, lastError: err instanceof Error ? err.message : String(err) });
    say(msg('agent', 'The assistant could not answer just now. Try again.'));
  }

  function layoutFor(modeId: string): ViewerLayout {
    const s = get();
    return (
      validLayout(s.liveDesign, s.viewerLayouts[modeId]) ?? {
        sourceIds: s.liveTiles.map((t) => t.sourceId),
        enlarged: null,
      }
    );
  }

  function setLayout(layout: ViewerLayout) {
    const mode = get().liveMode;
    if (!mode) return;
    update({ viewerLayouts: { ...get().viewerLayouts, [mode.id]: layout } });
  }

  return {
    ...startState,
    ...derive(startState),
    busy: false,
    lastError: null,

    async start(template, logo, description) {
      if (get().busy) return;
      const agent = boundAssistant('start');
      if (!agent) return;
      const assets = { ...get().assets };
      if (logo) assets[LOGO_ASSET_ID] = logo;
      else delete assets[LOGO_ASSET_ID];
      update({
        busy: true,
        lastError: null,
        phase: 'drafting',
        template,
        description,
        answers: [],
        pendingQuestions: [],
        assets,
        chat: [msg('designer', description)],
      });
      try {
        await handleTurn(await agent.draftDesign(description, [], template));
      } catch (err) {
        agentError(err);
      }
    },

    async answer(text) {
      const s = get();
      if (s.busy || s.phase !== 'asking' || !text.trim()) return;
      const agent = boundAssistant('answer');
      if (!agent) return;
      const answers = [...s.answers, text.trim()];
      const remaining = s.pendingQuestions.slice(1);
      update({ answers, pendingQuestions: remaining });
      say(msg('designer', text.trim()));
      if (remaining.length > 0) {
        say(msg('agent', remaining[0]));
        return;
      }
      update({ busy: true, lastError: null, phase: 'drafting' });
      try {
        await handleTurn(await agent.draftDesign(s.description, answers, s.template));
      } catch (err) {
        agentError(err);
      }
    },

    async sendChat(text) {
      const s = get();
      if (s.busy || !text.trim()) return;
      const agent = boundAssistant('sendChat');
      if (!agent) return;
      say(msg('designer', text.trim()));
      update({ busy: true, lastError: null });
      try {
        const { design, message } = await agent.editDesign(get().design, text.trim());
        update({ busy: false });
        changeDesign(design);
        say(msg('agent', message));
      } catch (err) {
        agentError(err);
      }
    },

    chooseFix(fixId) {
      const offer = get().fixOffers.find((o) => o.fixes.some((f) => f.id === fixId));
      const fix = offer?.fixes.find((f) => f.id === fixId);
      if (!fix) return;
      if (!changeDesign(fix.apply(get().design))) return;
      const left = get().failCount;
      const warns = get().warnCount;
      const ok =
        warns === 0
          ? 'Done. All Checks pass.'
          : `Done. No Check fails now. ${warns} warning${warns === 1 ? ' is' : 's are'} left to look at.`;
      say(
        msg('designer', `${fix.label}.`),
        msg('agent', left === 0 ? ok : `Done. ${left} Check${left === 1 ? ' still fails' : 's still fail'}.`),
      );
    },

    setMode(modeId) {
      const s = get();
      const known = s.liveDesign.modes.some((m) => m.id === modeId) || s.design.modes.some((m) => m.id === modeId);
      if (!known || modeId === s.modeId) return;
      // A zoom nudge belongs to the framing it was made on, so a Mode switch clears it.
      const cameraLive = Object.fromEntries(Object.entries(s.cameraLive).map(([id, live]) => [id, { ...live, zoomOffset: 0 }]));
      update({ modeId, cameraLive });
    },

    setDraftMode(modeId) {
      const s = get();
      if (!s.design.modes.some((m) => m.id === modeId) || modeId === draftModeIdOf(s)) return;
      update({ draftModeId: modeId });
    },

    swapTileSource(sceneId, tileIndex, sourceId) {
      const d = get().design;
      const scene = d.scenes.find((s) => s.id === sceneId);
      if (!scene || !scene.tiles[tileIndex] || !d.sources.some((s) => s.id === sourceId)) return;
      const next = structuredClone(d);
      next.scenes.find((s) => s.id === sceneId)!.tiles[tileIndex].sourceId = sourceId;
      changeDesign(next);
    },

    applyRoomEdit(next) {
      const parsed = DesignSchema.safeParse(next);
      if (!parsed.success || parsed.data.id !== get().design.id) return;
      changeDesign(parsed.data);
    },

    moveLogo(corner) {
      const next = structuredClone(get().design);
      next.brand.logoCorner = corner;
      changeDesign(next);
    },

    setLogo(dataUrl) {
      // assets[LOGO_ASSET_ID] is always the current logo. Each distinct image also gets its own
      // id in the Design, so replacing an approved logo is a change that needs sign-off again.
      const assets: Record<string, string> = {};
      const next = structuredClone(get().design);
      if (dataUrl) {
        const id = logoId(dataUrl);
        assets[LOGO_ASSET_ID] = dataUrl;
        assets[id] = dataUrl;
        next.brand.logoAssetId = id;
      } else {
        next.brand.logoAssetId = null;
      }
      const approved = get().approved?.brand.logoAssetId;
      const kept = approved ? get().assets[approved] : undefined;
      if (approved && kept) assets[approved] = kept; // the approved copy keeps its picture
      if (!changeDesign(next, { assets })) update({ assets });
    },

    viewerPlace(sourceId, slot) {
      const s = get();
      const mode = s.liveMode;
      const tile = s.liveTiles[slot];
      if (!mode || s.viewerPermission === 'locked' || !tile || tile.pinned) return;
      if (!mode.offeredSourceIds.includes(sourceId)) return;
      const layout = layoutFor(mode.id);
      const sourceIds = s.liveTiles.map((t) => t.sourceId);
      const other = s.liveTiles.find((t) => !t.pinned && t.slot !== slot && t.sourceId === sourceId);
      if (other) sourceIds[other.slot] = tile.sourceId; // already on screen: trade places
      sourceIds[slot] = sourceId;
      setLayout({ ...layout, sourceIds });
    },

    viewerSwap(slotA, slotB) {
      const s = get();
      const mode = s.liveMode;
      const a = s.liveTiles[slotA];
      const b = s.liveTiles[slotB];
      if (!mode || s.viewerPermission !== 'arrange' || !a || !b || a.pinned || b.pinned || slotA === slotB) return;
      const layout = layoutFor(mode.id);
      const sourceIds = s.liveTiles.map((t) => t.sourceId);
      sourceIds[slotA] = b.sourceId;
      sourceIds[slotB] = a.sourceId;
      const enlarged = layout.enlarged === slotA ? slotB : layout.enlarged === slotB ? slotA : layout.enlarged;
      setLayout({ sourceIds, enlarged });
    },

    viewerEnlarge(slot) {
      const s = get();
      const mode = s.liveMode;
      if (!mode || s.viewerPermission !== 'arrange') return;
      const sourceIds = s.liveTiles.map((t) => t.sourceId);
      if (slot === null) return setLayout({ sourceIds, enlarged: null });
      const tile = s.liveTiles[slot];
      if (!tile || tile.pinned) return;
      const layout = layoutFor(mode.id);
      setLayout({ sourceIds, enlarged: layout.enlarged === slot ? null : slot });
    },

    setViewerRole(roleId) {
      if (get().liveDesign.roles.some((r) => r.id === roleId && r.app === 'viewer')) update({ viewerRoleChoice: roleId });
    },

    loadDesign(template) {
      const fresh: PersistedState = { ...initialPersisted(template), phase: 'ready' };
      set({ ...fresh, ...derive(fresh), busy: false, lastError: null });
    },

    refocus(cameraId) {
      const s = get();
      if (!s.liveDesign.cameras.some((c) => c.id === cameraId)) return;
      const live = s.cameraLive[cameraId] ?? { zoomOffset: 0, refocusedAt: null };
      update({ cameraLive: { ...s.cameraLive, [cameraId]: { ...live, refocusedAt: Date.now() } } });
    },

    nudgeZoom(cameraId, delta) {
      const s = get();
      const base = baseZoom(s, cameraId);
      if (base === null) return;
      const live = s.cameraLive[cameraId] ?? { zoomOffset: 0, refocusedAt: null };
      const target = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, base + live.zoomOffset + delta));
      const zoomOffset = Math.round((target - base) * 100) / 100;
      update({ cameraLive: { ...s.cameraLive, [cameraId]: { ...live, zoomOffset } } });
    },

    sendForApproval() {
      // A chat change still on its way would put the Design back to draft after it was sent.
      if (get().busy || !get().canSendForApproval) return;
      update({ design: { ...get().design, status: 'in_review' } });
    },

    approve(name) {
      const s = get();
      const who = name.trim();
      if (!who || s.failCount > 0 || s.design.status !== 'in_review') return;
      const design: Design = { ...s.design, status: 'approved' };
      const modeValid = design.modes.some((m) => m.id === s.modeId);
      const modeId = modeValid ? s.modeId : (design.modes[design.modes.length - 1]?.id ?? '');
      const cameraLive = modeValid
        ? s.cameraLive
        : Object.fromEntries(Object.entries(s.cameraLive).map(([id, live]) => [id, { ...live, zoomOffset: 0 }]));
      update({ design, approved: design, reviewerName: who, approvedAt: Date.now(), modeId, cameraLive });
    },

    reset() {
      const fresh = initialPersisted();
      set({ ...fresh, ...derive(fresh), busy: false, lastError: null });
    },
  };
});

/**
 * The id a Design uses for a logo picture. One id per distinct picture and never reused, so a
 * Design (and the approved copy) keeps its own logo whatever is picked later.
 * assets[LOGO_ASSET_ID] is only the picture last picked on the start screen or in the builder.
 */
function logoId(dataUrl: string): string {
  return `${LOGO_ASSET_ID}-${hashText(dataUrl)}`;
}

/** A short stable id for a piece of text, such as a logo's data URL. */
function hashText(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i += 1) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** The zoom `cameraId` holds as designed in `mode`. */
export function designedZoom(design: Design, mode: Mode | undefined, cameraId: string): number | null {
  const cam = design.cameras.find((c) => c.id === cameraId);
  if (!cam || !mode) return null;
  return cam.framings.find((f) => f.sceneId === mode.sceneId)?.zoom ?? 1;
}

/** The zoom `cameraId` holds as set in the Design live screens show (`approved` once signed, else the draft). */
function baseZoom(s: Pick<PersistedState, 'design' | 'approved' | 'modeId'>, cameraId: string): number | null {
  const design = s.approved ?? s.design;
  return designedZoom(design, modeFor(design, s.modeId), cameraId);
}

function nudged(base: number | null, s: Pick<PersistedState, 'cameraLive'>, cameraId: string): number | null {
  if (base === null) return null;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, base + (s.cameraLive[cameraId]?.zoomOffset ?? 0)));
}

/** The zoom a camera holds in the room right now: its framing in the live Design (approved copy once signed) plus any live nudge. Live screens use this. */
export function roomZoom(s: Pick<PersistedState, 'design' | 'approved' | 'modeId' | 'cameraLive'>, cameraId: string): number | null {
  return nudged(baseZoom(s, cameraId), s, cameraId);
}

/** The zoom the draft's preview shows: the draft's framing for the current Mode plus any live nudge. The builder preview uses this. */
export function liveZoom(s: Pick<PersistedState, 'design' | 'modeId' | 'cameraLive'>, cameraId: string): number | null {
  return nudged(designedZoom(s.design, currentMode(s), cameraId), s, cameraId);
}

// ---------- saving and following other tabs ----------

let applyingRemote = false;
let lastWritten = '';
let lastTab = '';

useStore.subscribe((state) => {
  const tab = JSON.stringify(pickTab(state));
  if (tab !== lastTab) {
    lastTab = tab;
    storage.set(TAB_KEY, tab, 'tab');
  }
  if (applyingRemote) return;
  const raw = JSON.stringify(pickShared(state));
  if (raw === lastWritten) return;
  lastWritten = raw;
  storage.set(STORAGE_KEY, raw);
});

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    // Site storage was cleared in another tab (key null), or the saved state was removed.
    // Start over here too, or this tab's next change would write the old session back.
    if (e.storageArea === window.localStorage && (e.key === null || (e.key === STORAGE_KEY && !e.newValue))) {
      const fresh = initialPersisted();
      applyingRemote = true;
      lastWritten = '';
      try {
        useStore.setState({ ...fresh, ...derive(fresh), busy: false, lastError: null });
      } finally {
        applyingRemote = false;
      }
      return;
    }
    if (e.key !== STORAGE_KEY || !e.newValue || e.newValue === lastWritten) return;
    const remote = loadPersisted(pickTab(useStore.getState()));
    if (!remote) return;
    applyingRemote = true;
    lastWritten = e.newValue;
    try {
      useStore.setState({ ...remote, ...derive(remote) });
    } finally {
      applyingRemote = false;
    }
  });
}
