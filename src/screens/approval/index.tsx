// Approval screen (task U5). A named person signs off on a Design before it reaches a real room.
import { useMemo, useState, type ReactNode } from 'react';
import { buildDesignExport } from '../../approval';
import type { CheckResult, Design } from '../../contract';
import { TEMPLATE_LABELS } from '../../fixtures';
import { services } from '../../services';
import { useStore, type StoreState } from '../../state';
import { APP_NAME, AppWindow, Assumed, Badge, Button, Chip, Icon, SidePanel, navigate } from '../../ui/kit';
import {
  BLOCK_LABEL,
  BLOCK_ROLE,
  STATUS_WORD,
  blockReason,
  changedRows,
  changedSections,
  groupOperations,
  keepOutLine,
  listItems,
  noteKey,
  otherChecks,
  viewerScreenLabel,
  type Block,
  type SectionId,
  type Sections,
} from './model';
import './approval.css';

const BLOCK_DOT: Record<Block, 'blue' | 'green' | 'grey'> = { camera: 'blue', hub: 'green', edge: 'grey' };

function sectionsFor(d: Design, checks: CheckResult[]): Sections {
  const operations = services.describeOperations(d);
  return {
    items: listItems(d, checks, operations),
    operations,
    privacy: services.privacyRows(d),
    notes: { notes: d.notes, assumptions: d.assumptions },
  };
}

