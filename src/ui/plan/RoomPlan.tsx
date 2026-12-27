// Top-down room plan drawn from a Design: walls, targets, Keep-out areas, cameras and view cones.
// Layout and label placement live in layout.ts; this file only draws and animates.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CheckResult, Design } from '../../contract';
import { conePoints, nearestOnBox, planModel, type Box, type ConeGeom, type PlanLabel, type Pt, type Status } from './layout';

export type RoomPlanProps = {
  design: Design;
  sceneId: string; // which Scene's framings to draw as view cones
  checks: CheckResult[];
};

const INK = '#1f2937';
const COLOURS: Record<Status | 'idle', { stroke: string; fill: string; fillOpacity: number; text: string }> = {
  pass: { stroke: '#2d6bff', fill: '#2d6bff', fillOpacity: 0.08, text: '#1d4ed8' },
  warn: { stroke: '#e09b00', fill: '#f2b01e', fillOpacity: 0.16, text: '#6f4700' },
  fail: { stroke: '#e5383b', fill: '#e5383b', fillOpacity: 0.13, text: '#c62828' },
  idle: { stroke: '#9aa3ad', fill: '#9aa3ad', fillOpacity: 0, text: INK },
};
const KO_RED = '#e5383b';
const ANIM_MS = 600;

const STYLE = `
.rp-t { font-family: 'Lato', system-ui, sans-serif; fill: ${INK}; stroke: #ffffff; stroke-linejoin: round; paint-order: stroke; }
.rp-cone { transition: fill .6s ease, stroke .6s ease; }
@media (prefers-reduced-motion: reduce) { .rp-cone { transition: none; } }
`;

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const lerpAngle = (a: number, b: number, k: number) => a + ((((b - a + 540) % 360) - 180) * k);
const ease = (k: number) => 1 - Math.pow(1 - k, 3);
const same = (a: ConeGeom | null, b: ConeGeom | null) =>
  a === b || (!!a && !!b && a.bearingDeg === b.bearingDeg && a.halfAngleDeg === b.halfAngleDeg && a.lengthFt === b.lengthFt);

/** One camera's view cone. When its framing changes in the same Scene, it eases to the new shape once. */
function Cone({ apex, geom, signature, sceneId, status, clipId }: { apex: Pt; geom: ConeGeom | null; signature: string; sceneId: string; status: Status | 'idle'; clipId: string }) {
  const [shown, setShown] = useState<ConeGeom | null>(geom);
  const live = useRef<ConeGeom | null>(geom);
  const last = useRef({ signature, sceneId });

  useEffect(() => {
    const prev = last.current;
    last.current = { signature, sceneId };
    const framingChanged = prev.signature !== signature && prev.sceneId === sceneId;
    if (!framingChanged || !geom || reducedMotion()) {
      if (!same(live.current, geom)) {
        live.current = geom;
        setShown(geom);
      }
      return;
    }
    const from = live.current ?? { ...geom, halfAngleDeg: geom.halfAngleDeg, lengthFt: 0 };
    const start = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / ANIM_MS);
      const e = ease(k);
      const g = {
        bearingDeg: lerpAngle(from.bearingDeg, geom.bearingDeg, e),
        halfAngleDeg: lerp(from.halfAngleDeg, geom.halfAngleDeg, e),
        lengthFt: lerp(from.lengthFt, geom.lengthFt, e),
      };
      live.current = k === 1 ? geom : g;
      setShown(live.current);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // geom is keyed by its numbers so a fresh object with the same shape does not restart anything.
  }, [signature, sceneId, geom?.bearingDeg, geom?.halfAngleDeg, geom?.lengthFt]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!shown) return null;
  const c = COLOURS[status];
  const pts = conePoints(apex, shown).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  return (
    <polygon
      className="rp-cone"
      data-camera={status}
      points={pts}
      fill={c.fill}
      fillOpacity={c.fillOpacity || 0.08}
      stroke={c.stroke}
      strokeWidth={1.4}
      strokeDasharray="5 3"
      strokeLinejoin="round"
      clipPath={`url(#${clipId})`}
    />
  );
}

