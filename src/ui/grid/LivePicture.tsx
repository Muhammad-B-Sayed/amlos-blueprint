// A Source's picture as the room has it right now: zoomed by any live zoom nudge, softened while
// its camera refocuses, and optionally fitted whole inside a tile of an odd shape. Wraps SimTile
// without changing it.
import { useEffect, useMemo, useRef } from 'react';
import type { Source } from '../../contract';
import { currentMode, designedZoom, draftModeIdOf, liveZoom, roomZoom, useStore } from '../../state';
import { SimTile } from '../tiles';

/** How long a camera's pictures show "Refocusing" after the room control app asks it to refocus. */
export const REFOCUS_MS = 2000;

/** The picture scales by live zoom over designed zoom, kept within this range so it never looks broken. */
export const ZOOM_SCALE_MIN = 0.7;
export const ZOOM_SCALE_MAX = 2;

/** How much bigger the picture is drawn than the framing the Design set, from the live zoom. 1 means as designed. */
export function zoomScale(live: number | null, designed: number | null): number {
  if (live === null || designed === null || designed <= 0) return 1;
  return Math.min(ZOOM_SCALE_MAX, Math.max(ZOOM_SCALE_MIN, live / designed));
}

export type LivePictureProps = {
  source: Source;
  blurry?: boolean;
  animated?: boolean;
  /** Show the whole picture, letterboxed, instead of filling the tile and cropping it. */
  fit?: boolean;
  live?: boolean; // true on the live screens: follow the approved copy once there is one, not the draft
};

export function LivePicture({ source, blurry = false, animated = true, fit = false, live: liveScreen = false }: LivePictureProps) {
  const cameraId = source.cameraId;
  const live = useStore((s) => (cameraId ? (liveScreen ? roomZoom(s, cameraId) : liveZoom(s, cameraId)) : null));
  const design = useStore((s) => (liveScreen ? s.liveDesign : s.design));
  const liveMode = useStore((s) => s.liveMode);
  const modeId = useStore(draftModeIdOf);
  const refocusedAt = useStore((s) => (cameraId ? s.cameraLive[cameraId]?.refocusedAt ?? null : null));

  const designed = useMemo(() => {
    if (!cameraId) return null;
    return designedZoom(design, liveScreen ? liveMode : currentMode({ design, modeId }), cameraId);
  }, [cameraId, design, modeId, liveMode, liveScreen]);
  const scale = zoomScale(live, designed);

  // Refocus: the picture goes soft, hunts once, then sharpens. Runs again on every new refocus.
  const lens = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = lens.current;
    if (!el || refocusedAt === null || typeof el.animate !== 'function') return;
    if (Date.now() - refocusedAt > REFOCUS_MS) return;
    // People who ask for less motion get the "Refocusing" words without the picture going soft.
    if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const anim = el.animate(
      [
        { filter: 'blur(0px) brightness(1)' },
        { filter: 'blur(7px) brightness(.94)', offset: 0.18 },
        { filter: 'blur(2px) brightness(1)', offset: 0.5 },
        { filter: 'blur(3.5px) brightness(1)', offset: 0.64 },
        { filter: 'blur(0px) brightness(1)' },
      ],
      { duration: REFOCUS_MS - 200, easing: 'ease-in-out' },
    );
    return () => anim.cancel();
  }, [refocusedAt]);

  const picture = <SimTile source={source} blurry={blurry} animated={animated} />;
  return (
    <div className={fit ? 'vg-pic fit' : 'vg-pic'}>
      {/* Shown whole in a tile of another shape: a soft, dark copy fills the bands, like a video call does. */}
      {fit && (
        <div className="vg-pic-back" aria-hidden>
          <SimTile source={source} animated={false} />
        </div>
      )}
      <div className="vg-pic-box">
        {/* Zoomed out past the frame: a still, blurred copy fills the edges, like a video call does. */}
        {scale < 1 && (
          <div className="vg-pic-fill" aria-hidden>
            <SimTile source={source} animated={false} />
          </div>
        )}
        <div ref={lens} className="vg-pic-lens" style={{ transform: scale === 1 ? undefined : `scale(${scale})` }}>
          {picture}
        </div>
      </div>
    </div>
  );
}
