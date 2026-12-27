import type { CSSProperties, ReactNode } from 'react';
import type { Corner } from '../../contract';
import { Badge, type Tone } from './bits';
import { Icon, type IconName } from './Icon';

export type TileTag = { icon: IconName; label: string };

export type TileFrameProps = {
  name: string; // the label bottom left
  tags?: TileTag[]; // top left, such as Pinned or Locked
  badge?: { tone: Tone; text: string }; // top right
  outline?: 'speak' | 'bad'; // green or red inner ring
  blurry?: boolean; // blurs the picture inside, for a crop with too few pixels
  onSwap?: () => void; // shows a Swap button top right
  swapLabel?: string;
  logo?: { src: string; corner: Corner };
  className?: string;
  style?: CSSProperties;
  onClick?: () => void;
  children?: ReactNode; // the picture, usually a <SimTile>
};

/** A video tile: picture, name label, tags, badge and an optional Swap button. */
export function TileFrame({ name, tags, badge, outline, blurry, onSwap, swapLabel = 'Swap', logo, className, style, onClick, children }: TileFrameProps) {
  const cls = ['tile', outline ?? '', blurry ? 'blurry' : '', className ?? ''].join(' ').replace(/\s+/g, ' ').trim();
  // Before the picture in the page order, so Tab reaches Swap (top right) before anything lower in the tile.
  const swapButton = onSwap && (
    <button
      type="button"
      className="swap"
      aria-label={`${swapLabel} ${name}`}
      onClick={(e) => {
        e.stopPropagation();
        onSwap();
      }}
    >
      {swapLabel}
    </button>
  );
  return (
    <div className={cls} style={style} onClick={onClick}>
      {swapButton}
      {children}
      {logo && <img className={`logo-corner ${logo.corner}`} src={logo.src} alt="" />}
      {tags && tags.length > 0 && (
        <span className="tags">
          {tags.map((t) => (
            <span key={t.label} className="tag">
              <Icon name={t.icon} small />
              {t.label}
            </span>
          ))}
        </span>
      )}
      {badge && <Badge tone={badge.tone}>{badge.text}</Badge>}
      <span className="name">{name}</span>
    </div>
  );
}
