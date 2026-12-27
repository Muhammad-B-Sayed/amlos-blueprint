import { AppWindow } from './AppWindow';
import { APP_NAME } from './brand';
import { ROUTES } from './route';

/** Temporary body for a screen that has not been built yet. Each screen task replaces its own. */
export function PlaceholderScreen({ name, task }: { name: string; task: string }) {
  return (
    <AppWindow title={APP_NAME} subtitle={name}>
      <div className="placeholder">
        <div>
          <b>{name}</b>
          <div>Placeholder. Task {task} builds this screen.</div>
          <nav>
            {ROUTES.map((r) => (
              <a key={r} href={`#/${r}`}>
                {r}
              </a>
            ))}
          </nav>
        </div>
      </div>
    </AppWindow>
  );
}
