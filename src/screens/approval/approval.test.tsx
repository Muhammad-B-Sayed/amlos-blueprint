import { beforeEach, describe, expect, it } from 'vitest';
import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import { useStore } from '../../state';
import { ApprovalView } from './index';
import BuilderScreen from '../builder';
import { blockReason, changedRows, changedSections, groupOperations, listItems, noteKey, viewerScreenLabel, worstCheck } from './model';
import { services } from '../../services';
import { runChecks } from '../../checks';
import { widenedRoom } from '../../checks/test-designs';
import { FIXTURES } from '../../fixtures';
import type { Design } from '../../contract';

const s = () => useStore.getState();
const render = () => renderToStaticMarkup(<ApprovalView {...s()} />);

/** The approval page for any Design, with its own Checks. */
function renderDesign(design: Design): string {
  const checks = runChecks(design);
  const count = (st: string) => checks.filter((c) => c.status === st).length;
  return renderToStaticMarkup(
    <ApprovalView design={design} approved={null} reviewerName={null} checks={checks} failCount={count('fail')} warnCount={count('warn')} diff={[]} approve={() => {}} />,
  );
}

/** The line under the privacy table about Keep-out areas. */
function keepOutLine(html: string): string {
  const m = html.match(/<p class="appr-sub">(Keep-out[^<]*)<\/p>/);
  if (!m) throw new Error('No Keep-out line');
  return m[1];
}

/** The Approve button's opening tag, so its disabled flag can be read. */
function approveButton(html: string): string {
  const m = html.match(/<button[^>]*>Approve version \d+/);
  if (!m) throw new Error('No Approve button');
  return m[0];
}

function sectionClass(html: string, id: string): string {
  const m = html.match(new RegExp(`<section class="([^"]*)" data-section="${id}"`));
  if (!m) throw new Error(`No section ${id}`);
  return m[1];
}

beforeEach(() => s().reset());

describe('approval screen', () => {
  it('draft with a failed Check: Approve is off and says why', () => {
    const html = render();
    expect(s().design.status).toBe('draft');
    expect(html).toContain('Draft. Not sent for approval yet.');
    expect(html).toContain('What this Design uses');
    expect(html).toContain('What will be set up');
    expect(html).toContain('Who sees what');
    expect(html).toContain('Notes and assumptions');
    expect(html).toContain('1 Check fails');
    expect(html).toContain('href="#/builder"');
    expect(approveButton(html)).toContain('disabled');
    expect(html).toContain('class="assumed"');
    for (const block of ['camera', 'hub', 'edge']) expect(html).toContain(`data-block="${block}"`);
    expect(html).toContain('All video stays on your own network. This Design records nothing.');
    expect(html).not.toContain('Changed since');
  });

  it('draft with no failures asks to send it for approval first', () => {
    s().chooseFix('fix-zoom-b-hand');
    const html = render();
    expect(html).toContain('Send it for approval from the builder first.');
    expect(approveButton(html)).toContain('disabled');
  });

  it('in review: the reason is gone, and approving shows the name and version', () => {
    s().chooseFix('fix-zoom-b-hand');
    s().sendForApproval();
    let html = render();
    expect(html).toContain('In review. Waiting for sign-off.');
    expect(html).not.toContain('Send it for approval from the builder first.');
    expect(html).toContain('Type your name to approve.');
    const version = s().design.version;
    s().approve('Dana Reyes');
    html = render();
    expect(html).toContain('Approved by Dana Reyes');
    expect(html).toContain(`Version ${version}`);
    expect(html).not.toMatch(/Approve version/);
  });

  it('changed after approval: shows only the differences, folds unchanged sections and asks again', () => {
    s().chooseFix('fix-zoom-b-hand');
    s().sendForApproval();
    s().approve('Dana Reyes');
    const approvedVersion = s().design.version;
    s().moveLogo('tl');
    const html = render();
    expect(html).toContain(`Changed since Dana Reyes approved version ${approvedVersion}`);
    expect(s().diff.length).toBeGreaterThan(0);
    for (const line of s().diff) expect(html).toContain(line);
    expect(html).toContain('Sign-off needed again');
    // Moving the logo changes one Edge step, so only "What will be set up" stays open, with that step marked.
    for (const id of ['items', 'privacy', 'notes']) expect(sectionClass(html, id)).toContain('collapsed');
    expect(sectionClass(html, 'operations')).not.toContain('collapsed');
    expect(html.match(/appr-chg-tag/g)).toHaveLength(1);
    expect(html).toMatch(/<li class="chg">Edge: show the [^<]* logo in the top left corner/);
    // Only the changed step shows: every other step is hidden until "Show all".
    const ops = services.describeOperations(s().design).length;
    expect(html).toContain(`1 of ${ops} changed`);
    expect(html).toContain(`Show all ${ops}`);
    const opsHtml = html.slice(html.indexOf('data-section="operations"'), html.indexOf('data-section="privacy"'));
    expect(opsHtml.match(/<li class="off">/g)).toHaveLength(ops - 1);
    expect(html).toMatch(/<div class="appr-sec-body only-changed">/);
    // The Camera and Hub groups have no change, so they hide too.
    expect(html).toMatch(/class="appr-op-group off" data-block="camera"/);
    expect(html).toMatch(/class="appr-op-group" data-block="edge"/);
    expect(approveButton(html)).toContain('disabled');
  });

  it('a tile swap after approval lists the swap and keeps notes folded', () => {
    s().chooseFix('fix-zoom-b-hand');
    s().sendForApproval();
    s().approve('Dana Reyes');
    const scene = s().design.scenes[0];
    const other = s().design.sources.find((x) => x.id !== scene.tiles[0].sourceId)!;
    s().swapTileSource(scene.id, 0, other.id);
    const html = render();
    expect(html).toContain('Changed since Dana Reyes');
    // The diff names Sources in running text: "now shows the probe hand instead of the trainer".
    expect(html).toContain(`now shows the ${other.label.toLowerCase()}`);
    expect(sectionClass(html, 'notes')).toContain('collapsed');
  });
});

