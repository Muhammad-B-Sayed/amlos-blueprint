import { beforeEach, describe, expect, it } from 'vitest';
import { liveZoom, roomZoom, useStore } from './index';
import { IDS } from '../fixtures/ultrasound-lab';

const s = () => useStore.getState();

beforeEach(() => s().reset());

async function draft() {
  await s().start('hands-on-training', 'data:image/png;base64,AAAA', 'A training lab. Sometimes we scan a volunteer.');
  expect(s().phase).toBe('asking');
  await s().answer('Mostly the model. Sometimes a volunteer.');
  await s().answer('Yes, while scanning.');
}

describe('store', () => {
  it('starts with the fixture loaded and the Checks run', () => {
    expect(s().phase).toBe('idle');
    expect(s().design.id).toBe('design-ultrasound-lab');
    expect(s().failCount).toBe(1);
    expect(s().fixOffers[0].fixes).toHaveLength(2);
  });

  it('start asks at most two questions, then drafts a Design with the privacy note and the failed Check', async () => {
    await draft();
    expect(s().phase).toBe('ready');
    const logoId = s().design.brand.logoAssetId!;
    expect(logoId).toMatch(/^asset-logo-/);
    expect(s().assets[logoId]).toBe('data:image/png;base64,AAAA');
    const agentText = s().chat.filter((m) => m.from === 'agent').map((m) => m.text);
    expect(agentText).toHaveLength(4); // two questions, the draft message, the failed Check
    expect(agentText.join(' ')).toMatch(/practice model only/);
    expect(agentText.join(' ')).toMatch(/185 pixels/);
  });

  it('starting a second Design with another logo leaves the approved logo alone while questions are open', async () => {
    s().chooseFix(s().fixOffers[0].fixes[0].id);
    s().sendForApproval();
    s().approve('Dana Whitlock');
    const approvedId = s().approved!.brand.logoAssetId!;
    const picture = s().assets[approvedId];
    expect(picture).toBeTruthy();
    await s().start('hands-on-training', 'data:image/png;base64,BBBB', 'Another lab.');
    expect(s().phase).toBe('asking');
    expect(s().approved!.brand.logoAssetId).toBe(approvedId);
    expect(s().assets[approvedId]).toBe(picture);
    expect(s().assets[s().design.brand.logoAssetId!]).toBe(picture);
  });

  it('choosing a fix clears the failure and allows sending for approval', () => {
    expect(s().canSendForApproval).toBe(false);
    s().chooseFix('fix-zoom-b-hand');
    expect(s().failCount).toBe(0);
    expect(s().design.version).toBe(2);
    expect(s().canSendForApproval).toBe(true);
    s().sendForApproval();
    expect(s().design.status).toBe('in_review');
    s().approve('Dana Reyes');
    expect(s().design.status).toBe('approved');
    expect(s().reviewerName).toBe('Dana Reyes');
    expect(s().diff).toEqual([]);
    s().moveLogo('bl');
    expect(s().design.status).toBe('draft');
    expect(s().diff).toHaveLength(1);
  });

  it('does not send for approval while a chat change is still on its way', async () => {
    s().chooseFix('fix-zoom-b-hand');
    const change = s().sendChat('Move the logo to the bottom left');
    expect(s().busy).toBe(true);
    s().sendForApproval();
    expect(s().design.status).toBe('draft');
    await change;
    expect(s().busy).toBe(false);
    expect(s().design.status).toBe('draft');
    s().sendForApproval();
    expect(s().design.status).toBe('in_review');
  });

  it('sendChat changes the same Design', async () => {
    await s().sendChat('Move the logo to the bottom left');
    expect(s().design.brand.logoCorner).toBe('bl');
    expect(s().chat.at(-1)?.from).toBe('agent');
  });

  it('swapTileSource changes a Scene tile and reruns the Checks', () => {
    s().swapTileSource(IDS.sceneScanning, 3, IDS.srcSlides);
    const scene = s().design.scenes.find((x) => x.id === IDS.sceneScanning)!;
    expect(scene.tiles[3].sourceId).toBe(IDS.srcSlides);
    expect(scene.tiles[3].pinned).toBe(false);
  });

  it('a Viewer arranges free tiles only, and only when the Mode allows it', () => {
    s().setMode(IDS.modeScanning);
    expect(s().viewerPermission).toBe('arrange');
    s().viewerPlace(IDS.srcSlides, 0); // pinned: ignored
    expect(s().liveTiles[0].sourceId).toBe(IDS.srcHand);
    s().viewerPlace(IDS.srcSlides, 3);
    expect(s().liveTiles[3].sourceId).toBe(IDS.srcSlides);
    s().viewerSwap(2, 3);
    expect(s().liveTiles.map((t) => t.sourceId).slice(2)).toEqual([IDS.srcSlides, IDS.srcRoom]);
    s().viewerEnlarge(2);
    expect(s().liveTiles[2].enlarged).toBe(true);
    expect(s().design.version).toBe(1); // the Design never changes

    s().setMode(IDS.modeBriefing);
    expect(s().viewerPermission).toBe('locked');
    s().viewerPlace(IDS.srcSlides, 0);
    expect(s().liveTiles.map((t) => t.sourceId)).toEqual([IDS.srcTrainer, IDS.srcBoard, IDS.srcSlides]);
  });

  it('looking at another Mode in the design tool leaves the room and the delivered apps alone', () => {
    s().setMode(IDS.modeScanning);
    s().nudgeZoom(IDS.camB, 0.5);
    const zoom = roomZoom(s(), IDS.camB);
    s().setDraftMode(IDS.modeBriefing);
    expect(s().modeId).toBe(IDS.modeScanning); // the room stays in Scanning
    expect(s().liveMode?.id).toBe(IDS.modeScanning);
    expect(s().liveTiles[0].sourceId).toBe(IDS.srcHand);
    expect(roomZoom(s(), IDS.camB)).toBe(zoom); // the trainer's zoom nudge is kept
    expect(s().viewerTiles.map((t) => t.sourceId)).toEqual([IDS.srcTrainer, IDS.srcBoard, IDS.srcSlides]); // the preview shows Briefing
    s().setDraftMode('mode-nowhere');
    expect(s().draftModeId).toBe(IDS.modeBriefing);
  });

  it('nudgeZoom and refocus change live camera state, not the Design', () => {
    s().setMode(IDS.modeBriefing);
    s().nudgeZoom(IDS.camB, 0.5);
    expect(roomZoom(s(), IDS.camB)).toBe(6.5);
    s().nudgeZoom(IDS.camB, 100);
    expect(roomZoom(s(), IDS.camB)).toBe(20);
    s().refocus(IDS.camA);
    expect(s().cameraLive[IDS.camA].refocusedAt).toBeTypeOf('number');
    expect(s().design.version).toBe(1);
  });
});

