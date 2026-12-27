import { useEffect } from 'react';
import { navigate, useRoute, type Route } from './ui/kit';
import StartScreen from './screens/start';
import BuilderScreen from './screens/builder';
import ViewerScreen from './screens/viewer';
import RoomControlScreen from './screens/room-control';
import ApprovalScreen from './screens/approval';

const SCREENS: Record<Route, () => React.JSX.Element> = {
  start: StartScreen,
  builder: BuilderScreen,
  viewer: ViewerScreen,
  room: RoomControlScreen,
  approval: ApprovalScreen,
};

/** Picks a screen from the URL hash: #/start, #/builder, #/viewer, #/room, #/approval. */
export default function App() {
  const route = useRoute();
  useEffect(() => {
    if (route === null) navigate('start');
  }, [route]);
  const Screen = SCREENS[route ?? 'start'];
  return <Screen />;
}
