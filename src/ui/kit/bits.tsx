import type { KeyboardEvent, ReactNode } from 'react';

export type Tone = 'pass' | 'warn' | 'fail' | 'info';
const DOT: Record<'green' | 'amber' | 'red' | 'grey' | 'blue', string> = {
  green: 'var(--green)',
  amber: 'var(--amber)',
  red: 'var(--red)',
  grey: 'var(--grey)',
  blue: 'var(--blue)',
};

/** Rounded status chip with a coloured dot. */
export function Chip({ dot = 'green', children }: { dot?: keyof typeof DOT | null; children: ReactNode }) {
  return (
    <span className="chip">
      {dot && <i style={{ background: DOT[dot] }} />}
      {children}
    </span>
  );
}

/** Small coloured label. Inside a tile it sits top right; pass inline to use it in text. */
export function Badge({ tone = 'pass', inline, children }: { tone?: Tone; inline?: boolean; children: ReactNode }) {
  const cls = ['badge', tone === 'pass' ? '' : tone, inline ? 'inline' : ''].join(' ').replace(/\s+/g, ' ').trim();
  return <span className={cls}>{children}</span>;
}

/** Marks a feature that guesses at the SDK. */
export function Assumed() {
  return <span className="assumed" title="This guesses at what the SDK can do">assumed</span>;
}

/** Segmented switch, such as the Mode switch in the top bar. */
export function Segmented({ options, value, onChange }: { options: { id: string; label: string }[]; value: string; onChange: (id: string) => void }) {
  return (
    <div className="seg" role="tablist" onKeyDown={(e) => tabKeys(e, options.map((o) => o.id), value, onChange)}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="tab"
          aria-selected={o.id === value}
          tabIndex={o.id === value ? 0 : -1}
          className={o.id === value ? 'on' : ''}
          onClick={() => onChange(o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Arrow keys, Home and End for a row of tabs: pick the neighbour and move focus to it. Put it on the tablist. */
export function tabKeys(e: KeyboardEvent<HTMLElement>, ids: string[], value: string, onChange: (id: string) => void) {
  const at = ids.indexOf(value);
  let next = -1;
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (at + 1) % ids.length;
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (at - 1 + ids.length) % ids.length;
  else if (e.key === 'Home') next = 0;
  else if (e.key === 'End') next = ids.length - 1;
  if (next < 0 || ids.length === 0) return;
  e.preventDefault();
  onChange(ids[next]);
  const tabs = e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]');
  tabs[next]?.focus();
}

/** Bordered button. primary fills it blue. sub is the small second line, such as a fix's cost. */
export function Button({ children, sub, primary, onClick, disabled, ariaLabel }: { children: ReactNode; sub?: ReactNode; primary?: boolean; onClick?: () => void; disabled?: boolean; ariaLabel?: string }) {
  return (
    <button type="button" className={primary ? 'btn pri' : 'btn'} onClick={onClick} disabled={disabled} aria-label={ariaLabel}>
      {children}
      {sub && <small>{sub}</small>}
    </button>
  );
}
