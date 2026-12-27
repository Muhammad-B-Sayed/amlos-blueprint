// The agent: live through the dev-server route when it can, replay when it cannot.
// Replay runs when the URL has ?replay=1, when the route says there is no key, or when a
// live call fails. It says so in the console only.
import type { AgentTurn, Design, DraftDesign, EditDesign, ProposeFixes, RunChecks, Template } from '../contract';
import { fixtureFor } from '../fixtures';
import { designErrors, dropUnsupported } from './capabilities';
import { MAX_QUESTIONS, type AgentRequest } from './prompt';
import { layoutErrors } from './layout';
import { declinePersonEdit, mentionsPerson, personDraftSentence, personInDesign, refusePerson, replayDraft, replayEdit, withPersonNote } from './replay';
import { withoutIds } from './text';
import { DraftOutputSchema, EditOutputSchema, fromWire, RepairOutputSchema, toWire, type DraftOutput, type EditOutput, type RepairOutput } from './wire';

/** Sends one AgentRequest to the route and returns the model's JSON. */
export type Transport = (req: AgentRequest) => Promise<unknown>;

export class NoKeyError extends Error {
  constructor() {
    super('No OPENAI_API_KEY in .env.local.');
  }
}

export type AgentDeps = {
  transport: Transport | null; // null: replay only
  runChecks: RunChecks;
  proposeFixes: ProposeFixes;
  log?: (text: string) => void;
  /** A pause before a replay answer, so a recorded demo does not answer instantly. 0 in tests. */
  replayDelayMs?: { draft: number; edit: number };
};

const pause = (ms: number) => (ms > 0 ? new Promise<void>((r) => setTimeout(r, ms)) : Promise.resolve());

