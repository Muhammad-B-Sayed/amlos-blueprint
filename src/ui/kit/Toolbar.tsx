import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

/** The bottom toolbar, in three groups like the mock. */
export function Toolbar({ left, middle, right }: { left?: ReactNode; middle?: ReactNode; right?: ReactNode }) {
  return (
    <div className="bar">
      <div className="g">{left}</div>
      <div className="g">{middle}</div>
      <div className="g">{right}</div>
    </div>
  );
}

export type ToolbarButtonProps = {
  icon: IconName;
  label: string;
  onClick?: () => void;
  active?: boolean; // highlighted, such as the open panel
  pressed?: boolean; // a toggle that is on but not highlighted, told to screen readers only
  muted?: boolean; // red text, such as a muted mic
  count?: number; // small number in the corner
  countTone?: 'alert' | 'quiet'; // red or grey count, default alert
  disabled?: boolean;
};

export function ToolbarButton({ icon, label, onClick, active, pressed, muted, count, countTone = 'alert', disabled }: ToolbarButtonProps) {
  return (
    <button type="button" className={['tb', active ? 'on' : '', muted ? 'muted' : ''].join(' ').trim()} onClick={onClick} disabled={disabled} aria-pressed={pressed ?? active}>
      <Icon name={icon} />
      {label}
      {count !== undefined && count > 0 && <span className={countTone === 'quiet' ? 'n q' : 'n'}>{count}</span>}
    </button>
  );
}

/** The big button on the right of the toolbar. */
export function CallToAction({
  children,
  onClick,
  disabled,
  tone = 'primary',
  describedBy,
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  tone?: 'primary' | 'leave';
  describedBy?: string; // id of the text that says why the action is not ready
}) {
  // Not ready is told with aria-disabled, so the button stays in the tab order and a keyboard user can find it.
  return (
    <button
      type="button"
      className={tone === 'leave' ? 'cta leave' : 'cta'}
      onClick={disabled ? undefined : onClick}
      aria-disabled={disabled ? true : undefined}
      aria-describedby={describedBy}
    >
      {children}
    </button>
  );
}
