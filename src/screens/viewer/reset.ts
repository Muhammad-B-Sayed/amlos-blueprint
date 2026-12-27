import { useStore } from '../../state';

/**
 * Puts this Viewer's screen back to the Scene the Designer set: equal sizes, default Sources in every free tile.
 * Only touches this tab's own arrangement, never the Design.
 */
export function resetViewerLayout(): void {
  const s = useStore.getState();
  const mode = s.liveMode;
  const scene = mode && s.liveDesign.scenes.find((sc) => sc.id === mode.sceneId);
  if (!mode || !scene || s.viewerPermission === 'locked') return;

  s.viewerEnlarge(null);
  scene.tiles.slice(0, 4).forEach((tile, slot) => {
    if (tile.pinned) return;
    const now = useStore.getState().liveTiles[slot];
    if (now && now.sourceId !== tile.sourceId) useStore.getState().viewerPlace(tile.sourceId, slot);
  });

  // viewerPlace only accepts offered Views. If a Scene's default Source is not offered, drop this
  // Mode's own arrangement instead, then ask the store to recompute via setViewerRole.
  const after = useStore.getState();
  const stuck = after.liveTiles.some((t) => !t.pinned && scene.tiles[t.slot] && scene.tiles[t.slot].sourceId !== t.sourceId);
  if (stuck) {
    const { [mode.id]: _dropped, ...rest } = after.viewerLayouts;
    useStore.setState({ viewerLayouts: rest });
    if (after.viewerRoleId) useStore.getState().setViewerRole(after.viewerRoleId);
  }
}