export function createAgent(deps: AgentDeps): { draftDesign: DraftDesign; editDesign: EditDesign } {
  const log = deps.log ?? ((t: string) => console.info(`[sightline] ${t}`));
  let noKey = false;
  let askedQuestions: string[] = [];

  async function live<T>(what: 'draft' | 'edit', run: (send: Transport) => Promise<T>, replay: () => T): Promise<T> {
    if (!deps.transport || noKey) {
      log(`agent replay: ${what} (${noKey ? 'no key' : 'replay mode'})`);
      await pause(deps.replayDelayMs?.[what] ?? 0);
      return replay();
    }
    try {
      return await run(deps.transport);
    } catch (err) {
      if (err instanceof NoKeyError) noKey = true;
      log(`agent replay: ${what} (live call failed: ${err instanceof Error ? err.message : String(err)})`);
      return replay();
    }
  }

  /** Errors that make a Design unsafe to show: unknown capabilities, dangling ids, and a failing references Check. */
  function problems(d: Design): string[] {
    const own = designErrors(d);
    const refs = deps.runChecks(d).filter((c) => c.checkId === 'references' && c.status === 'fail').map((c) => c.message);
    return [...own, ...refs.filter((r) => !own.includes(r))];
  }

  /**
   * Layout problems the model made: things outside the room and cameras off every wall. For an
   * edit, `before` is the Design it started from, and problems it already had are not reported again.
   * For a draft, `template` is the starting Design, which also catches a resized room left as it was.
   */
  function layoutProblems(d: Design, opts: { before?: Design; template?: Design }): string[] {
    const old = new Set(opts.before ? layoutErrors(opts.before) : []);
    return layoutErrors(d, opts.template).filter((e) => !old.has(e));
  }

  /**
   * One repair pass. Broken references must be fixed, or this returns null. Layout problems
   * go to the model in the same pass, but a Design that still has them is kept, and a repair
   * that breaks a Design whose only problems were layout ones gives back the Design as it was.
   */
  async function repaired(
    send: Transport,
    d: Design,
    context: string,
    opts: { before?: Design; template?: Design } = {},
  ): Promise<{ design: Design; repaired: boolean } | null> {
    const hard = problems(d);
    const errors = [...hard, ...layoutProblems(d, opts)];
    if (errors.length === 0) return { design: d, repaired: false };
    log(`agent repair pass: ${errors.length} problem(s)`);
    let fixed: Design;
    try {
      const out: RepairOutput = RepairOutputSchema.parse(await send({ kind: 'repair', context, errors: errors.slice(0, 50), design: toWire(d) }));
      fixed = dropUnsupported(fromWire(out.design, d));
    } catch (err) {
      if (hard.length === 0) return { design: d, repaired: false };
      throw err;
    }
    if (problems(fixed).length === 0) return { design: fixed, repaired: true };
    return hard.length === 0 ? { design: d, repaired: false } : null;
  }

  const draftDesign: DraftDesign = (description, answers, template: Template = 'hands-on-training') =>
    live(
      'draft',
      async (send): Promise<AgentTurn> => {
        const base = fixtureFor(template);
        const out: DraftOutput = DraftOutputSchema.parse(
          await send({
            kind: 'draft',
            template,
            description,
            questions: askedQuestions.slice(0, answers.length),
            answers: answers.slice(0, MAX_QUESTIONS),
            base: toWire(base),
          }),
        );
        const room = MAX_QUESTIONS - answers.length;
        if (!out.design) {
          const questions = out.questions.map((q) => withoutIds(q.trim(), base)).filter(Boolean).slice(0, Math.max(room, 0));
          if (questions.length === 0) throw new Error('the model returned neither a Design nor a question');
          askedQuestions = [...askedQuestions.slice(0, answers.length), ...questions];
          return { questions };
        }
        askedQuestions = [];
        const drafted = { ...fromWire(out.design, base), version: 1, status: 'draft' as const };
        const fixed = await repaired(send, drafted, description, { template: base });
        if (!fixed) throw new Error('the draft still had broken references after one repair pass');
        // Plain code, not the model, keeps a person out of the Design: such a draft falls back to replay.
        if (personInDesign(fixed.design)) throw new Error('the draft planned to show or scan a person');
        const texts = [description, ...answers];
        const said = withoutIds(out.message, fixed.design);
        const person = mentionsPerson(texts) && !/privacy officer/i.test(said);
        const message = person ? `${said.trim()} ${personDraftSentence(fixed.design, texts)}`.trim() : said;
        return { design: withPersonNote(fixed.design, texts), message };
      },
      () => {
        if (answers.length === 0) askedQuestions = [];
        return replayDraft(description, answers, template);
      },
    );

  const editDesign: EditDesign = (design, request) => {
    // Scanning or filming a person is declined in plain code before any model call, as replay does.
    const refused = refusePerson(design, request);
    if (refused) {
      log('agent: declined a request to show or scan a person');
      return Promise.resolve(refused);
    }
    return live(
      'edit',
      async (send) => {
        const out: EditOutput = EditOutputSchema.parse(await send({ kind: 'edit', request, design: toWire(design) }));
        // A null design is the model's "unchanged": an answer to a question, or a refusal.
        if (!out.design) return { design, message: withoutIds(out.message, design) };
        const fixed = await repaired(send, fromWire(out.design, design), request, { before: design });
        if (!fixed) return { design, message: 'That change would break the Design, so nothing changed. Try saying it another way.' };
        if (personInDesign(fixed.design) && !personInDesign(design)) return declinePersonEdit(design);
        return { design: fixed.design, message: withoutIds(out.message, fixed.design) };
      },
      () => replayEdit(design, request, deps),
    );
  };

  return { draftDesign, editDesign };
}

// ---------- the browser transport ----------

export const ROUTE_PATH = '/api/agent';

export function routeTransport(fetchImpl: typeof fetch = fetch, timeoutMs = 120_000): Transport {
  return async (req) => {
    const res = await fetchImpl(ROUTE_PATH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = (await res.json().catch(() => null)) as { output?: unknown; error?: string } | null;
    if (res.status === 503 && body?.error === 'no-key') throw new NoKeyError();
    if (!res.ok || !body || !('output' in body)) throw new Error(body?.error ?? `route returned ${res.status}`);
    return body.output;
  };
}

/** True when the page URL asks for replay with ?replay=1. */
export function replayRequested(search: string): boolean {
  const v = new URLSearchParams(search).get('replay');
  return v !== null && v !== '0' && v !== 'false';
}
