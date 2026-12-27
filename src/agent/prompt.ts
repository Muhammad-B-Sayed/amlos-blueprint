// Builds the request the dev-server route sends to OpenAI's Responses API, and reads the
// answer back. Shared by the browser (which sends an AgentRequest) and the server (which
// turns it into a model call). Only the customer's description, their answers, the
// capability list and the Design go to the model. No names of people, no files, no video.
import { z } from 'zod';
import { TemplateSchema } from '../contract.ts';
import { capabilityLines } from './capabilities.ts';
import { DraftOutputSchema, EditOutputSchema, RepairOutputSchema, WireDesignSchema, strictJsonSchema } from './wire.ts';

/** The most questions the agent may ask before drafting, in all. */
export const MAX_QUESTIONS = 2;

export const AgentRequestSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('draft'),
    template: TemplateSchema,
    description: z.string().max(8000),
    /** Questions the agent asked earlier, paired with the answers by position. */
    questions: z.array(z.string().max(500)).max(MAX_QUESTIONS),
    answers: z.array(z.string().max(2000)).max(MAX_QUESTIONS),
    base: WireDesignSchema,
  }),
  z.object({ kind: z.literal('edit'), request: z.string().max(2000), design: WireDesignSchema }),
  z.object({
    kind: z.literal('repair'),
    context: z.string().max(8000),
    errors: z.array(z.string().max(500)).max(50),
    design: WireDesignSchema,
  }),
]);
export type AgentRequest = z.infer<typeof AgentRequestSchema>;

const RULES = [
  'You write application designs ("Designs") for Canon\'s AMLOS SDK. A Design covers one room: its cameras, Sources, Scenes, Roles and Modes.',
  'Words: a Source is anything that can appear on screen. A Scene is a fixed arrangement of at most four tiles. A Mode is one way the room is used and shows one Scene. A View is a Source offered to Viewers to pick. A Pinned tile can never be changed by a Viewer. A Permission level (locked, choose or arrange) is set per Role in each Mode. A Keep-out area must never appear in any offered View.',
  'Label each Mode with what is happening in the room at that point of the session, in two to four plain words a trainer would say out loud, such as "At the whiteboard" or "Working at the bench". Not one abstract word such as "Briefing", "Demonstration" or "Standard", and never the word "mode". Each Mode must differ from the others in what the screen shows or in what Viewers may change; if two would be the same, keep one.',
  'Use only the capabilities in the list you are given. Camera Sources are crops or boards and need a cameraId and a targetId. Hub Sources are media (with an assetId) or a device (with the device as targetId); their cameraId is null.',
  'Each camera has exactly one framing per Scene. Every Source from that camera in that Scene is a crop inside that framing, so the framing lists the targetIds it covers.',
  'Coordinates are in feet, with the origin at the front-left floor corner: x runs along the front wall to the right (0 to widthFt), y runs from the front wall toward the rear wall (0 to depthFt), and z runs up from the floor (0 to ceilingFt). Target sizes and letter heights are in inches.',
  'Cameras are mounted on a wall or the ceiling: one of x = 0, x = widthFt, y = 0, y = depthFt or z = ceilingFt holds to within 1 ft, unless the customer asks for a stand. Every target, camera and Keep-out area lies inside the room.',
  'A camera at distance d ft and zoom z sees a frame about 1.29 × d ÷ z ft wide and 0.72 × d ÷ z ft tall. Choose each framing\'s zoom (1 to 20) so every target it lists, plus 10%, fits in that frame.',
  'When the customer gives a room size that differs from the starting Design, set the room to that size and lay it out again: move each camera onto the matching wall or ceiling of the new room at a sensible height, move each target and Keep-out area to the same relative place (scale x by the new width over the old one, y by the new depth over the old one) unless the customer places it, then choose each zoom again.',
  'The starting Design is an example, not the customer\'s room. Keep a target, Keep-out area, camera or Source from it only when the description supports it or the room type always has it. Never invent a door, window, shelf or seating as a Keep-out area: if it matters and you may still ask, ask about doors and windows; otherwise leave it out and add an assumption that the integrator must check for one. Never drop a Keep-out area the customer described.',
  'Keep every id that still means the same thing. New ids are short, lowercase and hyphenated, with prefixes tgt-, src-, cam-, scene-, mode-, role-, ko-. Every id you use must exist in the Design.',
  'When the customer leaves a number out, keep the starting Design\'s number and add a line to assumptions saying what the integrator must measure before approval.',
  'State limits in notes. If the customer mentions scanning, filming or showing a volunteer, patient or other real person, leave that person out, and notes must say that showing or recording a real person needs the customer\'s privacy officer first. Only in an ultrasound or scanning lab, say the Design covers the practice model only.',
  'Never put names of people in the Design. Use Role labels such as Trainer or Trainee.',
  'Do not judge whether cameras can see well enough. Plain code runs the Checks after you.',
  'Labels and messages are plain, short and in sentence case. In message and questions, name things by their labels only, never by id.',
].join('\n');