function downloadJson(filename: string, json: string) {
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function statusWords(d: Design, reviewer: string | null): string {
  if (d.status === 'approved') return `Approved by ${reviewer ?? 'the reviewer'}.`;
  if (d.status === 'in_review') return 'In review. Waiting for sign-off.';
  return 'Draft. Not sent for approval yet.';
}

function StatusChip({ d }: { d: Design }) {
  if (d.status === 'approved') return <Chip dot="green">Approved, version {d.version}</Chip>;
  if (d.status === 'in_review') return <Chip dot="blue">In review, version {d.version}</Chip>;
  return <Chip dot="amber">Draft {d.version}</Chip>;
}

function CheckBadge({ result }: { result: CheckResult | null }) {
  if (!result) return <span className="appr-none">No Check</span>;
  return (
    <Badge inline tone={result.status}>
      {STATUS_WORD[result.status]}
    </Badge>
  );
}

/** A small "Changed" tag on a row that differs from the approved version. */
function ChangedTag({ on }: { on: boolean }) {
  return on ? <span className="appr-chg-tag">Changed</span> : null;
}

/**
 * How a section shows. full: no approved copy to compare with. folded: nothing in it changed since
 * approval. diff: something changed, so only the changed rows show until the reviewer asks for all.
 */
type SectionShow = 'full' | 'folded' | 'diff';

function Section({
  id,
  title,
  note,
  show,
  total,
  changed,
  children,
}: {
  id: SectionId;
  title: string;
  note?: string;
  show: SectionShow;
  total: number;
  changed: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const collapsed = show === 'folded' && !open;
  const onlyChanged = show === 'diff' && !all;
  return (
    <section className={collapsed ? 'appr-sec collapsed' : 'appr-sec'} data-section={id}>
      <div className="appr-sec-head">
        <h2>{title}</h2>
        {show === 'folded' && (
          <button
            type="button"
            className="appr-toggle"
            aria-expanded={open}
            aria-label={open ? `Hide: ${title}` : `Unchanged. Show: ${title}`}
            onClick={() => setOpen(!open)}
          >
            {open ? 'Hide' : 'Unchanged. Show'}
          </button>
        )}
        {show === 'diff' && (
          <span className="appr-note">
            {changed} of {total} changed{' '}
            {total > changed && (
              <button type="button" className="appr-toggle" aria-pressed={all} onClick={() => setAll(!all)}>
                {all ? 'Show changes only' : `Show all ${total}`}
              </button>
            )}
          </span>
        )}
        {show === 'full' && note && <span className="appr-note">{note}</span>}
      </div>
      <div className={onlyChanged ? 'appr-sec-body only-changed' : 'appr-sec-body'}>
        {children}
        {onlyChanged && changed === 0 && <p className="appr-sub">Nothing here is new or different. Removals are listed at the top.</p>}
      </div>
    </section>
  );
}

export default function ApprovalScreen() {
  // One field per call, per the selector warning in src/state/README.md.
  const design = useStore((s) => s.design);
  const approved = useStore((s) => s.approved);
  const reviewerName = useStore((s) => s.reviewerName);
  const approvedAt = useStore((s) => s.approvedAt);
  const checks = useStore((s) => s.checks);
  const failCount = useStore((s) => s.failCount);
  const warnCount = useStore((s) => s.warnCount);
  const diff = useStore((s) => s.diff);
  const approve = useStore((s) => s.approve);
  return (
    <ApprovalView
      design={design}
      approved={approved}
      reviewerName={reviewerName}
      approvedAt={approvedAt}
      checks={checks}
      failCount={failCount}
      warnCount={warnCount}
      diff={diff}
      approve={approve}
    />
  );
}

export type ApprovalViewProps = Pick<StoreState, 'design' | 'approved' | 'reviewerName' | 'checks' | 'failCount' | 'warnCount' | 'diff'> & {
  approvedAt?: number | null;
  approve: (name: string) => void;
};

/** The screen drawn from plain props, so tests can render any state. */
/** "21 Nov 2026, 8:45 p.m." in the reader's own time zone. */
function signedWhen(at: number): string {
  return new Intl.DateTimeFormat('en-CA', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(at));
}

export function ApprovalView({ design, approved, reviewerName, approvedAt, checks, failCount, warnCount, diff, approve }: ApprovalViewProps) {
  const [name, setName] = useState('');

  const current = useMemo(() => sectionsFor(design, checks), [design, checks]);
  const others = useMemo(() => otherChecks(design, checks), [design, checks]);
  const keepOut = useMemo(() => keepOutLine(design, checks), [design, checks]);
  // Changed since approval: an approved copy exists and the Design is no longer that copy.
  const changedSince = approved !== null && design.status !== 'approved';
  const compared = useMemo(() => {
    if (!changedSince || !approved) return null;
    const before = sectionsFor(approved, services.runChecks(approved));
    return { sections: changedSections(before, current), rows: changedRows(before, current) };
  }, [changedSince, approved, current]);
  const changed = compared?.sections ?? null;
  // Export is offered only once an approved copy exists, and writes that copy.
  const exported = useMemo(() => buildDesignExport(approved), [approved]);
  const showOf = (id: SectionId): SectionShow => (changed === null ? 'full' : changed[id] ? 'diff' : 'folded');
  const isChanged = (section: SectionId, id: string) => compared?.rows.has(`${section}:${id}`) ?? false;
  const noteChanged = (list: 'note' | 'assumption', text: string) => compared?.rows.has(noteKey(list, text)) ?? false;
  const countChanged = (section: SectionId, ids: string[]) => ids.filter((id) => isChanged(section, id)).length;
  // An unchanged row in a "diff" section gets "off": hidden on screen until "Show all", printed anyway.
  const rowClass = (section: SectionId, id: string, bad: boolean) =>
    [bad ? 'bad' : '', isChanged(section, id) ? 'chg' : changed ? 'off' : ''].filter(Boolean).join(' ') || undefined;

  const reason = blockReason(design, failCount);
  const signed = design.status === 'approved';
  const trimmed = name.trim();
  const canApprove = !signed && reason === null && trimmed.length > 0;
  const groups = groupOperations(current.operations);
  const reviewer = reviewerName ?? 'the reviewer';
  const when = approvedAt ? signedWhen(approvedAt) : null;

  const signOff = signed ? (
    <div className="appr-signed">
      <b>Approved by {reviewer}</b>
      <span>
        Version {design.version}
        {when && `, signed ${when}`}
      </span>
      <p className="hint">Any later change to the Design asks for sign-off again.</p>
    </div>
  ) : (
    <form
      className="appr-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (canApprove) approve(trimmed);
      }}
    >
      <b>{changedSince ? 'Sign-off needed again' : 'Sign-off needed'}</b>
      <p className="hint">
        You approve version {design.version} for {design.brand.name}. A named person signs before anything is installed.
      </p>
      <label htmlFor="appr-name">Your name</label>
      <input id="appr-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" autoComplete="name" />
      <Button primary disabled={!canApprove} onClick={() => canApprove && approve(trimmed)}>
        Approve version {design.version}
      </Button>
      {reason ? (
        <p className="appr-reason" role="status">
          {reason.text} {reason.link && <a href="#/builder">Open the builder</a>}
        </p>
      ) : (
        trimmed.length === 0 && <p className="hint">Type your name to approve.</p>
      )}
    </form>
  );

  return (
    <AppWindow
      title={APP_NAME}
      subtitle={`Approval, ${design.brand.name}`}
      markIcon="approve"
      right={
        <>
          <StatusChip d={design} />
          <span className="appr-acts">
            <button type="button" className="appr-act" onClick={() => window.print()}>
              <Icon name="print" small />
              Print
            </button>
            {exported && (
              <button type="button" className="appr-act" onClick={() => downloadJson(exported.filename, exported.json)}>
                <Icon name="download" small />
                Export JSON
              </button>
            )}
          </span>
          <Button onClick={() => navigate('builder')}>Back to the builder</Button>
        </>
      }
      panel={
        <SidePanel title="Sign-off" note={`version ${design.version}`}>
          <div className="appr-panel">
            <div className="appr-counts">
              <Chip dot={failCount > 0 ? 'red' : 'green'}>
                {failCount} failed
              </Chip>
              <Chip dot={warnCount > 0 ? 'amber' : 'green'}>
                {warnCount} {warnCount === 1 ? 'warning' : 'warnings'}
              </Chip>
            </div>
            {signOff}
          </div>
        </SidePanel>
      }
    >
      <div className="appr-scroll">
        <article className="appr-sheet">
          <header className="appr-head">
            <div>
              <h1>{design.brand.name}</h1>
              <div className="appr-meta">
                {TEMPLATE_LABELS[design.template]} Design, version {design.version}. {statusWords(design, reviewerName)}
              </div>
            </div>
            <div className="appr-summary">
              {failCount > 0 ? `${failCount} ${failCount === 1 ? 'Check fails' : 'Checks fail'}` : warnCount > 0 ? 'No Check fails' : 'All Checks pass'}
              {warnCount > 0 && `, ${warnCount} ${warnCount === 1 ? 'warning' : 'warnings'}`}
            </div>
          </header>

          {changedSince && approved && (
            <section className="appr-changed" data-section="changes">
              <h2>
                Changed since {reviewer} approved version {approved.version}
              </h2>
              <ul>
                {diff.length > 0 ? diff.map((line, i) => <li key={i}>{line}</li>) : <li>The Design changed in a way this list cannot name. Read each section again.</li>}
              </ul>
              <p>Version {design.version} needs sign-off again. Each section below shows only what changed. Sections with no change are folded.</p>
            </section>
          )}

          <Section
            id="items"
            title="What this Design uses"
            note="Each item, its AMLOS block and its worst Check"
            show={showOf('items')}
            total={current.items.length + others.length}
            changed={countChanged('items', current.items.map((it) => it.id))}
          >
            <table className="appr-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Block</th>
                  <th>Check</th>
                </tr>
              </thead>
              <tbody>
                {current.items.map((it) => (
                  <tr key={it.id} className={rowClass('items', it.id, it.worst?.status === 'fail')}>
                    <td>
                      <b>{it.label}</b> {it.assumed && <Assumed />} <ChangedTag on={isChanged('items', it.id)} />
                      <span className="appr-sub">
                        {it.kind}. {it.detail}
                      </span>
                    </td>
                    <td>
                      <Chip dot={BLOCK_DOT[it.block]}>{BLOCK_LABEL[it.block]}</Chip>
                    </td>
                    <td>
                      <CheckBadge result={it.worst} />
                      {it.worst && it.worst.status !== 'pass' && <span className="appr-sub">{it.worst.message}</span>}
                    </td>
                  </tr>
                ))}
                {others.map((c) => (
                  <tr key={`${c.checkId}:${c.subjectId}`} className={[c.status === 'fail' ? 'bad' : '', changed ? 'off' : ''].filter(Boolean).join(' ') || undefined}>
                    <td>
                      <b>Whole Design</b>
                      <span className="appr-sub">{c.message}</span>
                    </td>
                    <td />
                    <td>
                      <CheckBadge result={c} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>

          <Section
            id="operations"
            title="What will be set up"
            note="Steps in Canon's words, by block"
            show={showOf('operations')}
            total={current.operations.length}
            changed={countChanged('operations', current.operations.map((op) => op.id))}
          >
            <div className="appr-ops">
              {groups.map((g) => (
                <div
                  key={g.block}
                  className={changed && !g.ops.some((op) => isChanged('operations', op.id)) ? 'appr-op-group off' : 'appr-op-group'}
                  data-block={g.block}
                >
                  <h3>
                    <Chip dot={BLOCK_DOT[g.block]}>{BLOCK_LABEL[g.block]} block</Chip>
                  </h3>
                  <p className="appr-block-role">{BLOCK_ROLE[g.block]}</p>
                  <ol>
                    {g.ops.map((op) => (
                      <li key={op.id} className={rowClass('operations', op.id, false)}>
                        {op.text} {op.assumed && <Assumed />} <ChangedTag on={isChanged('operations', op.id)} />
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          </Section>

          <Section
            id="privacy"
            title="Who sees what"
            show={showOf('privacy')}
            total={current.privacy.length}
            changed={countChanged('privacy', current.privacy.map((r) => r.subjectId))}
          >
            <>
            <p className="appr-network">All video stays on your own network. This Design records nothing.</p>
            <table className="appr-table">
              <thead>
                <tr>
                  <th>Camera or Source</th>
                  <th>What it sees</th>
                  <th>Who can watch</th>
                  <th>Records</th>
                </tr>
              </thead>
              <tbody>
                {current.privacy.map((row) => (
                  <tr key={row.subjectId} className={rowClass('privacy', row.subjectId, false)}>
                    <td>
                      <b>{row.label}</b> <ChangedTag on={isChanged('privacy', row.subjectId)} />
                    </td>
                    <td>{row.sees}</td>
                    <td>{row.watchers}</td>
                    <td>{row.records ? 'Yes' : 'No'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {keepOut && <p className="appr-sub">{keepOut}</p>}
            </>
          </Section>

          <Section
            id="notes"
            title="Notes and assumptions"
            show={showOf('notes')}
            total={design.notes.length + design.assumptions.length}
            changed={design.notes.filter((n) => noteChanged('note', n)).length + design.assumptions.filter((a) => noteChanged('assumption', a)).length}
          >
            <div className="appr-lists">
              <div className={changed && !design.notes.some((n) => noteChanged('note', n)) ? 'off' : undefined}>
                <h3>Notes</h3>
                {design.notes.length > 0 ? (
                  <ul>
                    {design.notes.map((n, i) => (
                      <li key={i} className={noteChanged('note', n) ? 'chg' : changed ? 'off' : undefined}>
                        {n} <ChangedTag on={noteChanged('note', n)} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="appr-sub">None.</p>
                )}
              </div>
              <div className={changed && !design.assumptions.some((a) => noteChanged('assumption', a)) ? 'off' : undefined}>
                <h3>
                  Assumptions <Assumed />
                </h3>
                {design.assumptions.length > 0 ? (
                  <ul>
                    {design.assumptions.map((a, i) => (
                      <li key={i} className={noteChanged('assumption', a) ? 'chg' : changed ? 'off' : undefined}>
                        {a} <ChangedTag on={noteChanged('assumption', a)} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="appr-sub">None.</p>
                )}
              </div>
            </div>
          </Section>

          <footer className="appr-sign">
            {signed ? (
              <p>
                Approved by <b>{reviewer}</b>, version {design.version}
                {when && `. Signed ${when}`}
              </p>
            ) : (
              <p>
                Not yet approved. Signed: <span className="appr-line" /> Version {design.version}
              </p>
            )}
          </footer>
        </article>
      </div>
    </AppWindow>
  );
}
