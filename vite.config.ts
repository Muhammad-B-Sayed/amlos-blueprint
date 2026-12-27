import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { agentRoute } from './server/agent-route.ts';

const page = (name: string) => fileURLToPath(new URL(name, import.meta.url));

export default defineConfig({
  plugins: [react(), agentRoute()],
  build: {
    // Three pages: the design tool (index.html), the delivered apps (live.html), which carry no assistant
    // code, and the 3D room on its own with example rooms (room.html), which carries no assistant either.
    rolldownOptions: {
      input: { main: page('index.html'), live: page('live.html'), room: page('room.html') },
    },
  },
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'server/**/*.test.ts'],
    environment: 'node',
    setupFiles: ['src/test-setup.ts'],
  },
});
