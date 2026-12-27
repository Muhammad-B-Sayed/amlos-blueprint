import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export type AppWindowProps = {
  title: string;
  subtitle?: string;
  markIcon?: IconName; // default 'eye'
  markColor?: string; // default var(--blue)
  center?: ReactNode; // top bar middle, such as the Mode switch
  right?: ReactNode; // top bar right, such as status chips
  panel?: ReactNode; // a <SidePanel>, shown on the right
  toolbar?: ReactNode; // a <Toolbar>, shown at the bottom
  children: ReactNode; // the stage
};

/** The shared layout: top bar, dark stage, optional side panel, bottom toolbar. */
export function AppWindow({ title, subtitle, markIcon = 'eye', markColor, center, right, panel, toolbar, children }: AppWindowProps) {
  return (
    <div className="win">
      <header className="top">
        <div className="l">
          <span className="mark" style={markColor ? { background: markColor } : undefined}>
            <Icon name={markIcon} />
          </span>
          <h1 className="title">{title}</h1>
          {subtitle && <span className="sub">{subtitle}</span>}
        </div>
        {center}
        <div className="r">{right}</div>
      </header>
      <div className="body">
        <main className="stage">{children}</main>
        {panel}
      </div>
      {toolbar}
    </div>
  );
}
