// The live screens' grid and camera picture: the shared ones from src/ui/grid, told to read the Design the
// live screens show (the approved copy once there is one, else the draft). One grid, so the viewer, the room
// control preview and the builder preview behave the same way.
import { LivePicture, ViewerGrid } from '../../ui/grid';
import type { Source } from '../../contract';

export type LiveCameraPictureProps = {
  source: Source;
  blurry?: boolean;
  animated?: boolean;
  fit?: boolean;
};

export function LiveCameraPicture(props: LiveCameraPictureProps) {
  return <LivePicture {...props} live />;
}

export function LiveViewerGrid({ interactive = false }: { interactive?: boolean }) {
  return <ViewerGrid interactive={interactive} live />;
}
