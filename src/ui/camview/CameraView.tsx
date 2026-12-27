// Project measurements onto the 3D lens view. Keep a diagram for devices without WebGL.
// All projection and label placement lives in layout.ts.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CheckResult, Design } from '../../contract';
import type { PixelPoint } from '../../optics';
import { cameraViewModel, type FrameLabel, type ProjectedCrop, type Rect, type Status } from './layout';
import './camview.css';

export type CameraViewProps = {
  design: Design;
  sceneId: string;
  cameraId: string;
  checks: CheckResult[];
};

const STATUS_STYLE: Record<Status, { stroke: string; fill: string; pillBorder: string; text: string }> = {
  pass: { stroke: '#27c468', fill: 'rgba(39, 196, 104, 0.08)', pillBorder: 'rgba(39, 196, 104, 0.72)', text: '#8ff0b7' },
  warn: { stroke: '#f2b01e', fill: 'rgba(242, 176, 30, 0.11)', pillBorder: 'rgba(242, 176, 30, 0.78)', text: '#fbd685' },
  fail: { stroke: '#e5383b', fill: 'rgba(229, 56, 59, 0.16)', pillBorder: 'rgba(229, 56, 59, 0.85)', text: '#ff9b9d' },
};

const KO_RED = '#e5383b';

function ptsAttr(pts: PixelPoint[]): string {
  return pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

function useFrameSize(active: boolean) {
  const ref = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !active) return;
    const read = () => {
      const r = el.getBoundingClientRect();
      const w = Math.round(r.width / 16) * 16;
      const h = Math.round(r.height / 16) * 16;
      if (w > 50 && h > 50) setSize((s) => (s && s.width === w && s.height === h ? s : { width: w, height: h }));
    };
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [active]);
  return { ref, size };
}

function CropRect({ crop }: { crop: ProjectedCrop }) {
  const { rect, status, sourceId } = crop;
  const st = STATUS_STYLE[status];
  const corner = Math.min(48, rect.w * 0.28, rect.h * 0.28);
  const sw = status === 'fail' ? 9 : 7;
  const x2 = rect.x + rect.w;
  const y2 = rect.y + rect.h;
  return (
    <g data-crop={sourceId} data-status={status}>
      <rect x={rect.x} y={rect.y} width={rect.w} height={rect.h} fill={st.fill} stroke={st.stroke} strokeWidth={sw} />
      {corner >= 12 && (
        <path
          d={[
            `M ${rect.x} ${rect.y + corner} V ${rect.y} H ${rect.x + corner}`,
            `M ${x2 - corner} ${rect.y} H ${x2} V ${rect.y + corner}`,
            `M ${rect.x} ${y2 - corner} V ${y2} H ${rect.x + corner}`,
            `M ${x2 - corner} ${y2} H ${x2} V ${y2 - corner}`,
          ].join(' ')}
          fill="none"
          stroke={st.stroke}
          strokeWidth={sw + 4}
          strokeLinecap="square"
        />
      )}
    </g>
  );
}

function nearestBoxPoint(p: PixelPoint, b: Rect): PixelPoint {
  return { x: Math.min(Math.max(p.x, b.x), b.x + b.w), y: Math.min(Math.max(p.y, b.y), b.y + b.h) };
}

function LabelPill({ l }: { l: FrameLabel }) {
  const isKeepOut = l.kind === 'keepout';
  const st = l.status ? STATUS_STYLE[l.status] : null;
  const stroke = isKeepOut ? KO_RED : st ? st.pillBorder : 'rgba(148, 163, 184, 0.42)';
  const textFill = isKeepOut ? '#ff9b9d' : st ? st.text : '#d4d8e0';
  const fill = isKeepOut ? 'rgba(54, 16, 18, 0.9)' : 'rgba(18, 20, 24, 0.88)';
  const r = Math.max(12, l.fontSize * 0.22);
  return (
    <g data-label={l.id}>
      {l.leaderTo && (
        <line
          x1={nearestBoxPoint(l.leaderTo, l.box).x}
          y1={nearestBoxPoint(l.leaderTo, l.box).y}
          x2={l.leaderTo.x}
          y2={l.leaderTo.y}
          stroke={st?.stroke ?? '#9aa3ad'}
          strokeWidth={4}
          strokeDasharray="12 8"
        />
      )}
      <rect x={l.box.x} y={l.box.y} width={l.box.w} height={l.box.h} rx={r} fill={fill} stroke={stroke} strokeWidth={4} />
      <text
        x={l.box.x + l.box.w / 2}
        y={l.box.y + l.box.h / 2}
        fill={textFill}
        fontSize={l.fontSize}
        fontWeight={l.bold ? 700 : 400}
        fontFamily="Lato, system-ui, sans-serif"
        textAnchor="middle"
        dominantBaseline="central"
      >
        {l.text}
      </text>
    </g>
  );
}

