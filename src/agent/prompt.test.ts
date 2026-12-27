import { describe, expect, it } from 'vitest';
import { fixtureFor } from '../fixtures';
import { CAPABILITIES } from './capabilities';
import { buildModelRequest, readModelResponse, type AgentRequest } from './prompt';
import { toWire } from './wire';

const draft = (answers: string[]): AgentRequest => ({
  kind: 'draft',
  template: 'hands-on-training',
  description: 'Two cameras, a bed and a whiteboard. Sometimes a volunteer.',
  questions: answers.map((_, i) => `Question ${i + 1}?`),
  answers,
  base: toWire(fixtureFor('hands-on-training')),
});

type Body = { model: string; store: boolean; input: { role: string; content: string }[]; text: { format: Record<string, unknown> } };
const body = (req: AgentRequest) => buildModelRequest(req, 'test-model') as unknown as Body;

describe('prompt building', () => {
  it('builds a Responses API body with strict structured output', () => {
    const b = body(draft([]));
    expect(b.model).toBe('test-model');
    expect(b.store).toBe(false);
    expect(b.text.format).toMatchObject({ type: 'json_schema', name: 'sightline_draft', strict: true });
    expect(b.input.map((m) => m.role)).toEqual(['system', 'user']);
  });

  it('sends the description, the answers, the capability list and the Design', () => {
    const user = body(draft(['Practice model', 'Arrange'])).input[1].content;
    expect(user).toContain('Two cameras, a bed and a whiteboard');
    expect(user).toContain('Q: Question 1?\nA: Practice model');
    for (const c of CAPABILITIES) expect(user).toContain(c.text);
    expect(user).toContain('"src-probe-hand"');
  });

  it('allows questions only while fewer than two are answered', () => {
    expect(body(draft([])).input[1].content).toMatch(/ask up to 2 questions/);
    expect(body(draft(['a'])).input[1].content).toMatch(/ask up to 1 question\b/);
    expect(body(draft(['a', 'b'])).input[1].content).toMatch(/Do not ask anything more/);
  });

  it('sends nothing but the request and the Design for an edit', () => {
    const b = body({ kind: 'edit', request: 'Move the logo', design: toWire(fixtureFor('classroom')) });
    expect(b.text.format.name).toBe('sightline_edit');
    expect(b.input[1].content).toContain('## Request\nMove the logo');
    expect(b.input[1].content).not.toContain("Customer's description");
  });

  it('states the coordinate system and asks for a new layout when the room size changes', () => {
    const system = body(draft([])).input[0].content;
    expect(system).toContain('origin at the front-left floor corner: x runs along the front wall to the right (0 to widthFt), y runs from the front wall toward the rear wall (0 to depthFt), and z runs up from the floor (0 to ceilingFt)');
    expect(system).toMatch(/room size that differs .* lay it out again/);
    expect(system).toMatch(/Never invent a door, window, shelf or seating/);
    expect(system).toMatch(/never by id/);
    expect(body(draft(['a', 'b'])).input[1].content).toMatch(/Start from the template's Design/);
  });

  it('lets an edit return a null design, and makes a repair return a whole one', () => {
    const edit = body({ kind: 'edit', request: 'Which camera?', design: toWire(fixtureFor('classroom')) });
    expect(edit.input[1].content).toMatch(/return design as null/);
    expect(JSON.stringify(edit.text.format.schema)).toContain('"type":"null"');
    const repair = body({ kind: 'repair', context: 'x', errors: ['e'], design: toWire(fixtureFor('classroom')) });
    expect(repair.text.format.name).toBe('sightline_repair');
    expect(JSON.stringify((repair.text.format.schema as { properties: { design: unknown } }).properties.design)).not.toContain('"type":"null"');
  });

  it('tells the model about the practice-model limit and no names of people', () => {
    const system = body(draft([])).input[0].content;
    expect(system).toMatch(/privacy officer/);
    expect(system).toMatch(/Never put names of people/);
  });
});

describe('reading the model response', () => {
  it('reads output_text JSON from the message item', () => {
    const reply = readModelResponse({
      status: 'completed',
      output: [
        { type: 'reasoning', content: [] },
        { type: 'message', content: [{ type: 'output_text', text: '{"a":1}' }] },
      ],
    });
    expect(reply).toEqual({ ok: true, json: { a: 1 } });
  });

  it('reports a refusal, a cut-off answer and broken JSON', () => {
    expect(readModelResponse({ output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'no' }] }] }).ok).toBe(false);
    expect(readModelResponse({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } })).toEqual({
      ok: false,
      error: 'The model stopped early (max_output_tokens).',
    });
    expect(readModelResponse({ output: [{ type: 'message', content: [{ type: 'output_text', text: '{' }] }] }).ok).toBe(false);
  });
});