/** The size the plan is drawn at, so labels can be sized in screen pixels. Also notes when the web fonts have loaded, so text is measured again. */
function useDrawnSize() {
  const ref = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [fontsReady, setFontsReady] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const r = el.getBoundingClientRect();
      const w = Math.round(r.width / 8) * 8; // ignore tiny changes, so labels do not jump
      const h = Math.round(r.height / 8) * 8;
      setSize((s) => (s && s.width === w && s.height === h ? s : { width: w, height: h }));
    };
    read();
    let alive = true;
    void document.fonts?.ready.then(() => alive && setFontsReady(true));
    if (typeof ResizeObserver === 'undefined') return () => void (alive = false);
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => {
      alive = false;
      ro.disconnect();
    };
  }, []);
  return { ref, size, fontsReady };
}

const rectOf = (b: Box) => ({ x: b.x, y: b.y, width: b.w, height: b.h });

function Label({ l, halo }: { l: PlanLabel; halo: number }) {
  const colour = l.kind === 'keepout' ? '#c62828' : l.status && l.status !== 'pass' ? COLOURS[l.status].text : INK;
  if (l.rotate) {
    const cx = l.box.x + l.box.w / 2;
    const cy = l.box.y + l.box.h / 2;
    return (
      <text className="rp-t" strokeWidth={halo} x={cx} y={cy} fontSize={l.fontSize} textAnchor="middle" dominantBaseline="central" transform={`rotate(90 ${cx} ${cy})`} style={{ fill: '#4b5563' }}>
        {l.lines[0]}
      </text>
    );
  }
  const centred = l.kind === 'dim';
  const x = centred ? l.box.x + l.box.w / 2 : l.box.x + 1;
  let y = l.box.y;
  return (
    <text className="rp-t" strokeWidth={halo} x={x} textAnchor={centred ? 'middle' : 'start'} style={{ fill: l.kind === 'dim' || l.kind === 'legend' ? '#4b5563' : colour }}>
      {l.lines.map((line, i) => {
        const fs = l.lineSizes?.[i] ?? l.fontSize;
        y += fs * 1.15;
        return (
          <tspan key={i} x={x} y={y - fs * 0.28} fontSize={fs} fontWeight={l.bold && i === 0 ? 700 : 400}>
            {line}
          </tspan>
        );
      })}
    </text>
  );
}

