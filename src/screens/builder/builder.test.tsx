import { beforeEach, describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { useStore } from '../../state';
import BuilderScreen from '.';
import type { CheckResult } from '../../contract';
import { fixtureFor } from '../../fixtures';
import { NEEDS_LIVE, replayEdit } from '../../agent/replay';
import { appHref, approvalBlock, exampleRequests, isTrimmed, sortChecks, worstStatus } from './logic';

describe('builder screen', () => {
  beforeEach(() => useStore.getState().reset());

  it('renders the conversation first, the build pane, and no meeting toolbar', () => {
    const s = useStore.getState();
    const html = renderToString(<BuilderScreen />);
    expect(html).toContain('class="win"');
    expect(html).not.toContain('class="bar"');
    expect(html).not.toContain('bld-strip');
    expect(html.indexOf('bt-talk')).toBeLessThan(html.indexOf('bt-build'));
    expect(html).toContain('role="log"');
    expect(html).toContain('Describe a change');
    for (const label of ['Template', 'Logo', 'Cameras', 'Views', 'Modes', 'Screen', 'Room plan', 'Camera view', 'Checks', 'Send for approval']) expect(html).toContain(label);
    expect(html).toContain(`Draft ${s.design.version}`);
    for (const req of exampleRequests(s.design, s.modeId)) expect(html).toContain(req);

    // The first draft has a failed Check: its card sits in the conversation with its two fixes, and sending is blocked.
    expect(s.failCount).toBeGreaterThan(0);
    expect(html).toContain('bt-fixcard');
    expect(html).toContain('185 of 960 px');
    for (const f of s.fixOffers[0].fixes) expect(html).toContain(f.label);
    expect(html).toContain('1 Check fails');
    expect(html).toMatch(/Fix \d+ failed Check/);
    expect(html).toMatch(/<button[^>]*class="cta"[^>]*aria-disabled="true"/);
    // With a failed Check the pane opens on the camera that shows it.
    expect(html).toContain('data-testid="camera-view"');
    expect(html).toContain('Show Camera A');
  });

  it('lists the Checks on the Checks tab, fails first, and only there', () => {
    const html = renderToString(<BuilderScreen initialTab="checks" />);
    expect(html.indexOf('data-status="fail"')).toBeLessThan(html.search(/data-status="(warn|pass)"/));
    expect(html).toContain('bld-checks');
    const screen = renderToString(<BuilderScreen initialTab="screen" />);
    expect(screen).not.toContain('bld-checks');
    expect(screen).toContain('Trainee&#x27;s screen, Scanning. Preview.');
    expect(screen).toContain('class="vgrid preview"');
  });

  it('shows only the conversation while a new Design is drafted or the assistant is asking', () => {
    const initial = useStore.getInitialState();
    const saved = { ...initial };
    try {
      Object.assign(initial, { ...useStore.getState(), phase: 'asking', pendingQuestions: ['Do you scan a practice model or a real person?'], answers: [] });
      const html = renderToString(<BuilderScreen />);
      expect(html).toContain('bt solo');
      expect(html).not.toContain('bt-build');
      expect(html).not.toContain('bt-fixcard');
      expect(html).not.toContain('Send for approval');
      expect(html).not.toContain('Check fails');
      expect(html).toContain('Question 1 of 1');
      expect(html).toContain('Type your answer');
    } finally {
      Object.assign(initial, saved);
    }
  });

  it('after a fix, the failed Check passes and sending is allowed', () => {
    // A server render reads the store's initial state object, so copy the live state into it for this render.
    const initial = useStore.getInitialState();
    const saved = { ...initial };
    try {
      const s = useStore.getState();
      useStore.getState().chooseFix(s.fixOffers[0].fixes[0].id);
      expect(useStore.getState().failCount).toBe(0);
      Object.assign(initial, useStore.getState());
      const html = renderToString(<BuilderScreen />);
      expect(html).not.toContain('data-status="fail"');
      expect(html).toContain('No Check fails, 1 warning');
      expect(html).toContain('bt-status warn');
      expect(html).not.toContain('bt-fixcard');
      expect(html).not.toContain('All Checks pass');
      expect(html).not.toMatch(/<button[^>]*class="cta"[^>]*aria-disabled/);
      expect(html).toContain(`Draft ${useStore.getState().design.version}`);
    } finally {
      Object.assign(initial, saved);
    }
  });

  it('helpers order Checks and pick the worst status', () => {
    const r = (status: 'pass' | 'warn' | 'fail', subjectId: string) => ({ checkId: 'reach' as const, status, subjectId, message: '', numbers: {} });
    expect(sortChecks([r('pass', 'a'), r('warn', 'b'), r('fail', 'c'), r('pass', 'd')]).map((x) => x.subjectId)).toEqual(['c', 'b', 'a', 'd']);
    expect(worstStatus([r('pass', 'a'), r('warn', 'b')])).toBe('warn');
    expect(worstStatus([])).toBeNull();
    const d = useStore.getState().design;
    expect(approvalBlock(d, 0)).toBeNull();
    expect(approvalBlock({ ...d, status: 'in_review' }, 0)).toBe('Waiting for sign-off');
  });
});

describe('builder helpers for the demo', () => {
  const deps = { runChecks: () => [], proposeFixes: () => [] };

  it.each(['hands-on-training', 'classroom', 'design-review'] as const)('every example request for %s works in replay, in every Mode', (t) => {
    const d = fixtureFor(t);
    for (const m of d.modes) {
      const examples = exampleRequests(d, m.id);
      expect(examples.length).toBe(2);
      for (const req of examples) {
        const out = replayEdit(d, req, deps);
        expect(out.message, req).not.toBe(NEEDS_LIVE);
        expect(out.design, req).not.toEqual(d);
      }
    }
  });

  it('suggests the room-to-slides swap in Scanning', () => {
    const d = fixtureFor('hands-on-training');
    const scanning = d.modes.find((m) => m.label === 'Scanning')!;
    expect(exampleRequests(d, scanning.id)).toEqual(['move the logo to the bottom left', 'swap the room tile for slides']);
  });

  it('lists fails, then warnings, then Keep-out results, then the rest, and tags a trimmed Keep-out pass', () => {
    const r = (checkId: CheckResult['checkId'], status: CheckResult['status'], inFrame = 0): CheckResult => ({
      checkId,
      status,
      subjectId: `${checkId}-${status}-${inFrame}`,
      message: inFrame ? 'The door is in the picture but trimmed out of the room View.' : '',
      numbers: { inFrame },
    });
    const list = [r('reach', 'pass'), r('keep-out', 'pass'), r('legibility', 'warn'), r('keep-out', 'pass', 1), r('crop-sharpness', 'fail')];
    expect(sortChecks(list).map((x) => x.subjectId)).toEqual([
      'crop-sharpness-fail-0',
      'legibility-warn-0',
      'keep-out-pass-1',
      'keep-out-pass-0',
      'reach-pass-0',
    ]);
    expect(isTrimmed(list[3])).toBe(true);
    expect(isTrimmed(list[1])).toBe(false);
    const html = renderToString(<BuilderScreen initialTab="checks" />);
    // Only the Room View says it trims the corridor door, so only it carries the tag.
    expect(html.match(/Trimmed out/g)?.length).toBe(1);
    // The other passes fold into one row under it, so the failure and the warning stay in view.
    expect(html).toMatch(/more Checks? pass/);
    expect(html.indexOf('Trimmed out')).toBeLessThan(html.search(/more Checks? pass/));
    expect(html).not.toContain('Camera reach');
  });

  it('links to the other apps and keeps ?replay=1', () => {
    expect(appHref('room', { pathname: '/', search: '?replay=1' })).toBe('/live.html?replay=1#/room');
    expect(appHref('viewer', { pathname: '/', search: '' })).toBe('/live.html#/viewer');
    expect(appHref('viewer', { pathname: '/index.html', search: '?replay=1' })).toBe('/live.html?replay=1#/viewer');
    const html = renderToString(<BuilderScreen />);
    expect(html).toContain('Room control');
    expect(html).toContain('Trainee&#x27;s screen');
  });

  it('has Room plan and Camera view tabs, and renders the computed Camera view', () => {
    const planHtml = renderToString(<BuilderScreen initialTab="plan" />);
    expect(planHtml).toContain('role="tablist"');
    expect(planHtml).toContain('Camera view');
    expect(planHtml).toMatch(/Room plan, \d+ by \d+ ft/);

    const camHtml = renderToString(<BuilderScreen initialTab="camera" />);
    expect(camHtml).toContain('data-testid="camera-view"');
    expect(camHtml).toContain('Camera A');
    expect(camHtml).toContain('Camera B');
    expect(camHtml).toContain('185 px');
    expect(camHtml).toContain('Corridor door');
    expect(camHtml).toContain('Simulated camera · Estimated framing');
  });
});