describe('Keep-out line under the privacy table', () => {
  it('never promises a Keep-out area is hidden while its Check fails', () => {
    const line = keepOutLine(renderDesign(widenedRoom()));
    expect(line).not.toMatch(/never in any/);
    expect(line).toContain('Keep-out area: Corridor door.');
    expect(line).toContain('The Keep-out Check fails.');
    expect(line).toContain('The corridor door shows in the room View from Camera A in Scanning.');
  });

  it('says no View shows it only when every camera View passes its Keep-out Check', () => {
    for (const d of Object.values(FIXTURES)) {
      const line = keepOutLine(renderDesign(d));
      expect(line, d.id).toMatch(/The Keep-out Check passes for every camera View, so no View shows (it|them)\.$/);
    }
  });
});

describe('approval model', () => {
  it('lists every camera, Source and Mode with a block and its worst Check', () => {
    const d = s().design;
    const items = listItems(d, s().checks);
    expect(items).toHaveLength(d.cameras.length + d.sources.length + d.modes.length);
    expect(items.filter((i) => i.worst?.status === 'fail')).toHaveLength(1);
    expect(new Set(items.map((i) => i.block))).toEqual(new Set(['camera', 'hub', 'edge']));
  });

  it('marks new notes and assumptions as changed rows', () => {
    const sec = { items: [], operations: [], privacy: [], notes: { notes: ['a'], assumptions: ['x'] } };
    const rows = changedRows(sec, { ...sec, notes: { notes: ['a', 'b'], assumptions: [] } });
    expect([...rows]).toEqual([noteKey('note', 'b')]);
  });

  it('without an approved copy, shows every row and no Show all control', () => {
    const html = render();
    expect(html).not.toContain('Show all');
    expect(html).not.toContain('only-changed');
    expect(html).not.toMatch(/class="[^"]*\boff\b/);
  });

  it('worstCheck prefers fail over warn over pass', () => {
    const base = { checkId: 'reach' as const, subjectId: 'x', message: '', numbers: {} };
    const r = worstCheck([{ ...base, status: 'pass' }, { ...base, status: 'fail' }, { ...base, status: 'warn' }], 'x');
    expect(r?.status).toBe('fail');
    expect(worstCheck([], 'x')).toBeNull();
  });

  it('groups operations in block order and finds changed sections', () => {
    const d = s().design;
    const groups = groupOperations(services.describeOperations(d));
    expect(groups.map((g) => g.block)).toEqual(['camera', 'hub', 'edge']);
    const sec = { items: [], operations: [], privacy: [], notes: { notes: ['a'], assumptions: [] } };
    expect(changedSections(sec, { ...sec, notes: { notes: ['b'], assumptions: [] } })).toEqual({ items: false, operations: false, privacy: false, notes: true });
    expect(blockReason({ ...d, status: 'in_review' }, 0)).toBeNull();
  });

  it('marks items whose step is assumed in the top table, and leaves non-assumed designs clean', () => {
    const ultraItems = listItems(FIXTURES['hands-on-training'], runChecks(FIXTURES['hands-on-training']));
    expect(ultraItems.filter((i) => i.assumed).map((i) => i.id)).toEqual(['src-scan-image']);

    const ultraHtml = renderDesign(FIXTURES['hands-on-training']);
    const itemsSection = ultraHtml.slice(ultraHtml.indexOf('data-section="items"'), ultraHtml.indexOf('data-section="operations"'));
    expect(itemsSection.match(/class="assumed"/g)).toHaveLength(1);
    expect(itemsSection).toMatch(/<b>Scan image<\/b>\s*<span class="assumed"/);

    for (const key of ['classroom', 'design-review'] as const) {
      const d = FIXTURES[key];
      expect(listItems(d, runChecks(d)).some((i) => i.assumed), key).toBe(false);
      const html = renderDesign(d);
      const top = html.slice(html.indexOf('data-section="items"'), html.indexOf('data-section="operations"'));
      expect(top, key).not.toContain('class="assumed"');
    }

    // If design review gets a device Source, its top-table row picks up the assumed tag too.
    const withDevice = structuredClone(FIXTURES['design-review']);
    withDevice.sources.push({ id: 'src-rig', label: 'Test rig', block: 'hub', kind: 'device', art: 'scan' });
    const withDeviceItems = listItems(withDevice, runChecks(withDevice));
    expect(withDeviceItems.find((i) => i.id === 'src-rig')?.assumed).toBe(true);
  });

  it("names the viewer's screen after the first viewer Role, on the builder's button", () => {
    expect(viewerScreenLabel(FIXTURES['hands-on-training'])).toBe("Trainee's screen");
    expect(viewerScreenLabel(FIXTURES.classroom)).toBe("Student's screen");
    expect(viewerScreenLabel(FIXTURES['design-review'])).toBe("Engineer's screen");
    const noViewer = structuredClone(FIXTURES.classroom);
    noViewer.roles = noViewer.roles.filter((r) => r.app !== 'viewer');
    expect(viewerScreenLabel(noViewer)).toBe("Viewer's screen");

    // The approval page no longer opens a copy of the viewer's screen: the delivered apps open from the builder.
    expect(renderDesign(FIXTURES.classroom)).not.toContain('Student&#x27;s screen');

    // Builder toolbar button uses the same viewer Role label across all three Designs.
    const initial = useStore.getInitialState();
    const saved = { ...initial };
    try {
      for (const [template, expected] of [
        ['hands-on-training', 'Trainee&#x27;s screen'],
        ['classroom', 'Student&#x27;s screen'],
        ['design-review', 'Engineer&#x27;s screen'],
      ] as const) {
        useStore.getState().loadDesign(template);
        Object.assign(initial, useStore.getState());
        const html = renderToString(<BuilderScreen />);
        expect(html, template).toContain(expected);
      }
    } finally {
      Object.assign(initial, saved);
    }
  });

  it('offers Export JSON only once an approved copy exists', () => {
    const draft = render();
    expect(draft).toContain('Back to the builder');
    // The design tool has no meeting toolbar: its actions sit in the top bar.
    expect(draft).not.toContain('class="bar"');
    expect(draft).toContain('Print');
    expect(draft).not.toContain('Export JSON');

    const approved: Design = { ...structuredClone(FIXTURES.classroom), status: 'approved' };
    const checks = runChecks(approved);
    const html = renderToStaticMarkup(
      <ApprovalView design={approved} approved={approved} reviewerName="A reviewer" checks={checks} failCount={0} warnCount={0} diff={[]} approve={() => {}} />,
    );
    expect(html).toContain('Export JSON');
    // Still offered after a later edit, since the approved copy is what it writes.
    const edited: Design = { ...structuredClone(approved), version: 2, status: 'draft' };
    const after = renderToStaticMarkup(
      <ApprovalView design={edited} approved={approved} reviewerName="A reviewer" checks={checks} failCount={0} warnCount={0} diff={[]} approve={() => {}} />,
    );
    expect(after).toContain('Export JSON');
  });

  it('puts the see-through presenter in the Camera steps on the classroom page', () => {
    const html = renderDesign(FIXTURES.classroom);
    const camera = html.slice(html.indexOf('data-block="camera"'), html.indexOf('data-block="hub"'));
    expect(camera).toContain('Camera: show the presenter see-through in front of the blackboard');
  });

  it('says on the classroom page that standing students may appear in the blackboard View', () => {
    const html = renderDesign(FIXTURES.classroom);
    const privacy = html.slice(html.indexOf('data-section="privacy"'), html.indexOf('data-section="notes"'));
    expect(privacy).toContain('People who stand or walk through it may appear in the blackboard View in Lecture.');
  });
});
