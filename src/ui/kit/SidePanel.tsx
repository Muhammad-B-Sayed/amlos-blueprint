import type { ReactNode } from 'react';

/** The right-hand panel: a heading with a small note, then a scrolling body. */
export function SidePanel({ title, note, narrow, children }: { title: string; note?: string; narrow?: boolean; children: ReactNode }) {
  return (
    <aside className={narrow ? 'panel narrow' : 'panel'}>
      <h2>
        {title}
        {note && <small>{note}</small>}
      </h2>
      <div className="panel-body">{children}</div>
    </aside>
  );
}
