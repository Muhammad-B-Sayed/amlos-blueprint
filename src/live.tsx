// The delivered apps on their own page: room control (#/room) and the trainee's viewer (#/viewer).
// Nothing here reaches the start, builder or approval screens or src/agent, and the assistant
// is never bound. `npm run check:live` proves the built bundle has no assistant code.
import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import './ui/theme.css';
import { navigate, useRoute } from './ui/kit';
import ViewerScreen from './screens/viewer';
import RoomControlScreen from './screens/room-control';

/** #/room shows room control; anything else goes to #/viewer. */
function LiveApp() {
  const route = useRoute();
  const known = route === 'room' || route === 'viewer';
  useEffect(() => {
    if (!known) navigate('viewer');
  }, [known]);
  return route === 'room' ? <RoomControlScreen /> : <ViewerScreen />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LiveApp />
  </StrictMode>,
);