function block(title: string, body: string): string {
  return `## ${title}\n${body}`;
}

function capabilities(): string {
  return block('Capabilities you may use', capabilityLines().join('\n'));
}

function design(wire: unknown): string {
  return block('Design (JSON)', JSON.stringify(wire));
}

function userText(req: AgentRequest): string {
  if (req.kind === 'draft') {
    const left = Math.max(0, MAX_QUESTIONS - req.answers.length);
    const qa = req.answers.map((a, i) => `Q: ${req.questions[i] ?? '(question)'}\nA: ${a}`).join('\n\n');
    const task =
      left === 0
        ? 'Draft the Design now. Return an empty questions list and a design. Do not ask anything more.'
        : `If one or two short answers would change the Design, you may ask up to ${left} question${left === 1 ? '' : 's'} and return design as null. Otherwise draft now with an empty questions list.`;
    const start = "Start from the template's Design below and change it to fit the description, including the room size and layout.";
    return [
      block('Task', `${task} ${start} message is one or two sentences for the customer about the draft.`),
      block('Template', req.template),
      block("Customer's description", req.description),
      qa ? block('Answers', qa) : '',
      capabilities(),
      design(req.base),
    ]
      .filter(Boolean)
      .join('\n\n');
  }
  if (req.kind === 'edit') {
    return [
      block(
        'Task',
        'Apply the request as a small change to the Design, keep everything else the same, and return the whole changed Design. message is one sentence that says what changed. If the request is a question, asks for something the capabilities cannot do, or would change nothing, return design as null and answer or say why in message.',
      ),
      block('Request', req.request),
      capabilities(),
      design(req.design),
    ].join('\n\n');
  }
  return [
    block('Task', 'Plain code found these problems in the Design. Fix them with the smallest change and return the whole Design. message is one sentence.'),
    block('Problems', req.errors.map((e) => `- ${e}`).join('\n')),
    block('What the customer asked for', req.context),
    capabilities(),
    design(req.design),
  ].join('\n\n');
}

/** The JSON body for POST https://api.openai.com/v1/responses. */
export function buildModelRequest(req: AgentRequest, model: string): Record<string, unknown> {
  const draft = req.kind === 'draft';
  return {
    model,
    store: false,
    max_output_tokens: 32000,
    input: [
      { role: 'system', content: RULES },
      { role: 'user', content: userText(req) },
    ],
    text: {
      format: {
        type: 'json_schema',
        name: draft ? 'sightline_draft' : req.kind === 'edit' ? 'sightline_edit' : 'sightline_repair',
        schema: strictJsonSchema(draft ? DraftOutputSchema : req.kind === 'edit' ? EditOutputSchema : RepairOutputSchema),
        strict: true,
      },
    },
  };
}

export type ModelReply = { ok: true; json: unknown } | { ok: false; error: string };

/** Reads the structured JSON out of a raw Responses API reply. */
export function readModelResponse(body: unknown): ModelReply {
  const r = body as {
    status?: string;
    incomplete_details?: { reason?: string } | null;
    output?: { type?: string; content?: { type?: string; text?: string; refusal?: string }[] }[];
  };
  if (r?.status === 'incomplete') return { ok: false, error: `The model stopped early (${r.incomplete_details?.reason ?? 'unknown'}).` };
  for (const item of r?.output ?? []) {
    if (item.type !== 'message') continue;
    for (const c of item.content ?? []) {
      if (c.type === 'refusal') return { ok: false, error: 'The model declined this request.' };
      if (c.type === 'output_text' && typeof c.text === 'string') {
        try {
          return { ok: true, json: JSON.parse(c.text) };
        } catch {
          return { ok: false, error: 'The model returned text that is not JSON.' };
        }
      }
    }
  }
  return { ok: false, error: 'The model returned no message.' };
}

/** Checks the model's JSON against the wire schema for the request kind. */
export function parseOutput(req: AgentRequest, json: unknown) {
  if (req.kind === 'draft') return DraftOutputSchema.safeParse(json);
  return req.kind === 'edit' ? EditOutputSchema.safeParse(json) : RepairOutputSchema.safeParse(json);
}
