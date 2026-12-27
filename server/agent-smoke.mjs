// Runs server/agent-smoke.ts through Vite's module runner, so TypeScript and the app's
// imports work without another tool.
import { runnerImport } from 'vite';

const { module } = await runnerImport('./server/agent-smoke.ts', { configFile: false, logLevel: 'error' });
await module.main();
