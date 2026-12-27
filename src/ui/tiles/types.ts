import type { ArtKey, Source } from '../../contract';
import type { Subject } from './variants';

export type IdFn = (name: string) => string;

export type TileArtProps = {
  id: IdFn;
  animated: boolean;
  /** The Source being drawn. `art` picks the drawing; label, targetId and assetId pick its variant. */
  source: Source;
  /** Which slide deck to show when the Source itself does not say. Read from the current Design. */
  deckHint?: string;
  /**
   * What the room on screen is about. `neutral` means a room that is not one of the three ready
   * ones: draw the plain stock picture. Anything else, or nothing, keeps the ready room's picture.
   */
  subject?: Subject;
};

/** Camera-captured Sources receive subtle sensor grain and lens vignette overlays. */
export const CAMERA_ART_KEYS: ReadonlySet<ArtKey> = new Set<ArtKey>([
  'probe-hand',
  'room',
  'whiteboard',
  'trainer',
  'lecturer',
  'blackboard',
  'bench',
  'bench-hands',
  'mockup',
  'chart',
]);

/** Perspective-corrected board Sources get lighter lens falloff than raw room cameras. */
export const BOARD_ART_KEYS: ReadonlySet<ArtKey> = new Set<ArtKey>(['whiteboard', 'blackboard', 'chart']);