function useLens(props: CameraViewProps, enabled: boolean) {
  const host = useRef<HTMLDivElement>(null);
  type Lens = ReturnType<typeof import('../room3d/lensPreview').lensPreview>;
  const [lens, setLens] = useState<Lens | null>(null);
  const [mode, setMode] = useState<'loading' | 'model' | 'diagram'>('loading');
  useEffect(() => {
    const el = host.current;
    if (!el || !enabled) return;
    let closed = false;
    let preview: Lens | undefined;
    const fallback = () => {
      if (!closed) {
        setLens(null);
        setMode('diagram');
      }
    };
    el.addEventListener('webglcontextlost', fallback, true);
    import('../room3d/lensPreview').then(({ lensPreview }) => {
      if (closed) return;
      preview = lensPreview(el);
      setLens(preview);
    }).catch(fallback);
    return () => {
      closed = true;
      el.removeEventListener('webglcontextlost', fallback, true);
      preview?.dispose();
      setLens(null);
      setMode('loading');
    };
  }, [enabled]);
  const { design, sceneId, cameraId, checks } = props;
  useEffect(() => {
    if (lens && enabled) setMode(lens.update({ design, sceneId, cameraId, checks }) ? 'model' : 'diagram');
  }, [lens, enabled, design, sceneId, cameraId, checks]);
  return { host, mode };
}

