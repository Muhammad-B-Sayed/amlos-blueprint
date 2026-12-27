// The real agent. src/services.ts binds these two at integration.
// In the browser it calls the dev-server route; elsewhere (tests, Node) it runs in replay.
import type { DraftDesign, EditDesign } from '../contract';
import { runChecks } from '../checks';
import { proposeFixes } from '../fixes';
import { createAgent, replayRequested, routeTransport } from './agent';

function inBrowser(): boolean {
  return typeof window !== 'undefined' && typeof fetch === 'function';
}

function replayFromUrl(): boolean {
  if (!inBrowser()) return true;
  const { search, hash } = window.location;
  const hashQuery = hash.includes('?') ? hash.slice(hash.indexOf('?')) : '';
  return replayRequested(search) || replayRequested(hashQuery);
}

const agent = createAgent({
  transport: replayFromUrl() ? null : routeTransport((input, init) => fetch(input, init)),
  runChecks: (d) => runChecks(d),
  proposeFixes: (d, f) => proposeFixes(d, f),
  // Replay answers after a short pause, like the live assistant would. None in tests.
  replayDelayMs: inBrowser() && !import.meta.env.VITEST ? { draft: 900, edit: 500 } : { draft: 0, edit: 0 },
});

export const draftDesign: DraftDesign = agent.draftDesign;
export const editDesign: EditDesign = agent.editDesign;
export { createAgent } from './agent';
