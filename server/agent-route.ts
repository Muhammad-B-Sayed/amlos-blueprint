// The one model route. It runs inside the Vite dev server, so the API key never reaches the
// browser. The browser posts an AgentRequest; this file turns it into a call to OpenAI's
// Responses API with strict structured output, and returns the model's JSON.
// Docs: https://developers.openai.com/api/docs/guides/structured-outputs
import type { IncomingMessage, ServerResponse } from 'node:http';
import { loadEnv, type Plugin } from 'vite';
import { AgentRequestSchema, buildModelRequest, parseOutput, readModelResponse } from '../src/agent/prompt.ts';

export const AGENT_ROUTE_PATH = '/api/agent';
export const OPENAI_RESPONSES_URL = 'https://api.openai.com/v1/responses';
/** Model used for the hackathon trials. Override with SIGHTLINE_MODEL. */
export const DEFAULT_MODEL = 'gpt-6.2-astra';
const MAX_BODY_BYTES = 1_000_000;

export type AgentEnv = { apiKey: string | undefined; model: string };
export type RouteResult = { status: number; json: { output: unknown } | { error: string } };

/** Reads OPENAI_API_KEY and SIGHTLINE_MODEL from .env.local (and the other .env files). */
export function readAgentEnv(mode: string, envDir: string): AgentEnv {
  const env = loadEnv(mode, envDir, ['OPENAI_', 'SIGHTLINE_']);
  const apiKey = env.OPENAI_API_KEY?.trim() || undefined;
  const model = env.SIGHTLINE_MODEL?.trim() || DEFAULT_MODEL;
  return { apiKey, model };
}

/** One request from the browser to one model call. Never puts the key in a result or a log. */
export async function handleAgentRequest(
  body: unknown,
  env: AgentEnv,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 110_000,
): Promise<RouteResult> {
  if (!env.apiKey) return { status: 503, json: { error: 'no-key' } };
  const parsed = AgentRequestSchema.safeParse(body);
  if (!parsed.success) return { status: 400, json: { error: 'The request to the agent route is not valid.' } };
  const req = parsed.data;

  let res: Response;
  try {
    res = await fetchImpl(OPENAI_RESPONSES_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(buildModelRequest(req, env.model)),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const timedOut = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    return { status: 502, json: { error: timedOut ? 'The model took too long to answer.' : 'Could not reach the model.' } };
  }

  const raw = (await res.json().catch(() => null)) as { error?: { code?: unknown; type?: unknown } } | null;
  if (!res.ok) {
    // OpenAI error messages can quote part of the key, so pass on only the status and code.
    const code = typeof raw?.error?.code === 'string' ? raw.error.code : typeof raw?.error?.type === 'string' ? raw.error.type : 'error';
    return { status: 502, json: { error: `The model service returned ${res.status} (${code}).` } };
  }
  const reply = readModelResponse(raw);
  if (!reply.ok) return { status: 502, json: { error: reply.error } };
  const out = parseOutput(req, reply.json);
  if (!out.success) return { status: 502, json: { error: 'The model answer did not match the Design format.' } };
  return { status: 200, json: { output: out.data } };
}

function readBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        resolve(null);
      }
    });
    req.on('error', reject);
  });
}

function send(res: ServerResponse, result: RouteResult) {
  res.statusCode = result.status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(result.json));
}

export function agentRoute(): Plugin {
  return {
    name: 'sightline-agent-route',
    configureServer(server) {
      const envDir = typeof server.config.envDir === 'string' ? server.config.envDir : server.config.root;
      server.middlewares.use(AGENT_ROUTE_PATH, (req, res) => {
        if (req.method !== 'POST') return send(res, { status: 405, json: { error: 'Use POST.' } });
        void (async () => {
          try {
            const env = readAgentEnv(server.config.mode, envDir); // read per request, so a new key works at once
            const result = await handleAgentRequest(await readBody(req), env);
            if (result.status !== 200 && result.status !== 503) {
              server.config.logger.warn(`[sightline] agent route: ${'error' in result.json ? result.json.error : result.status}`);
            }
            send(res, result);
          } catch {
            send(res, { status: 500, json: { error: 'The agent route failed.' } });
          }
        })();
      });
    },
  };
}
