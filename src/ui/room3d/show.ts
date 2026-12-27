// What is drawn on top of the room. Display settings only: they never change the Design, and a hidden
// camera view still counts in the Checks. Every layer that draws an overlay asks these two functions.

export type ShowState = {
  /** Which cameras draw their view (cone, crop windows, sight lines). */
  views: 'all' | 'selected' | 'none';
  /** Cameras switched off one by one. They stay off under 'all' and 'selected'. */
  hiddenCameraIds: string[];
  /** Clean view: no overlay at all. Only the room and the camera bodies are drawn. */
  clean: boolean;
};

export const DEFAULT_SHOW: ShowState = { views: 'selected', hiddenCameraIds: [], clean: false };

type UiLike = { show: ShowState; selectedId: string | null; cameraId: string | null; view: 'overview' | 'walk' | 'camera' };

/** False in clean view: draw no labels, crop windows, cones, Keep-out boxes, sight lines or coverage cells. */
export function overlaysOn(ui: UiLike): boolean {
  return !ui.show.clean;
}

/**
 * Whether one camera's view (its cone, crop windows, sight lines and their labels) is drawn.
 * 'selected' means the camera picked in the room, or, when nothing is picked, the current camera
 * (the one the Camera view and the zoom slider use). Under 'selected' the camera being looked through in
 * Camera view shows its own crop windows. 'None', its own eye switch and clean view still hide them.
 */
export function showsCamera(ui: UiLike, cameraId: string): boolean {
  if (ui.show.clean) return false;
  if (ui.show.hiddenCameraIds.includes(cameraId)) return false;
  if (ui.show.views === 'none') return false;
  if (ui.show.views === 'all') return true;
  if (ui.view === 'camera' && ui.cameraId === cameraId) return true;
  return ui.selectedId === cameraId || (ui.selectedId === null && ui.cameraId === cameraId);
}

/** The next ShowState after pressing one camera's eye button. */
export function toggleCamera(show: ShowState, cameraId: string, visibleNow: boolean): ShowState {
  const hidden = show.hiddenCameraIds.filter((id) => id !== cameraId);
  if (visibleNow) return { ...show, hiddenCameraIds: [...hidden, cameraId] };
  // Turning one on while the rule would still hide it: fall back to showing all, keeping the others' switches.
  return { ...show, hiddenCameraIds: hidden, views: show.views === 'none' ? 'all' : show.views };
}
