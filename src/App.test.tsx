import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { parseRoute } from './ui/kit';
import StartScreen from './screens/start';
import BuilderScreen from './screens/builder';
import ViewerScreen from './screens/viewer';
import RoomControlScreen from './screens/room-control';
import ApprovalScreen from './screens/approval';

describe('shell', () => {
  it('parses the five routes and rejects others', () => {
    expect(['#/start', '#/builder', '#/viewer', '#/room', '#/approval'].map(parseRoute)).toEqual(['start', 'builder', 'viewer', 'room', 'approval']);
    expect(parseRoute('#/nope')).toBeNull();
    expect(parseRoute('')).toBeNull();
  });

  it('every screen renders inside the shared layout', () => {
    for (const Screen of [StartScreen, BuilderScreen, ViewerScreen, RoomControlScreen, ApprovalScreen]) {
      const html = renderToString(<Screen />);
      expect(html).toContain('class="win"');
    }
  });
});