/** Top-down room plan: walls, targets, Keep-out areas, cameras and view cones. */
export function RoomPlan({ design, sceneId, checks }: RoomPlanProps) {
  const fit = useDrawnSize();
  const m = useMemo(() => planModel(design, sceneId, checks, { fit: fit.size ?? undefined }), [design, sceneId, checks, fit.size, fit.fontsReady]);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const clipId = `rp-clip-${uid}`;
  const hatchId = `rp-hatch-${uid}`;
  const { w: W, h: H } = m.room;
  const vb = m.viewBox;

  return (
    <svg
      ref={fit.ref}
      viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
      role="img"
      aria-label={`Room plan, ${m.room.widthFt} by ${m.room.depthFt} ft, with ${m.cameras.length} camera${m.cameras.length === 1 ? '' : 's'}`}
      preserveAspectRatio="xMidYMid meet"
      style={{ display: 'block', width: '100%', height: '100%', background: 'transparent', borderRadius: 8 }}
    >
      <style>{STYLE}</style>
      <defs>
        <clipPath id={clipId}>
          <rect width={W} height={H} />
        </clipPath>
        <pattern id={hatchId} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="6" stroke={KO_RED} strokeWidth="1.6" />
        </pattern>
      </defs>

      {/* floor */}
      <rect width={W} height={H} fill="#ffffff" />

      {/* view cones under everything else */}
      {m.cameras.map((c) => (
        <Cone key={c.id} apex={c.at} geom={c.cone} signature={c.signature} sceneId={sceneId} status={c.status} clipId={clipId} />
      ))}

      {/* what each overhead camera frames: it looks straight down, so a footprint, not a cone */}
      {m.cameras
        .filter((c) => c.footprint)
        .map((c) => (
          <rect
            key={`fp-${c.id}`}
            data-footprint={c.id}
            {...rectOf(c.footprint!)}
            rx="1.5"
            fill={COLOURS[c.status].fill}
            fillOpacity={COLOURS[c.status].fillOpacity || 0.08}
            stroke={COLOURS[c.status].stroke}
            strokeWidth={1.4}
            strokeDasharray="5 3"
            clipPath={`url(#${clipId})`}
          />
        ))}

      {/* Keep-out areas */}
      {m.keepOut.map((k) => (
        <g key={k.id} data-keepout={k.id}>
          <rect {...rectOf(k.box)} fill="#fdecec" />
          <rect {...rectOf(k.box)} fill={`url(#${hatchId})`} stroke={KO_RED} strokeWidth="1.5" />
        </g>
      ))}

      {/* targets */}
      {m.targets.map((t) => {
        const s = t.shape;
        if (s.type === 'bar') return <rect key={t.id} {...rectOf(s.box)} fill={INK} rx="1" />;
        if (s.type === 'rect') return <rect key={t.id} {...rectOf(s.box)} rx="3" fill="#fff" fillOpacity="0.85" stroke={INK} strokeWidth="1.2" />;
        if (s.type === 'hand')
          return (
            <g key={t.id}>
              <circle cx={s.at.x} cy={s.at.y} r="3.6" fill="#fff" stroke={INK} strokeWidth="1.2" />
              <circle cx={s.at.x} cy={s.at.y} r="1.3" fill={INK} />
            </g>
          );
        return <circle key={t.id} cx={s.at.x} cy={s.at.y} r="6" fill="#fff" stroke={INK} strokeWidth="1.2" />;
      })}

      {/* walls and the width dimension line */}
      <rect width={W} height={H} fill="none" stroke={INK} strokeWidth="2" />
      <g stroke="#9aa3ad" strokeWidth="0.8">
        <line x1="0" y1="-10" x2={W} y2="-10" />
        <line x1="0" y1="-14" x2="0" y2="-6" />
        <line x1={W} y1="-14" x2={W} y2="-6" />
        <line x1={W + 8} y1="0" x2={W + 8} y2={H} />
        <line x1={W + 4} y1="0" x2={W + 12} y2="0" />
        <line x1={W + 4} y1={H} x2={W + 12} y2={H} />
      </g>

      {/* cameras */}
      {m.cameras.map((c) =>
        c.overhead ? (
          // A ceiling camera: an open ring around what hangs below it, so the target under it still shows.
          <g key={c.id} data-camera-id={c.id} data-overhead="true">
            <circle cx={c.at.x} cy={c.at.y} r="6" fill="none" stroke="#fff" strokeWidth="3.6" />
            <circle cx={c.at.x} cy={c.at.y} r="6" fill="none" stroke={COLOURS[c.status].stroke} strokeWidth="1.8" />
          </g>
        ) : (
          <circle key={c.id} data-camera-id={c.id} cx={c.at.x} cy={c.at.y} r="5.5" fill={COLOURS[c.status].stroke} stroke="#fff" strokeWidth="1.5" />
        ),
      )}

      {/* callout leaders */}
      {m.labels
        .filter((l) => l.kind === 'callout' && l.leaderFrom)
        .map((l) => {
          const a = l.leaderFrom!;
          const b = l.leaderTo ?? nearestOnBox(a, l.box);
          return <line key={`ld-${l.id}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={COLOURS[l.status ?? 'fail'].text} strokeWidth="1" />;
        })}

      {/* legend swatches */}
      {m.legend.map((g) =>
        g.swatch === 'keepout' ? (
          <rect key={g.id} {...rectOf(g.swatchBox)} fill={`url(#${hatchId})`} stroke={KO_RED} strokeWidth="1" />
        ) : (
          <rect key={g.id} {...rectOf(g.swatchBox)} fill={COLOURS[g.swatch].fill} fillOpacity={COLOURS[g.swatch].fillOpacity * 2} stroke={COLOURS[g.swatch].stroke} strokeDasharray="3 2" />
        ),
      )}

      {/* every label last, so nothing covers the writing */}
      {m.labels.map((l) => (
        <Label key={l.id} l={l} halo={m.halo} />
      ))}
    </svg>
  );
}
