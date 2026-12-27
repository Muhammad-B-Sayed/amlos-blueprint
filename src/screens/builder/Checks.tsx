// The Checks list (the Checks tab) and the failed-Check card in the conversation. Both use the same meter and fix buttons.
import { useEffect, useMemo, useState } from 'react';
import { checkKey, type CheckResult, type Design } from '../../contract';
import { useStore } from '../../state';
import { Button, Icon } from '../../ui/kit';
import { checkName, isTrimmed, numbersLine, sortChecks, subjectLabel } from './logic';

type Fix = { id: string; label: string; cost: string };

/** Measured against needed, as a bar, so the size of the gap shows before any reading. Null when the result has no pixel numbers. */
function meterFor(result: CheckResult): { percent: number; text: string } | null {
  const { pixels, needed } = result.numbers;
  if (result.status === 'pass' || typeof pixels !== 'number' || typeof needed !== 'number' || needed <= 0) return null;
  return { percent: Math.max(3, Math.min(100, Math.round((pixels / needed) * 100))), text: `${Math.round(pixels)} of ${needed} px` };
}

export function CheckMeter({ result }: { result: CheckResult }) {
  const meter = meterFor(result);
  if (!meter) return null;
  return (
    <span className="bld-meter" aria-hidden="true">
      <span className="bld-meter-bar">
        <i style={{ width: `${meter.percent}%` }} />
      </span>
      {meter.text}
    </span>
  );
}

/** The two fixes for a failed Check, each with what it costs. The first is the suggested one. */
export function FixButtons({ fixes, onFix, disabled }: { fixes: Fix[]; onFix: (id: string) => void; disabled: boolean }) {
  return (
    <>
      {fixes.map((f, i) => (
        <Button key={f.id} primary={i === 0} sub={f.cost} disabled={disabled} onClick={() => onFix(f.id)}>
          {f.label}
        </Button>
      ))}
    </>
  );
}

function useFixesFor() {
  const fixOffers = useStore((s) => s.fixOffers);
  return (r: CheckResult) => fixOffers.find((o) => checkKey(o.check) === checkKey(r))?.fixes ?? [];
}

/** A failed Check inside the assistant's message: name, meter, fixes, and a way to see it on the camera. */
export function FixCard({ result, onFix, onShowCamera, cameraLabel }: { result: CheckResult; onFix: (id: string) => void; onShowCamera?: () => void; cameraLabel?: string }) {
  const design = useStore((s) => s.design);
  const busy = useStore((s) => s.busy);
  const fixesFor = useFixesFor();
  return (
    <div className="bt-fixcard" data-status="fail">
      <div className="bt-fixcard-head">
        <b>
          {subjectLabel(design, result.subjectId)}
          <span className="bld-dim"> {checkName(result.checkId)}</span>
        </b>
        {onShowCamera && cameraLabel && (
          <button type="button" className="bt-link" onClick={onShowCamera}>
            {`Show ${cameraLabel}`}
          </button>
        )}
      </div>
      <CheckMeter result={result} />
      <div className="bt-fixcard-btns">
        <FixButtons fixes={fixesFor(result)} onFix={onFix} disabled={busy} />
      </div>
    </div>
  );
}

/** The full list of Check results: fails, warnings, trimmed Keep-out passes, and the other passes folded into one row. */
export function ChecksList({ onFix }: { onFix: (id: string) => void }) {
  const design = useStore((s) => s.design);
  const checks = useStore((s) => s.checks);
  const busy = useStore((s) => s.busy);
  const fixesFor = useFixesFor();
  const sorted = useMemo(() => sortChecks(checks), [checks]);
  // Fails, warnings and anything trimmed out stay in view. The other passes fold into one row.
  const shown = sorted.filter((r) => r.status !== 'pass' || isTrimmed(r));
  const passed = sorted.filter((r) => r.status === 'pass' && !isTrimmed(r));
  const [open, setOpen] = useState(false);
  const row = (r: CheckResult) => <CheckRow key={checkKey(r)} design={design} result={r} fixes={fixesFor(r)} onFix={onFix} disabled={busy} />;

  return (
    <div className="bld-checks" aria-label="Checks">
      <div className="bld-checks-list">
        {shown.map(row)}
        {passed.length > 0 && (
          <button type="button" className={shown.length > 0 ? 'bld-passed' : 'bld-passed first'} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            <Icon name="check" small />
            {`${passed.length} ${shown.length > 0 ? 'more ' : ''}${passed.length === 1 ? 'Check passes' : 'Checks pass'}`}
            <span>{open ? 'Hide' : 'Show'}</span>
          </button>
        )}
        {open && passed.map(row)}
        {shown.length === 0 && passed.length > 0 && !open && <div className="hint">Nothing needs fixing. This Design can go for approval.</div>}
        {sorted.length === 0 && <div className="hint">No Checks have run.</div>}
      </div>
    </div>
  );
}

function CheckRow({ design, result, fixes, onFix, disabled }: { design: Design; result: CheckResult; fixes: Fix[]; onFix: (id: string) => void; disabled: boolean }) {
  const nums = result.status !== 'pass' ? numbersLine(result.numbers) : '';
  const roomy = useRoomy();
  return (
    <div className={`bld-ck-wrap ${result.status}`}>
      <div className={`bld-ck ${result.status}`} data-status={result.status}>
        <b>
          {subjectLabel(design, result.subjectId)}
          <span className="bld-dim"> {checkName(result.checkId)}</span>
          {isTrimmed(result) && <span className="bld-trim">Trimmed out</span>}
        </b>
        <CheckMeter result={result} />
        {result.message}
        {nums &&
          (roomy ? (
            <small>{nums}</small>
          ) : (
            <details className="bld-how">
              <summary>How it was measured</summary>
              <small>{nums}</small>
            </details>
          ))}
      </div>
      {result.status === 'fail' && fixes.length > 0 && (
        <div className="bld-ck-fixes">
          <FixButtons fixes={fixes} onFix={onFix} disabled={disabled} />
        </div>
      )}
    </div>
  );
}

/** True on a big screen, where the Checks list has room to show how each number was measured. */
function useRoomy(): boolean {
  const query = '(min-width: 1700px)';
  const can = typeof window !== 'undefined' && typeof window.matchMedia === 'function';
  const [roomy, setRoomy] = useState(() => (can ? window.matchMedia(query).matches : true));
  useEffect(() => {
    if (!can) return;
    const mq = window.matchMedia(query);
    const on = () => setRoomy(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [can]);
  return roomy;
}
