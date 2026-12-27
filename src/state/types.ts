import type { CheckResult, Corner, Design, Fix, Mode, Permission, Template } from '../contract';

export type ChatMessage = { id: string; from: 'designer' | 'agent'; text: string };

/** Where the start flow is. 'idle' means start() has not run, and the fixture is loaded. */
export type Phase = 'idle' | 'asking' | 'drafting' | 'ready';

/** What live screens (#/room and #/viewer) are showing: preview (nothing approved), approved (matches draft), or waiting (newer draft waiting for sign-off). */
export type LiveStatus = 'preview' | 'approved' | 'waiting';

/** One Viewer's own arrangement for one Mode. Index = tile slot in that Mode's Scene. */
export type ViewerLayout = { sourceIds: string[]; enlarged: number | null };

/** Live camera state from the room control app. Never part of the Design. */
export type CameraLive = { zoomOffset: number; refocusedAt: number | null };

export type FixOffer = { check: CheckResult; fixes: Fix[] };

/** A tile as this Viewer sees it in the current Mode. */
export type ViewerTile = { slot: number; sourceId: string; pinned: boolean; enlarged: boolean };

/** Saved in the browser. Everything is shared between tabs except viewerLayouts, viewerRoleChoice and draftModeId, which stay in one tab. */
export type PersistedState = {
  design: Design;
  approved: Design | null;
  reviewerName: string | null;
  approvedAt: number | null; // when the approved copy was signed, in milliseconds
  chat: ChatMessage[];
  phase: Phase;
  template: Template;
  description: string;
  pendingQuestions: string[];
  answers: string[];
  modeId: string; // the Mode the room is in. Room control sets it and every Viewer follows.
  draftModeId: string; // the Mode the design tool is looking at, '' to follow modeId. This tab only.
  viewerLayouts: Record<string, ViewerLayout>; // keyed by Mode id. This tab only.
  viewerRoleChoice: string | null; // which viewer Role this tab watches as. This tab only.
  cameraLive: Record<string, CameraLive>; // keyed by Camera id
  assets: Record<string, string>; // asset id to data URL, such as the logo
};

/** Recomputed from PersistedState after every change. Read these; never set them. */
export type DerivedState = {
  checks: CheckResult[];
  fixOffers: FixOffer[];
  failCount: number;
  warnCount: number;
  diff: string[]; // empty when nothing is approved
  liveDesign: Design; // the approved copy when one exists, else the draft
  liveStatus: LiveStatus;
  liveMode: Mode | undefined; // current Mode in liveDesign (falls back to liveDesign's last Mode)
  liveChecks: CheckResult[];
  liveFailCount: number;
  liveWarnCount: number;
  viewerRoleId: string | null;
  viewerPermission: Permission;
  viewerTiles: ViewerTile[]; // the draft's trainee screen, for the builder preview
  liveTiles: ViewerTile[]; // what live screens (#/viewer, #/room) show now, from liveDesign
  canSendForApproval: boolean;
};

export type Actions = {
  start(template: Template, logo: string | null, description: string): Promise<void>;
  answer(text: string): Promise<void>;
  sendChat(text: string): Promise<void>;
  chooseFix(fixId: string): void;
  setMode(modeId: string): void;
  /** The design tool looks at another Mode. The room's Mode and the delivered apps do not change. */
  setDraftMode(modeId: string): void;
  swapTileSource(sceneId: string, tileIndex: number, sourceId: string): void;
  moveLogo(corner: Corner): void;
  /** A Design edited in the 3D room (a camera or target moved, a zoom set). One version step per call, like any other change. */
  applyRoomEdit(next: Design): void;
  setLogo(dataUrl: string | null): void; // null removes the logo
  viewerPlace(sourceId: string, slot: number): void;
  viewerSwap(slotA: number, slotB: number): void;
  viewerEnlarge(slot: number | null): void; // null puts every tile back to equal size
  setViewerRole(roleId: string): void;
  loadDesign(template: Template): void;
  refocus(cameraId: string): void;
  nudgeZoom(cameraId: string, delta: number): void;
  sendForApproval(): void;
  approve(name: string): void;
  reset(): void;
};

export type StoreState = PersistedState & DerivedState & { busy: boolean; lastError: string | null };
export type Store = StoreState & Actions;
