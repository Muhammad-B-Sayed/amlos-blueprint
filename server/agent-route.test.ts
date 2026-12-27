import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { fixtureFor } from '../src/fixtures';
import { toWire } from '../src/agent/wire';
import { DEFAULT_MODEL, handleAgentRequest, OPENAI_RESPONSES_URL, readAgentEnv } from './agent-route';

const KEY = 'sk-test-SECRET-1234';
const env = { apiKey: KEY, model: 'gpt-test' };
const editReq = { kind: 'edit', request: 'Move the logo', design: toWire(fixtureFor('hands-on-training')) };

function reply(output: unknown, status = 200) {
  const body = { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(output) }] }] };
  return vi.fn(async () => new Response(JSON.stringify(body), { status }));
}

describe('agent route', () => {
  it('says no-key without calling the model', async () => {
    const fetchImpl = vi.fn();
    const res = await handleAgentRequest(editReq, { apiKey: undefined, model: 'x' }, fetchImpl as unknown as typeof fetch);
    expect(res).toEqual({ status: 503, json: { error: 'no-key' } });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('rejects a request that is not an AgentRequest', async () => {
    const fetchImpl = vi.fn();
    const res = await handleAgentRequest({ kind: 'anything', prompt: 'hi' }, env, fetchImpl as unknown as typeof fetch);
    expect(res.status).toBe(400);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('calls the Responses API with the key, the model and a strict schema', async () => {
    const output = { message: 'Moved.', design: editReq.design };
    const fetchImpl = reply(output);
    const res = await handleAgentRequest(editReq, env, fetchImpl as unknown as typeof fetch);
    expect(res).toEqual({ status: 200, json: { output } });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(OPENAI_RESPONSES_URL);
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`);
    const sent = JSON.parse(init.body as string);
    expect(sent.model).toBe('gpt-test');
    expect(sent.text.format.strict).toBe(true);
    expect(init.body as string).not.toContain(KEY);
  });

  it('never passes the key on in an error', async () => {
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify({ error: { message: `Incorrect API key provided: ${KEY}`, code: 'invalid_api_key' } }), { status: 401 }),
    );
    const res = await handleAgentRequest(editReq, env, fetchImpl as unknown as typeof fetch);
    expect(res.status).toBe(502);
    expect(JSON.stringify(res)).not.toContain('SECRET');
    expect(JSON.stringify(res)).toContain('invalid_api_key');
  });

  it('rejects model output that does not match the wire format', async () => {
    const res = await handleAgentRequest(editReq, env, reply({ message: 'hi' }) as unknown as typeof fetch);
    expect(res.status).toBe(502);
  });

  it('reports a network failure plainly', async () => {
    const fetchImpl = vi.fn(async () => { throw new TypeError('fetch failed'); });
    const res = await handleAgentRequest(editReq, env, fetchImpl as unknown as typeof fetch);
    expect(res).toEqual({ status: 502, json: { error: 'Could not reach the model.' } });
  });

  it('reads the key and model from .env.local with loadEnv', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sightline-env-'));
    expect(readAgentEnv('development', dir)).toEqual({ apiKey: undefined, model: DEFAULT_MODEL });
    writeFileSync(join(dir, '.env.local'), 'OPENAI_API_KEY=sk-from-file\nSIGHTLINE_MODEL=gpt-other\n');
    expect(readAgentEnv('development', dir)).toEqual({ apiKey: 'sk-from-file', model: 'gpt-other' });
  });
});