/** Computed camera frame preview for one camera in the current Mode's Scene. */
export function CameraView({ design, sceneId, cameraId, checks }: CameraViewProps) {
  const active = design.cameras.find(c => c.id === cameraId)?.framings.some(f => f.sceneId === sceneId) ?? false;
  const fit = useFrameSize(active);
  const m = useMemo(() => cameraViewModel(design, sceneId, cameraId, checks, { fit: fit.size ?? undefined }), [design, sceneId, cameraId, checks, fit.size]);
  const { host, mode } = useLens({ design, sceneId, cameraId, checks }, m.hasFraming);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const clipId = `cv-clip-${uid}`;
  const hatchId = `cv-hatch-${uid}`;

  return (
    <div className="cv-root" data-testid="camera-view">
      <div className="cv-meta">
        {m.hasFraming && m.header ? (
          <>
            <span className="cv-header-line">{m.header.text}</span>
            {!m.header.reachOk && <span className="cv-warn-tag">Out of reach</span>}
          </>
        ) : (
          <span className="cv-header-line">
            {m.cameraLabel} · No framing in {m.modeLabel}
          </span>
        )}
      </div>

      <div className="cv-frame-wrap" data-preview={mode}>
        {m.hasFraming && <div ref={host} className="cv-model" aria-hidden="true" />}
        {!m.hasFraming ? (
          <div className="cv-empty" role="status">
            <svg viewBox="0 0 64 40" className="cv-empty-ic" aria-hidden="true">
              <rect x="3" y="3" width="58" height="34" rx="4" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="5 4" />
              <line x1="16" y1="20" x2="48" y2="20" stroke="currentColor" strokeWidth="1.8" opacity="0.55" />
            </svg>
            <b>
              {m.cameraLabel} has no framing in {m.modeLabel}.
            </b>
            <span>It is not aimed at any target in this Mode, so it feeds no Views here.</span>
            {m.idleHint && <span className="cv-empty-hint">{m.idleHint}</span>}
          </div>
        ) : (
          <svg
            ref={fit.ref}
            className="cv-svg"
            viewBox={`0 0 ${m.width} ${m.height}`}
            role="img"
            aria-label={m.header?.text ?? `${m.cameraLabel} frame`}
            preserveAspectRatio="xMidYMid meet"
          >
            <defs>
              <clipPath id={clipId}>
                <rect x={0} y={0} width={m.width} height={m.height} />
              </clipPath>
              <pattern id={hatchId} width={38} height={38} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line x1={0} y1={0} x2={0} y2={38} stroke={KO_RED} strokeWidth={8} strokeOpacity={0.78} />
              </pattern>
            </defs>

            <g clipPath={`url(#${clipId})`}>
              {mode === 'diagram' && (
                <g>
                  <rect x={0} y={0} width={m.width} height={m.height} fill="#121418" />

                  {/* Projected floor plane */}
                  {m.floorPolygon.length >= 3 && <polygon points={ptsAttr(m.floorPolygon)} fill="rgba(255, 255, 255, 0.038)" />}

                  {/* Room wireframe: floor grid, ceiling, wall corners, floor edges */}
                  {m.wireframe.map((s, i) => {
                    const stroke =
                      s.kind === 'grid'
                        ? 'rgba(200, 212, 230, 0.11)'
                        : s.kind === 'ceiling'
                          ? 'rgba(210, 220, 235, 0.28)'
                          : s.kind === 'wall'
                            ? 'rgba(210, 220, 235, 0.4)'
                            : 'rgba(210, 220, 235, 0.52)';
                    const sw = s.kind === 'grid' ? 3.5 : s.kind === 'floor' ? 6 : s.kind === 'wall' ? 5 : 4.5;
                    return <line key={i} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={stroke} strokeWidth={sw} />;
                  })}

                  {/* Projected room targets and furniture (flat boxes and wall outlines) */}
                  {m.targets.map((t) => (
                    <g key={t.id} data-target={t.id}>
                      {t.dropLine && (
                        <line
                          x1={t.dropLine[0].x}
                          y1={t.dropLine[0].y}
                          x2={t.dropLine[1].x}
                          y2={t.dropLine[1].y}
                          stroke="rgba(148, 163, 184, 0.28)"
                          strokeWidth={3.5}
                          strokeDasharray="16 12"
                        />
                      )}
                      {t.polygon && !t.topPolygon && (
                        <polygon
                          points={ptsAttr(t.polygon)}
                          fill={t.kind === 'board' ? 'rgba(226, 232, 240, 0.09)' : 'rgba(148, 163, 184, 0.11)'}
                          stroke="rgba(203, 213, 225, 0.52)"
                          strokeWidth={4.5}
                        />
                      )}
                      {/* Floor furniture: a faint silhouette, its edges, and its top surface. No stroke on the
                          silhouette, which in a close-up would run along the frame border. */}
                      {t.polygon && t.topPolygon && <polygon points={ptsAttr(t.polygon)} fill="rgba(148, 163, 184, 0.05)" />}
                      {t.topPolygon && t.topPolygon.length >= 3 && (
                        <polygon points={ptsAttr(t.topPolygon)} fill="rgba(148, 163, 184, 0.09)" stroke="rgba(203, 213, 225, 0.55)" strokeWidth={5} />
                      )}
                      {t.edges?.map((e, i) => (
                        <line key={i} x1={e[0].x} y1={e[0].y} x2={e[1].x} y2={e[1].y} stroke="rgba(203, 213, 225, 0.4)" strokeWidth={3.5} />
                      ))}
                      {t.rect && (
                        <rect
                          x={t.rect.x}
                          y={t.rect.y}
                          width={t.rect.w}
                          height={t.rect.h}
                          fill="rgba(148, 163, 184, 0.13)"
                          stroke="rgba(203, 213, 225, 0.58)"
                          strokeWidth={4.5}
                        />
                      )}
                    </g>
                  ))}
                </g>
              )}

              {/* Keep-out areas hatched in red */}
              {m.keepOut.map((k) => (
                <g key={k.id} data-keepout={k.id}>
                  <polygon points={ptsAttr(k.polygon)} fill="rgba(229, 56, 59, 0.16)" />
                  <polygon points={ptsAttr(k.polygon)} fill={`url(#${hatchId})`} stroke={KO_RED} strokeWidth={6} />
                  {k.edges.map((e, i) => (
                    <line key={i} x1={e[0].x} y1={e[0].y} x2={e[1].x} y2={e[1].y} stroke="rgba(229, 56, 59, 0.35)" strokeWidth={3} />
                  ))}
                </g>
              ))}

              {/* Source crop and board rectangles coloured by Check status */}
              {m.crops.map((c) => (
                <CropRect key={c.sourceId} crop={c} />
              ))}

              {/* Subtle lens-aim crosshair and frame corner guides */}
              {m.aimPointPx && (
                <g stroke="rgba(255, 255, 255, 0.18)" strokeWidth={3.5} pointerEvents="none">
                  <line x1={m.aimPointPx.x - 36} y1={m.aimPointPx.y} x2={m.aimPointPx.x + 36} y2={m.aimPointPx.y} />
                  <line x1={m.aimPointPx.x} y1={m.aimPointPx.y - 36} x2={m.aimPointPx.x} y2={m.aimPointPx.y + 36} />
                </g>
              )}

              {/* Labels on top so nothing obscures text */}
              {m.labels.filter(l => mode === 'diagram' || l.kind !== 'target').map((l) => (
                <LabelPill key={l.id} l={l} />
              ))}
            </g>

            {/* Outer 3840 × 2160 frame border */}
            <rect x={2} y={2} width={m.width - 4} height={m.height - 4} fill="none" stroke="rgba(255, 255, 255, 0.16)" strokeWidth={4} />
          </svg>
        )}
      </div>

      <div className="cv-foot">
        <div className="cv-legend" aria-hidden="true">
          <span>
            <i className="cv-sw pass" />
            Sharp
          </span>
          <span>
            <i className="cv-sw warn" />
            Warning
          </span>
          <span>
            <i className="cv-sw fail" />
            Fails Check
          </span>
          <span>
            <i className="cv-sw ko" />
            Keep-out
          </span>
        </div>
        <span className="cv-honesty">{mode === 'diagram' ? 'Framing diagram · 3D unavailable' : 'Simulated camera · Estimated framing'}</span>
      </div>
    </div>
  );
}
