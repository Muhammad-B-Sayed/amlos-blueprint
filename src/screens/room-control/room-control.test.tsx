import { beforeEach, describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { useStore } from '../../state';
import RoomControlScreen from './index';
import { WAITING_NOTICE } from '../viewer/LiveNotice';
import { canNudge, framingWords, permissionLines, refocusedWords, stillSource, viewsFed, zoomFixedReason } from './model';
import { FIXTURES } from '../../fixtures';
import { watcherModes } from '../../approval/privacy';

const s = () => useStore.getState();
const mode = (label: string) => s().design.modes.find((m) => m.label === label);
const cam = (label: string) => s().design.cameras.find((c) => c.label === label)!;

beforeEach(() => {
  s().reset();
  Object.assign(useStore.getInitialState(), useStore.getState());
});

describe('room control app', () => {
  it('renders Mode buttons, the trainee preview, a row per camera and the fix panel', () => {
    const html = renderToString(<RoomControlScreen />);
    expect(html).toContain('class="win"');
    for (const m of s().design.modes) expect(html).toContain(m.label);
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('What trainees see now');
    expect(html).toContain('Trainees can arrange their own tiles');
    expect(html).toContain('Frames the probe hand, room and whiteboard');
    expect(html.match(/Refocus</g)).toHaveLength(s().design.cameras.length);
    expect(html).toContain('assumed');
    expect(html).toContain('its zoom is fixed here');
  });

  it('offers zoom nudge only on a camera that frames one target, so Camera B after the fix', () => {
    const scanning = mode('Scanning');
    expect(canNudge(cam('Camera A'), scanning)).toBe(false);
    expect(canNudge(cam('Camera B'), scanning)).toBe(false);
    expect(zoomFixedReason(s().design, cam('Camera A'), scanning)).toMatch(/Feeds 3 Views/);

    s().chooseFix('fix-zoom-b-hand');
    const after = mode('Scanning');
    expect(canNudge(cam('Camera B'), after)).toBe(true);
    expect(canNudge(cam('Camera A'), after)).toBe(false);
    expect(framingWords(s().design, cam('Camera B'), after)).toBe('Frames the probe hand');
  });

  it('describes Permission levels and refocus time in words', () => {
    expect(permissionLines(s().design, mode('Briefing'))[0].text).toBe("Trainees can't change their screen");
    expect(refocusedWords(null, 0)).toBeNull();
    expect(refocusedWords(1000, 5000)).toBe('Refocused just now');
    expect(refocusedWords(0 + 1, 3 * 60000 + 1)).toBe('Refocused 3 min ago');
  });

  it('nudges live zoom in steps of 0.5 without changing the Design', () => {
    s().chooseFix('fix-zoom-b-hand');
    const version = s().design.version;
    s().nudgeZoom(cam('Camera B').id, 0.5);
    expect(s().cameraLive[cam('Camera B').id].zoomOffset).toBe(0.5);
    expect(s().design.version).toBe(version);
  });

  it('shows no thumbnail for a camera with no Source in the current Mode', () => {
    s().loadDesign('classroom');
    const lecture = mode('Lecture')!;
    expect(stillSource(s().design, cam('Bench camera'), lecture)).toBeUndefined();
    s().setMode(lecture.id);
    const html = renderToString(<RoomControlScreen />);
    expect(html).not.toContain('Demo bench');
    expect(html).toContain('rc-still-none');
  });

  it('shows a camera thumbnail only where the privacy table says the room control Role sees it', () => {
    for (const d of Object.values(FIXTURES)) {
      const controllers = d.roles.filter((r) => r.app === 'room-control');
      for (const m of d.modes) {
        for (const c of d.cameras) {
          const still = stillSource(d, c, m);
          if (!still) {
            expect(viewsFed(d, c, m), `${d.id} ${m.id} ${c.id}`).toEqual([]);
            continue;
          }
          for (const r of controllers) expect(watcherModes(d, still.id).get(r.id) ?? [], `${d.id} ${m.id} ${c.id}`).toContain(m.id);
        }
      }
    }
  });

  it('follows the draft before approval, shows the approved version after, and a waiting notice while a newer draft waits', () => {
    const serverSnapshot = () => Object.assign(useStore.getInitialState(), useStore.getState());
    serverSnapshot();
    const beforeHtml = renderToString(<RoomControlScreen />);
    expect(beforeHtml).toContain(`Previewing draft ${s().design.version}`);
    expect(beforeHtml).not.toContain('waiting for sign-off');

    s().chooseFix('fix-zoom-b-hand');
    s().sendForApproval();
    s().approve('Dana Whitlock');
    const approvedVersion = s().approved!.version;
    serverSnapshot();
    const approvedHtml = renderToString(<RoomControlScreen />);
    expect(approvedHtml).not.toContain('waiting for sign-off');
    expect(approvedHtml).toContain(`Approved version ${approvedVersion}`);
    expect(approvedHtml).toContain('Frames the probe hand');

    // Edit draft after approval.
    s().swapTileSource('scene-scanning', 3, 'src-slides');
    const draftVersion = s().design.version;
    serverSnapshot();
    const waitingHtml = renderToString(<RoomControlScreen />);
    expect(draftVersion).toBeGreaterThan(approvedVersion);
    expect(waitingHtml).toContain(WAITING_NOTICE);
    expect(waitingHtml).toContain(`Approved version ${approvedVersion}`);
    // The preview grid still shows the approved Whiteboard tile, not the draft's Slides.
    expect(waitingHtml).toContain('Whiteboard');
    expect(waitingHtml).not.toContain('>Slides<');

    // Approving the newer draft switches room control to it and the notice goes away.
    s().sendForApproval();
    s().approve('Dana Whitlock');
    serverSnapshot();
    const newerHtml = renderToString(<RoomControlScreen />);
    expect(newerHtml).not.toContain('waiting for sign-off');
    expect(newerHtml).toContain(`Approved version ${draftVersion}`);
  });
});