describe('live screens follow the approved copy', () => {
  function approveFixedUltrasound(reviewer = 'Dana Whitlock') {
    s().chooseFix('fix-zoom-b-hand');
    s().sendForApproval();
    s().approve(reviewer);
  }

  it('3. shows the draft in preview status when nothing is approved yet', () => {
    expect(s().approved).toBeNull();
    expect(s().liveDesign).toBe(s().design);
    expect(s().liveStatus).toBe('preview');
    expect(s().liveMode?.id).toBe(IDS.modeScanning);
    expect(s().liveFailCount).toBe(1);
    expect(s().liveTiles.map((t) => t.sourceId)).toEqual([IDS.srcHand, IDS.srcScan, IDS.srcRoom, IDS.srcBoard]);
  });

  it('1 & 2. once approved, live state stays on the approved copy and enters waiting when draft changes', async () => {
    approveFixedUltrasound();
    const approvedVersion = s().approved!.version;
    expect(s().liveStatus).toBe('approved');
    expect(s().liveDesign).toBe(s().approved);
    expect(s().liveFailCount).toBe(0);
    const approvedLogoId = s().approved!.brand.logoAssetId;
    const approvedCorner = s().approved!.brand.logoCorner;

    // Edit the draft after approval: swap a Scene tile, move the logo, replace the logo, edit via chat.
    s().swapTileSource(IDS.sceneScanning, 3, IDS.srcSlides);
    s().moveLogo('bl');
    s().setLogo('data:image/png;base64,NEWLOGO');

    // Draft changed (point 6), but live state stays on the approved copy (point 1) in waiting status (point 2).
    expect(s().design.version).toBeGreaterThan(approvedVersion);
    expect(s().design.status).toBe('draft');
    expect(s().design.brand.logoCorner).toBe('bl');
    expect(s().diff.length).toBeGreaterThan(0);

    expect(s().liveStatus).toBe('waiting');
    expect(s().liveDesign.version).toBe(approvedVersion);
    expect(s().liveDesign.brand.logoCorner).toBe(approvedCorner);
    expect(s().liveDesign.brand.logoAssetId).toBe(approvedLogoId);
    expect(s().assets[approvedLogoId!]).toBeTruthy();
    expect(s().liveTiles.map((t) => t.sourceId)).toEqual([IDS.srcHand, IDS.srcScan, IDS.srcRoom, IDS.srcBoard]);

    // Still waiting while the newer draft is in_review.
    s().sendForApproval();
    expect(s().design.status).toBe('in_review');
    expect(s().liveStatus).toBe('waiting');
    expect(s().liveDesign.version).toBe(approvedVersion);
  });

  it('4. approving the newer draft moves live state to it immediately', () => {
    approveFixedUltrasound();
    s().swapTileSource(IDS.sceneScanning, 3, IDS.srcSlides);
    s().moveLogo('bl');
    expect(s().liveStatus).toBe('waiting');
    expect(s().liveTiles[3].sourceId).toBe(IDS.srcBoard);

    const nextVersion = s().design.version;
    s().sendForApproval();
    s().approve('Dana Whitlock');

    expect(s().liveStatus).toBe('approved');
    expect(s().liveDesign.version).toBe(nextVersion);
    expect(s().liveDesign.brand.logoCorner).toBe('bl');
    expect(s().liveTiles[3].sourceId).toBe(IDS.srcSlides);
  });

  it('5. live room state (mode, layout, role, zoom nudge, refocus) works on the approved copy while draft differs', () => {
    approveFixedUltrasound();
    // Mutate the draft so its camera zoom, permissions, and tiles differ from approved.
    const edited = structuredClone(s().design);
    edited.version += 1;
    edited.status = 'draft';
    // Break Probe hand sharpness in draft (Camera B framing zoomed way out) and lock Scanning in draft.
    const camB = edited.cameras.find((c) => c.id === IDS.camB)!;
    camB.framings.find((f) => f.sceneId === IDS.sceneScanning)!.zoom = 1;
    const scanMode = edited.modes.find((m) => m.id === IDS.modeScanning)!;
    scanMode.permission[IDS.roleTrainee] = 'locked';
    useStore.setState({ design: edited });
    // Trigger derive via an action on draft (moveLogo) so derived fields reflect draft vs approved.
    s().moveLogo('tl');

    // Draft is locked and has Camera B at 1x, but live stays on approved (arrange, Camera B at 12x).
    expect(s().liveStatus).toBe('waiting');
    expect(s().viewerPermission).toBe('arrange');
    expect(roomZoom(s(), IDS.camB)).toBe(12);

    // Viewer can still arrange tiles on the approved copy.
    s().viewerPlace(IDS.srcSlides, 3);
    expect(s().liveTiles[3].sourceId).toBe(IDS.srcSlides);
    s().viewerEnlarge(3);
    expect(s().liveTiles[3].enlarged).toBe(true);

    // Zoom nudge and refocus work on the approved copy's framing.
    s().nudgeZoom(IDS.camB, 0.5);
    expect(roomZoom(s(), IDS.camB)).toBe(12.5);
    s().refocus(IDS.camB);
    expect(s().cameraLive[IDS.camB].refocusedAt).toBeTypeOf('number');

    // Mode switching works on the approved copy.
    s().setMode(IDS.modeBriefing);
    expect(s().liveMode?.id).toBe(IDS.modeBriefing);
    expect(s().viewerPermission).toBe('locked');
  });

  it('5a. missing Mode id falls back to the shown Design last Mode, and setMode accepts Modes from either Design', () => {
    approveFixedUltrasound();
    // Draft adds a new Mode and drops Briefing; approved still has [Briefing, Scanning].
    const draft = structuredClone(s().design);
    draft.version += 1;
    draft.status = 'draft';
    draft.modes = [
      {
        id: 'mode-draft-only',
        label: 'Draft only',
        sceneId: IDS.sceneScanning,
        offeredSourceIds: [],
        permission: { [IDS.roleTrainee]: 'locked' },
      },
    ];
    useStore.setState({ design: draft });
    // Builder switches to the draft-only Mode.
    s().setMode('mode-draft-only');
    expect(s().modeId).toBe('mode-draft-only');
    // Live Design (approved) lacks 'mode-draft-only', so liveMode falls back to its LAST Mode (Scanning).
    expect(s().liveMode?.id).toBe(IDS.modeScanning);
    expect(s().liveTiles.map((t) => t.sourceId)).toEqual([IDS.srcHand, IDS.srcScan, IDS.srcRoom, IDS.srcBoard]);

    // Room control can still switch to Briefing (in approved, missing from draft).
    s().setMode(IDS.modeBriefing);
    expect(s().modeId).toBe(IDS.modeBriefing);
    expect(s().liveMode?.id).toBe(IDS.modeBriefing);
  });

  it('5b. viewer saved layout naming a Source the shown Design lacks falls back to the Design layout', () => {
    approveFixedUltrasound();
    s().setMode(IDS.modeScanning);
    // Viewer places Slides into slot 3 and enlarges slot 3.
    s().viewerPlace(IDS.srcSlides, 3);
    s().viewerEnlarge(3);
    expect(s().liveTiles[3]).toMatchObject({ sourceId: IDS.srcSlides, enlarged: true });

    // Now approve a new version where Slides was removed from the Design's Sources.
    const next = structuredClone(s().design);
    next.version += 1;
    next.status = 'in_review';
    next.sources = next.sources.filter((src) => src.id !== IDS.srcSlides);
    next.scenes.forEach((sc) => {
      sc.tiles = sc.tiles.filter((t) => t.sourceId !== IDS.srcSlides);
    });
    next.modes.forEach((m) => {
      m.offeredSourceIds = m.offeredSourceIds.filter((id) => id !== IDS.srcSlides);
    });
    useStore.setState({ design: next });
    s().approve('Dana Whitlock');

    // Saved layout named src-slides which liveDesign lacks -> falls back to Design's own layout (no enlarge).
    expect(s().liveTiles.map((t) => t.sourceId)).toEqual([IDS.srcHand, IDS.srcScan, IDS.srcRoom, IDS.srcBoard]);
    expect(s().liveTiles.some((t) => t.enlarged)).toBe(false);

    // Subsequent viewerPlace must not resurrect the stale enlarged slot.
    s().viewerPlace(IDS.srcRoom, 3);
    expect(s().liveTiles.some((t) => t.enlarged)).toBe(false);
  });

  it('5c. missing Role id and Camera id between draft and approved never crash or blank out live state', () => {
    // Load design-review (two viewer roles: Engineer, Supplier), approve, select Supplier.
    s().loadDesign('design-review');
    s().sendForApproval();
    s().approve('Dana Whitlock');
    s().setViewerRole('role-supplier');
    expect(s().viewerRoleId).toBe('role-supplier');
    expect(s().viewerPermission).toBe('locked');

    // Draft removes Supplier role and Camera C, while approved keeps them.
    const edited = structuredClone(s().design);
    edited.version += 1;
    edited.status = 'draft';
    edited.roles = edited.roles.filter((r) => r.id !== 'role-supplier');
    edited.cameras = edited.cameras.filter((c) => c.id !== 'cam-c');
    useStore.setState({ design: edited });
    s().moveLogo('tl');

    // Live still sees Supplier and Camera C from approved.
    expect(s().viewerRoleId).toBe('role-supplier');
    s().setViewerRole('role-engineer');
    expect(s().viewerRoleId).toBe('role-engineer');
    s().setViewerRole('role-supplier');
    expect(s().viewerRoleId).toBe('role-supplier');
    s().refocus('cam-c');
    expect(s().cameraLive['cam-c']?.refocusedAt).toBeTypeOf('number');
    expect(roomZoom(s(), 'cam-c')).toBe(3);

    // Once that draft is approved (without Supplier and Camera C), Role falls back to Engineer and roomZoom('cam-c') is null.
    const clean = structuredClone(s().design);
    clean.sources = clean.sources.filter((src) => src.cameraId !== 'cam-c');
    clean.scenes.forEach((sc) => {
      sc.tiles = sc.tiles.filter((t) => t.sourceId !== 'src-test-charts');
    });
    clean.modes.forEach((m) => {
      m.offeredSourceIds = m.offeredSourceIds.filter((id) => id !== 'src-test-charts');
      delete m.permission['role-supplier'];
    });
    // useStore.setState skips derived state, so commit through a real Design action (moveLogo)
    // to rerun the Checks before sending for approval.
    useStore.setState({ design: clean });
    s().moveLogo('br');
    expect(s().failCount).toBe(0);
    s().sendForApproval();
    s().approve('Dana Whitlock');
    expect(s().liveStatus).toBe('approved');

    expect(s().viewerRoleId).toBe('role-engineer');
    expect(roomZoom(s(), 'cam-c')).toBeNull();
    expect(s().liveTiles.length).toBeGreaterThan(0);
  });

  it('6. builder checks, fixOffers, diff and canSendForApproval keep working on the draft after approval', () => {
    approveFixedUltrasound();
    // Break draft by putting Probe hand back on Camera A (like initial fixture) so Checks fail on draft.
    const broken = structuredClone(s().design);
    broken.sources.find((src) => src.id === IDS.srcHand)!.cameraId = IDS.camA;
    broken.cameras.find((c) => c.id === IDS.camA)!.framings.find((f) => f.sceneId === IDS.sceneScanning)!.targetIds.push(IDS.tgtHand);
    broken.cameras.find((c) => c.id === IDS.camB)!.framings.find((f) => f.sceneId === IDS.sceneScanning)!.targetIds = [];
    broken.cameras.find((c) => c.id === IDS.camB)!.framings.find((f) => f.sceneId === IDS.sceneScanning)!.zoom = 1;
    broken.version += 1;
    broken.status = 'draft';
    useStore.setState({ design: broken });
    s().moveLogo('bl'); // triggers derive

    // Draft sees the failure and fix offers; live stays green on approved!
    expect(s().failCount).toBe(1);
    expect(s().fixOffers).toHaveLength(1);
    expect(s().canSendForApproval).toBe(false);
    expect(s().liveFailCount).toBe(0);
    expect(s().diff.length).toBeGreaterThan(0);

    s().chooseFix('fix-zoom-b-hand');
    expect(s().failCount).toBe(0);
    expect(s().canSendForApproval).toBe(true);
    expect(s().liveStatus).toBe('waiting');
  });

  it('loadDesign clears the approved copy so live screens show the new template in preview', () => {
    approveFixedUltrasound();
    expect(s().liveStatus).toBe('approved');
    expect(s().liveDesign.id).toBe('design-ultrasound-lab');

    s().loadDesign('classroom');
    expect(s().approved).toBeNull();
    expect(s().reviewerName).toBeNull();
    expect(s().liveStatus).toBe('preview');
    expect(s().liveDesign.id).toBe('design-classroom');
    expect(s().liveMode?.id).toBe('mode-lab');

    s().loadDesign('design-review');
    expect(s().approved).toBeNull();
    expect(s().liveStatus).toBe('preview');
    expect(s().liveDesign.id).toBe('design-design-review');
    expect(s().liveMode?.id).toBe('mode-open-review');
  });

  it('start keeps the approved Design live while asking, then clears approved when the new Design arrives', async () => {
    approveFixedUltrasound();
    const approvedId = s().approved!.id;
    await s().start('hands-on-training', 'data:image/png;base64,BBBB', 'Another lab.');
    expect(s().phase).toBe('asking');
    expect(s().approved?.id).toBe(approvedId);
    expect(s().liveStatus).toBe('approved');

    await s().answer('A practice model only.');
    await s().answer('They can arrange their own screen.');
    expect(s().phase).toBe('ready');
    expect(s().approved).toBeNull();
    expect(s().liveStatus).toBe('preview');
    expect(s().liveDesign).toBe(s().design);
  });

  it('1. before any approval, every builder edit reaches the live screens at once', () => {
    s().swapTileSource(IDS.sceneScanning, 3, IDS.srcSlides);
    expect(s().liveDesign).toBe(s().design);
    expect(s().liveTiles[3].sourceId).toBe(IDS.srcSlides);
    expect(s().liveTiles).toBe(s().viewerTiles);
    s().chooseFix('fix-zoom-b-hand');
    expect(roomZoom(s(), IDS.camB)).toBe(liveZoom(s(), IDS.camB));
    expect(roomZoom(s(), IDS.camB)).toBeGreaterThan(1);
    expect(s().liveStatus).toBe('preview');
  });

  it('the builder preview stays on the draft while live screens show the approved copy', () => {
    approveFixedUltrasound();
    const approvedZoom = roomZoom(s(), IDS.camB)!;
    s().swapTileSource(IDS.sceneScanning, 3, IDS.srcSlides);
    const draft = structuredClone(s().design);
    draft.cameras.find((c) => c.id === IDS.camB)!.framings.find((f) => f.sceneId === IDS.sceneScanning)!.zoom = approvedZoom + 2;
    useStore.setState({ design: draft });
    s().moveLogo('bl'); // a real action, so derived state reruns

    expect(s().liveStatus).toBe('waiting');
    expect(s().viewerTiles[3].sourceId).toBe(IDS.srcSlides); // builder preview: the draft
    expect(s().liveTiles[3].sourceId).toBe(IDS.srcBoard); // live screens: the approved copy
    expect(liveZoom(s(), IDS.camB)).toBe(approvedZoom + 2);
    expect(roomZoom(s(), IDS.camB)).toBe(approvedZoom);
    expect(s().liveDesign.brand.logoCorner).toBe('tr');
  });

  it('reset clears the approved copy so live screens follow the fresh draft', () => {
    approveFixedUltrasound();
    s().moveLogo('bl');
    expect(s().liveStatus).toBe('waiting');
    s().reset();
    expect(s().approved).toBeNull();
    expect(s().liveStatus).toBe('preview');
    expect(s().liveDesign).toBe(s().design);
  });

  it('the approved copy keeps its own logo when the draft logo is replaced or removed', () => {
    s().chooseFix('fix-zoom-b-hand');
    s().setLogo('data:image/png;base64,AAAA');
    s().sendForApproval();
    s().approve('Dana Whitlock');
    const approvedLogo = s().liveDesign.brand.logoAssetId!;
    s().setLogo('data:image/png;base64,BBBB');
    expect(s().liveStatus).toBe('waiting');
    expect(s().liveDesign.brand.logoAssetId).toBe(approvedLogo);
    expect(s().assets[approvedLogo]).toBe('data:image/png;base64,AAAA');
    s().setLogo(null);
    expect(s().assets[approvedLogo]).toBe('data:image/png;base64,AAAA');

    s().sendForApproval();
    s().approve('Dana Whitlock');
    expect(s().liveStatus).toBe('approved');
    expect(s().liveDesign.brand.logoAssetId).toBeNull();
  });
});
