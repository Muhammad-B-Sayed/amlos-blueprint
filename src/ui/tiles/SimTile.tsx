import { useId } from 'react';
import type { ArtKey, Source } from '../../contract';
import { BlurryOverlay, CameraOverlay, SharedTileDefs } from './shared';
import { BOARD_ART_KEYS, CAMERA_ART_KEYS, type IdFn, type TileArtProps } from './types';
import { BenchHandsArt } from './art/BenchHands';
import { BlackboardArt } from './art/Blackboard';
import { InstrumentArt } from './art/Instrument';
import { LabBenchArt } from './art/LabBench';
import { LecturerArt } from './art/Lecturer';
import { MockupArt } from './art/Mockup';
import { Model3DArt } from './art/Model3D';
import { ProbeHandArt } from './art/ProbeHand';
import { RoomViewArt } from './art/RoomView';
import { ScanImageArt } from './art/ScanImage';
import { SlidesArt } from './art/Slides';
import { TestChartArt } from './art/TestChart';
import { TrainerArt } from './art/Trainer';
import { WhiteboardArt } from './art/Whiteboard';
import { useStore } from '../../state';
import { artFor, boardNotesFromDesign, deckFromDesign, subjectOf } from './variants';
import './tiles.css';

export type SimTileProps = {
  source: Source;
  blurry?: boolean; // a crop with too few pixels
  animated?: boolean; // default true; false gives a still picture, for strips and thumbnails
};

function renderArt(picked: ArtKey, props: TileArtProps) {
  const art = artFor(picked, props.subject);
  switch (art) {
    case 'probe-hand':
      return <ProbeHandArt {...props} />;
    case 'scan':
      return <ScanImageArt {...props} />;
    case 'room':
      return <RoomViewArt {...props} />;
    case 'whiteboard':
      return <WhiteboardArt {...props} />;
    case 'slides':
      return <SlidesArt {...props} />;
    case 'trainer':
      return <TrainerArt {...props} />;
    case 'lecturer':
      return <LecturerArt {...props} />;
    case 'blackboard':
      return <BlackboardArt {...props} />;
    case 'bench':
      return <LabBenchArt {...props} />;
    case 'bench-hands':
      return <BenchHandsArt {...props} />;
    case 'instrument':
      return <InstrumentArt {...props} />;
    case 'mockup':
      return <MockupArt {...props} />;
    case 'model-3d':
      return <Model3DArt {...props} />;
    case 'chart':
      return <TestChartArt {...props} />;
    default: {
      const exhaustive: never = art;
      return exhaustive;
    }
  }
}

/**
 * Draws a simulated camera or media picture for a Source.
 * Returns one SVG (320x180, slice-to-fill) with instance-unique internal IDs,
 * cheap CSS-only animation that respects prefers-reduced-motion, and a blocky
 * low-resolution filter when `blurry` is set.
 */
export function SimTile({ source, blurry = false, animated = true }: SimTileProps) {
  const rawId = useId();
  const prefix = `st_${rawId.replace(/[^a-zA-Z0-9_-]/g, (ch) => `x${ch.charCodeAt(0).toString(36)}`)}`;
  const id: IdFn = (name) => `${prefix}-${name}`;

  // Slides with a generic label borrow their deck from the Design on screen. Returns a string, so it is stable.
  // The whiteboard does the same for its notes.
  const deckHint = useStore((s) =>
    source.art === 'slides' ? deckFromDesign(s.design) : source.art === 'whiteboard' ? boardNotesFromDesign(s.design) : undefined,
  );
  const subject = useStore((s) => subjectOf(s.design));

  // Anything a room camera captures gets sensor grain and lens falloff.
  const isCamera = CAMERA_ART_KEYS.has(source.art) || source.block === 'camera';
  const isBoard = BOARD_ART_KEYS.has(source.art);
  // sim-tile--blurry switches off the frame's CSS blur (theme.css), so a blurry crop is filtered once.
  const cls = ['sim-tile', animated ? 'sim-tile--animated' : '', blurry ? 'sim-tile--blurry' : ''].filter(Boolean).join(' ');

  return (
    <svg
      className={cls}
      viewBox="0 0 320 180"
      preserveAspectRatio="xMidYMid slice"
      role="img"
      aria-label={source.label}
    >
      <SharedTileDefs id={id} isCamera={isCamera} isBoard={isBoard} blurry={blurry} />
      <g
        filter={blurry ? `url(#${id('lowres')})` : undefined}
        transform={blurry ? 'translate(160 90) scale(1.04) translate(-160 -90)' : undefined}
      >
        {renderArt(source.art, { id, animated, source, deckHint, subject })}
        {isCamera && <CameraOverlay id={id} />}
      </g>
      {blurry && <BlurryOverlay id={id} />}
    </svg>
  );
}
