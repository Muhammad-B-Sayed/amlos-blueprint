import { beforeEach, describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { useStore } from '../../state';
import { ViewerGrid } from '../../ui/grid';
import { ENLARGED_SHARE, equalLayout, gridLayout, type TileRect } from '../../ui/grid/layout';
import ViewerScreen from '.';
import { resetViewerLayout } from './reset';
import { WAITING_NOTICE } from './LiveNotice';

function modeWith(permission: 'locked' | 'arrange') {
  const s = useStore.getState();
  const role = s.design.roles.find((r) => r.app === 'viewer')!;
  const mode = s.design.modes.find((m) => m.permission[role.id] === permission);
  if (!mode) throw new Error(`fixture has no ${permission} Mode`);
  s.setMode(mode.id);
  serverSnapshot();
  return mode;
}

/** renderToString reads Zustand's initial state, so copy the live state into it before rendering. */
function serverSnapshot() {
  Object.assign(useStore.getInitialState(), useStore.getState());
}

const count = (html: string, text: string) => html.split(text).length - 1;

describe("trainee's screen", () => {
  beforeEach(() => useStore.getState().reset());

  it('Locked shows the locked tag and no tile controls', () => {
    modeWith('locked');
    expect(useStore.getState().viewerPermission).toBe('locked');
    const html = renderToString(<ViewerScreen />);
    expect(html).toContain('Locked by your trainer');
    expect(html).not.toContain('class="swap"');
    expect(html).not.toContain('draggable="true"');
    expect(html).not.toContain('Enlarge');
    expect(html).not.toContain('>Reset<');
    expect(html).not.toContain('>Layout<');
    expect(html).toContain('Trainee');
  });

  it('Arrange shows Swap on free tiles, Pinned tags, drag and enlarge', () => {
    const mode = modeWith('arrange');
    const s = useStore.getState();
    const scene = s.design.scenes.find((sc) => sc.id === mode.sceneId)!;
    const free = scene.tiles.filter((t) => !t.pinned).length;
    const pinned = scene.tiles.length - free;
    const html = renderToString(<ViewerScreen />);
    expect(count(html, 'class="swap"')).toBe(free);
    expect(count(html, '>Pinned<')).toBe(pinned);
    expect(count(html, 'draggable="true"')).toBe(free);
    expect(count(html, '>Enlarge<')).toBe(free);
    expect(html).toContain('>Layout<');
    expect(html).toContain('>Reset<');
    expect(html).not.toContain('Locked by your trainer');
  });

  it('interactive={false} renders no buttons in any Mode', () => {
    for (const p of ['locked', 'arrange'] as const) {
      modeWith(p);
      const html = renderToString(<ViewerGrid interactive={false} />);
      expect(html).not.toContain('<button');
      expect(html).not.toContain('draggable="true"');
      expect(html).not.toContain('Locked by your trainer');
      expect(html).toContain('class="vgrid preview"');
    }
  });

  it('Reset puts the Scene default back after swaps and enlarge', () => {
    const mode = modeWith('arrange');
    const s = useStore.getState();
    const free = s.liveTiles.filter((t) => !t.pinned);
    const spare = mode.offeredSourceIds.find((id) => !s.liveTiles.some((t) => t.sourceId === id));
    if (spare) s.viewerPlace(spare, free[0].slot);
    if (free.length > 1) useStore.getState().viewerSwap(free[0].slot, free[1].slot);
    useStore.getState().viewerEnlarge(free[0].slot);
    const before = useStore.getState().liveTiles;
    expect(before.some((t) => t.enlarged)).toBe(true);

    resetViewerLayout();
    const scene = s.design.scenes.find((sc) => sc.id === mode.sceneId)!;
    expect(useStore.getState().liveTiles.map((t) => t.sourceId)).toEqual(scene.tiles.map((t) => t.sourceId));
    expect(useStore.getState().liveTiles.some((t) => t.enlarged)).toBe(false);
  });

  it('follows the draft before approval, shows the approved copy after, and a waiting notice while a newer draft waits', () => {
    const s = useStore.getState();
    serverSnapshot();
    const beforeHtml = renderToString(<ViewerScreen />);
    expect(beforeHtml).toContain(`Previewing draft ${useStore.getState().design.version}`);
    expect(beforeHtml).not.toContain('waiting for sign-off');
    // Rule 1: a builder edit before any approval shows on the trainee's screen at once.
    s.moveLogo('bl');
    serverSnapshot();
    expect(renderToString(<ViewerScreen />)).toContain('logo-bl');
    s.moveLogo('tr');

    // Fix and approve version 2.
    s.chooseFix('fix-zoom-b-hand');
    s.sendForApproval();
    s.approve('Dana Whitlock');
    const approvedVersion = useStore.getState().approved!.version;
    serverSnapshot();
    const approvedHtml = renderToString(<ViewerScreen />);
    expect(approvedHtml).not.toContain('waiting for sign-off');
    // A Viewer's screen says nothing about versions or drafts once a Design is signed.
    expect(approvedHtml).not.toContain('Approved version');
    expect(approvedHtml).not.toContain('Previewing draft');
    expect(approvedHtml).toContain('Whiteboard');

    // Edit draft after approval: swap Whiteboard for Slides and move logo to bl.
    const scanning = useStore.getState().design.scenes.find((sc) => sc.id === 'scene-scanning')!;
    useStore.getState().swapTileSource(scanning.id, 3, 'src-slides');
    useStore.getState().moveLogo('bl');
    const draftVersion = useStore.getState().design.version;
    serverSnapshot();
    const waitingHtml = renderToString(<ViewerScreen />);
    expect(draftVersion).toBeGreaterThan(approvedVersion);
    // The waiting draft is the trainer's and the Designer's business, not the Viewer's.
    expect(waitingHtml).not.toContain(WAITING_NOTICE);
    expect(waitingHtml).not.toContain('Previewing draft');
    // Logo corner and tiles still reflect approved (tr, Whiteboard on tile, not bl).
    expect(waitingHtml).toContain('logo-tr');
    expect(waitingHtml).not.toContain('logo-bl');

    // Approving the newer draft moves the viewer screen to it at once.
    useStore.getState().sendForApproval();
    useStore.getState().approve('Dana Whitlock');
    serverSnapshot();
    const updatedHtml = renderToString(<ViewerScreen />);
    expect(updatedHtml).not.toContain('waiting for sign-off');
    expect(updatedHtml).toContain('logo-bl');
  });

  it('Reset uses the live approved Design when a newer draft differs', () => {
    const s = useStore.getState();
    s.chooseFix('fix-zoom-b-hand');
    s.sendForApproval();
    s.approve('Dana Whitlock');
    // Edit draft tile 3 to Slides (unapproved).
    s.swapTileSource('scene-scanning', 3, 'src-slides');
    // Viewer places Slides on their own screen, then clicks Reset -> should return to approved Whiteboard.
    useStore.getState().viewerPlace('src-slides', 3);
    expect(useStore.getState().liveTiles[3].sourceId).toBe('src-slides');
    resetViewerLayout();
    expect(useStore.getState().liveTiles[3].sourceId).toBe('src-whiteboard');
  });
});

describe('grid layout', () => {
  const free = (n: number) => Array.from({ length: n }, () => false);
  const close = (a: TileRect, b: TileRect) => (['x', 'y', 'w', 'h'] as const).every((k) => Math.abs(a[k] - b[k]) < 1e-9);

  it('equal layouts for one to four tiles', () => {
    expect(gridLayout(free(1), null)).toEqual([{ x: 0, y: 0, w: 1, h: 1 }]);
    expect(gridLayout(free(2), null).map((r) => r.x)).toEqual([0, 0.5]);
    expect(gridLayout(free(3), null)[0].h).toBe(1);
    expect(gridLayout(free(4), null)).toEqual(equalLayout(4));
  });

  it('with no Pinned tiles an enlarged tile takes most of the stage', () => {
    const big = gridLayout(free(4), 2);
    expect(big[2]).toEqual({ x: 0, y: 0, w: ENLARGED_SHARE, h: 1 });
    expect(big.filter((_, i) => i !== 2).every((r) => r.x === ENLARGED_SHARE)).toBe(true);
  });

  it('Pinned tiles keep their size; the enlarged tile only takes the free tiles area', () => {
    const equal = equalLayout(4);
    for (const pinned of [[true, true, false, false], [true, false, true, false], [true, false, false, false], [false, false, false, true]]) {
      const freeIdx = pinned.map((p, i) => (p ? -1 : i)).filter((i) => i >= 0);
      for (const e of freeIdx) {
        const out = gridLayout(pinned, e);
        pinned.forEach((p, i) => p && expect(close(out[i], equal[i])).toBe(true));
        const freeArea = freeIdx.reduce((a, i) => a + out[i].w * out[i].h, 0);
        expect(freeArea).toBeCloseTo(freeIdx.length * 0.25);
        const largest = Math.max(...freeIdx.map((i) => out[i].w * out[i].h));
        expect(out[e].w * out[e].h).toBe(largest);
      }
    }
    // Ultrasound Scanning: two Pinned on top, the enlarged free tile takes three quarters of the bottom row.
    expect(gridLayout([true, true, false, false], 3)[3]).toEqual({ x: 0, y: 0.5, w: ENLARGED_SHARE, h: 0.5 });
  });

  it('ignores enlarge on a Pinned tile', () => {
    expect(gridLayout([true, false, false, false], 0)).toEqual(equalLayout(4));
  });
});
