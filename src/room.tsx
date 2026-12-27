// room.html: the 3D room on its own, opened straight into an example. Local React state only:
// it never reads or writes the builder's saved state, never binds the assistant and makes no
// network call. The Checks and fixes are the real ones (runChecks, proposeFixes).
import { StrictMode, Suspense, lazy, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './ui/theme.css';
import type { CheckId, CheckResult, Design } from './contract';
import { runChecks } from './checks';
import { proposeFixes } from './fixes';
import { IDS as ULTRASOUND, ultrasoundLab } from './fixtures/ultrasound-lab';
import { SCAN_APARTMENT_CREDIT, SCAN_APARTMENT_IDS, scanApartment, scanApartmentCalibration } from './fixtures/scan-apartment';
import { CONVOCATION_HALL_IDS, convocationHall, hallPanoramas } from './fixtures/convocation-hall';
import { PANO_SAMPLE_IDS, panoSample, panoSampleDesign } from './fixtures/pano-sample';
import { COUNCIL_CHAMBER_IDS, councilChamber, councilChamberPanos } from './fixtures/council-chamber';
import type { ReadyPanos, ReadyScan } from './ui/room3d/RoomScene';
import { VENUES, type Venue } from './ui/room3d/venue';
import { lineUpFromCalibration } from './ui/room3d/capture/lineup';
import { APP_NAME, AppWindow, Button, Chip } from './ui/kit';
import { checkName, subjectLabel } from './screens/builder/logic';

const Room3D = lazy(() => import('./ui/room3d/Room3D'));

/** One example room. To add one, add an entry here. */
export type RoomExample = {
  id: string;
  label: string;
  design: () => Design; // a fresh copy each time it is opened
  modeId?: string; // the Mode it opens in
  note?: string; // a plain line under the picker, such as a scan credit
  scan?: ReadyScan; // a captured room to open in the Scan look
  venue?: Venue; // a real building drawn in place of the plain box (display only)
  panos?: ReadyPanos; // 360 photos of the real room, shown in the Scan look
};

const C = SCAN_APARTMENT_CREDIT;
/** The sample scan, with its hand-checked line-up. One object, so the scan layer loads it once. */
const SAMPLE_SCAN: ReadyScan = {
  id: 'sample:apartment',
  url: C.url,
  fileName: C.url.split('/').pop() ?? 'apartment.sog',
  lineUp: lineUpFromCalibration(scanApartmentCalibration),
  credit: `${C.label}: ${C.title} by ${C.author}, CC BY 4.0`,
};

export const EXAMPLES: RoomExample[] = [
  { id: 'ultrasound-lab', label: 'Ultrasound skills lab', design: () => structuredClone(ultrasoundLab), modeId: ULTRASOUND.modeScanning },
  {
    id: 'scan-apartment',
    label: 'Captured room (sample scan)',
    design: () => structuredClone(scanApartment),
    modeId: SCAN_APARTMENT_IDS.modeWalkthrough,
    scan: SAMPLE_SCAN,
  },
  {
    id: 'convocation-hall',
    label: 'Convocation Hall (model and AI panoramas)',
    design: () => structuredClone(convocationHall),
    modeId: CONVOCATION_HALL_IDS.modeLecture,
    venue: VENUES['convocation-hall'],
    panos: hallPanoramas,
  },
  {
    id: 'pano-studio',
    label: 'Office from a 360 photo (sample)',
    design: () => structuredClone(panoSampleDesign),
    modeId: PANO_SAMPLE_IDS.mode,
    panos: panoSample,
  },
  {
    id: 'council-chamber',
    label: 'Council chamber, Leipzig (drawn, then 360 photos)',
    design: () => structuredClone(councilChamber),
    modeId: COUNCIL_CHAMBER_IDS.modePresentation,
    venue: VENUES['council-chamber'],
    panos: councilChamberPanos,
  },
];

const CHECK_ORDER: CheckId[] = ['reach', 'one-framing', 'crop-sharpness', 'legibility', 'keep-out', 'references'];
const RANK = { pass: 0, warn: 1, fail: 2 } as const;

function ChecksStrip({ design, checks, onFix }: { design: Design; checks: CheckResult[]; onFix: (d: Design, label: string) => void }) {
  const fails = checks.filter((c) => c.status === 'fail').length;
  const warns = checks.filter((c) => c.status === 'warn').length;
  return (
    <section className="r3-checks" aria-label="Checks">
      <h2>
        Checks
        <small>{fails ? `${fails} failed` : warns ? `None failed, ${warns} to look at` : 'All pass'}</small>
      </h2>
      {CHECK_ORDER.map((id) => {
        const mine = checks.filter((c) => c.checkId === id);
        if (mine.length === 0) return null;
        const status = mine.reduce<CheckResult['status']>((a, c) => (RANK[c.status] > RANK[a] ? c.status : a), 'pass');
        const bad = mine.filter((c) => c.status !== 'pass');
        return (
          <div key={id} className="r3-check" data-status={status}>
            <div className="r3-check-head">
              <b>{checkName(id)}</b>
              <span>{bad.length ? `${bad.length} of ${mine.length} ${status === 'fail' ? 'failed' : 'to look at'}` : `${mine.length} pass`}</span>
            </div>
            {bad.map((c) => (
              <div key={c.subjectId} className="r3-check-item">
                <p>
                  <b>{subjectLabel(design, c.subjectId)}.</b> {c.message}
                </p>
                {c.status === 'fail' &&
                  proposeFixes(design, c).map((f, i) => (
                    <Button key={f.id} primary={i === 0} sub={f.cost} onClick={() => onFix(f.apply(design), f.label)}>
                      {f.label}
                    </Button>
                  ))}
              </div>
            ))}
          </div>
        );
      })}
    </section>
  );
}

function RoomPage() {
  const [exampleId, setExampleId] = useState(EXAMPLES[0].id);
  const example = EXAMPLES.find((e) => e.id === exampleId) ?? EXAMPLES[0];
  const [design, setDesign] = useState<Design>(() => example.design());
  const [modeId, setModeId] = useState(() => example.modeId ?? design.modes[design.modes.length - 1]?.id ?? '');
  const [lastFix, setLastFix] = useState<string | null>(null);
  const checks = useMemo(() => runChecks(design), [design]);
  const mode = design.modes.find((m) => m.id === modeId) ?? design.modes[0];

  const change = (next: Design) => setDesign((d) => ({ ...next, version: d.version + 1, status: 'draft' }));
  const open = (id: string) => {
    const ex = EXAMPLES.find((e) => e.id === id);
    if (!ex) return;
    const d = ex.design();
    setExampleId(id);
    setDesign(d);
    setModeId(ex.modeId ?? d.modes[d.modes.length - 1]?.id ?? '');
    setLastFix(null);
  };

  const fails = checks.filter((c) => c.status === 'fail').length;
  const warns = checks.filter((c) => c.status === 'warn').length;
  return (
    <AppWindow
      title={APP_NAME}
      subtitle="3D room, example"
      right={
        <>
          <label className="r3-example">
            <span className="r3-dim">Example</span>
            <select value={exampleId} onChange={(e) => open(e.target.value)}>
              {EXAMPLES.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.label}
                </option>
              ))}
            </select>
          </label>
          {example.note && <span className="r3-dim">{example.note}</span>}
          <Chip dot={fails ? 'red' : warns ? 'amber' : 'green'}>{fails ? `${fails} Check${fails === 1 ? '' : 's'} failed` : warns ? `None failed, ${warns} to look at` : 'All Checks pass'}</Chip>
        </>
      }
    >
      <Suspense fallback={<div className="r3" style={{ alignItems: 'center', justifyContent: 'center', color: 'var(--dim)' }}>Loading 3D</div>}>
        {mode && (
          <Room3D
            key={exampleId}
            scan={example.scan ?? null}
            venue={example.venue ?? null}
            panos={example.panos ?? null}
            design={design}
            checks={checks}
            sceneId={mode.sceneId}
            onChange={change}
            modes={design.modes.map((m) => ({ id: m.id, label: m.label, sceneId: m.sceneId }))}
            modeId={mode.id}
            onModeChange={setModeId}
            side={(live) => (
              <>
                <ChecksStrip
                  design={live.design}
                  checks={live.checks}
                  onFix={(next, label) => {
                    change(next);
                    setLastFix(label);
                  }}
                />
                {lastFix && <p className="r3-dim" style={{ padding: '0 12px' }}>{`Applied: ${lastFix}.`}</p>}
              </>
            )}
          />
        )}
      </Suspense>
    </AppWindow>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RoomPage />
  </StrictMode>,
);
