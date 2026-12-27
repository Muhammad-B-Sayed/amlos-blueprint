// The calm note room control shows while a newer draft waits for sign-off. The trainer needs to know; a Viewer does not, so the viewer's screen never shows it.
import { useStore } from '../../state';
import { Chip } from '../../ui/kit';

export const WAITING_NOTICE = 'Showing the approved Design. A newer draft is waiting for sign-off.';

export function LiveNotice() {
  const waiting = useStore((s) => s.liveStatus === 'waiting');
  if (!waiting) return null;
  return (
    <span className="live-notice" role="status">
      <Chip dot="amber">{WAITING_NOTICE}</Chip>
    </span>
  );
}
