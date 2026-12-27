// npm run agent:smoke
// With OPENAI_API_KEY in .env.local: one live draft and one live edit through the same code
// the dev-server route uses, then the Checks. Without a key: the replay path and the Checks.
// Prints counts only, never the key.
import { createAgent, type Transport } from '../src/agent/agent.ts';
import { runChecks } from '../src/checks/index.ts';
import { proposeFixes } from '../src/fixes/index.ts';
import { isQuestions, type Design } from '../src/contract.ts';
import { handleAgentRequest, readAgentEnv } from './agent-route.ts';

const DESCRIPTION =
  'A skills lab, about 26 by 20 feet. A bed in the middle with a practice model, a console beside it, ' +
  'a whiteboard on the front wall and a door to the corridor that must never be on screen. Two PTZ cameras. ' +
  'Trainees watch from home. First a short briefing, then hands-on scanning. Sometimes we scan a volunteer.';

function counts(d: Design): string {
  const checks = runChecks(d);
  const n = (s: string) => checks.filter((c) => c.status === s).length;
  return `${checks.length} checks: ${n('pass')} pass, ${n('warn')} warn, ${n('fail')} fail`;
}

export async function main(): Promise<void> {
  const env = readAgentEnv('development', process.cwd());
  const live = Boolean(env.apiKey);
  const transport: Transport | null = live
    ? async (req) => {
        const res = await handleAgentRequest(req, env);
        if (res.status !== 200 || !('output' in res.json)) throw new Error('error' in res.json ? res.json.error : String(res.status));
        return res.json.output;
      }
    : null;
  let fellBack = false;
  const agent = createAgent({
    transport,
    runChecks,
    proposeFixes,
    log: (t) => {
      if (t.includes('replay')) fellBack = true;
      console.log(`  ${t}`);
    },
  });
  console.log(live ? `Live, model ${env.model}` : 'No key in .env.local: replay path');

  const ask = await agent.draftDesign(DESCRIPTION, [], 'hands-on-training');
  const questions = isQuestions(ask) ? ask.questions : [];
  console.log(`Questions: ${questions.length}`);
  questions.forEach((q) => console.log(`  - ${q}`));
  const answers = ['A practice model. Sometimes a volunteer.', 'Yes, they may arrange their screen while we scan.'].slice(0, questions.length);
  const turn = isQuestions(ask) ? await agent.draftDesign(DESCRIPTION, answers, 'hands-on-training') : ask;
  if (isQuestions(turn)) throw new Error('No Design after the answers.');
  console.log(`Draft: ${turn.message}`);
  console.log(`  ${turn.design.sources.length} sources, ${turn.design.scenes.length} scenes, ${turn.design.modes.length} modes, ${turn.design.notes.length} notes`);
  console.log(`  ${counts(turn.design)}`);

  const edit = await agent.editDesign(turn.design, 'move the logo to the bottom left');
  console.log(`Edit: ${edit.message} (logo corner ${edit.design.brand.logoCorner})`);
  console.log(`  ${counts(edit.design)}`);

  if (live && fellBack) {
    console.log('FAILED: a live call fell back to replay.');
    process.exitCode = 1;
  } else console.log('OK');
}
