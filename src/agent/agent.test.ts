import { describe, expect, it, vi } from 'vitest';
import { isQuestions, type CheckResult, type Design, type RunChecks } from '../contract';
import { fixtureFor } from '../fixtures';
import { createAgent, NoKeyError, replayRequested, routeTransport, type Transport } from './agent';
import { designErrors, dropUnsupported } from './capabilities';
import type { AgentRequest } from './prompt';
import { toWire, type WireDesign } from './wire';

const noChecks: RunChecks = () => [];
const quiet = () => {};

function agentWith(transport: Transport | null, runChecks: RunChecks = noChecks) {
  return createAgent({ transport, runChecks, proposeFixes: () => [], log: quiet });
}

function wire(change?: (w: WireDesign) => void): WireDesign {
  const w = toWire(fixtureFor('hands-on-training'));
  change?.(w);
  return w;
}

describe('live draft', () => {
  it('asks questions, then sends the answers with them and returns the Design', async () => {
    const sent: AgentRequest[] = [];
    const transport: Transport = async (req) => {
      sent.push(req);
      if (sent.length === 1) return { questions: ['Model or person?', 'Arrange?'], message: '', design: null };
      return { questions: [], message: 'Here it is.', design: wire((w) => (w.brand.logoCorner = 'bl')) };
    };
    const agent = agentWith(transport);
    const first = await agent.draftDesign('A lab', [], 'hands-on-training');
    expect(first).toEqual({ questions: ['Model or person?', 'Arrange?'] });
    const second = await agent.draftDesign('A lab', ['Model', 'Yes'], 'hands-on-training');
    if (isQuestions(second)) throw new Error('expected a Design');
    expect(second.design.brand.logoCorner).toBe('bl');
    expect(second.design.id).toBe('design-ultrasound-lab');
    expect(second.message).toBe('Here it is.');
    const req = sent[1];
    expect(req.kind === 'draft' && req.questions).toEqual(['Model or person?', 'Arrange?']);
    expect(req.kind === 'draft' && req.answers).toEqual(['Model', 'Yes']);
  });

  it('keeps at most two questions in all', async () => {
    const agent = agentWith(async () => ({ questions: ['a', 'b', 'c'], message: '', design: null }));
    const turn = await agent.draftDesign('x', [], 'classroom');
    expect(isQuestions(turn) && turn.questions).toEqual(['a', 'b']);
  });

  it('adds the practice-model note even when the model forgets it', async () => {
    const agent = agentWith(async () => ({ questions: [], message: 'ok', design: wire((w) => (w.notes = [])) }));
    const turn = await agent.draftDesign('We scan a volunteer on Fridays', ['a', 'b']);
    if (isQuestions(turn)) throw new Error('expected a Design');
    expect(turn.design.notes.join(' ')).toMatch(/privacy officer/);
  });

  it('runs one repair pass when references fail', async () => {
    const broken = wire((w) => (w.scenes[1].tiles[2].sourceId = 'src-missing'));
    const sent: AgentRequest[] = [];
    const transport: Transport = async (req) => {
      sent.push(req);
      if (req.kind === 'draft') return { questions: [], message: 'Draft.', design: broken };
      return { message: 'Fixed.', design: wire() };
    };
    const runChecks = vi.fn((d: Design): CheckResult[] =>
      d.scenes.some((s) => s.tiles.some((t) => t.sourceId === 'src-missing'))
        ? [{ checkId: 'references', status: 'fail', subjectId: d.id, message: 'A Scene uses a Source that does not exist: src-missing.', numbers: {} }]
        : [],
    );
    const turn = await agentWith(transport, runChecks).draftDesign('A lab', ['a', 'b']);
    expect(sent.map((r) => r.kind)).toEqual(['draft', 'repair']);
    const repair = sent[1];
    expect(repair.kind === 'repair' && repair.errors.join(' ')).toMatch(/src-missing/);
    if (isQuestions(turn)) throw new Error('expected a Design');
    expect(turn.design).toEqual(fixtureFor('hands-on-training'));
  });

  it('falls back to replay when the repair pass still leaves broken references', async () => {
    const broken = wire((w) => (w.scenes[1].tiles[2].sourceId = 'src-missing'));
    const transport: Transport = async (req) =>
      req.kind === 'draft' ? { questions: [], message: 'Draft.', design: broken } : { message: 'Fixed?', design: broken };
    const turn = await agentWith(transport).draftDesign('A lab', ['a', 'b']);
    if (isQuestions(turn)) throw new Error('expected a Design');
    expect(turn.design).toEqual(fixtureFor('hands-on-training'));
  });
});

describe('replay fallback', () => {
  it('replays when the call fails, and says so in the log only', async () => {
    const log = vi.fn();
    const agent = createAgent({ transport: async () => { throw new Error('offline'); }, runChecks: noChecks, proposeFixes: () => [], log });
    const turn = await agent.draftDesign('A lab', [], 'hands-on-training');
    expect(isQuestions(turn) && turn.questions.length).toBe(2);
    expect(log.mock.calls[0][0]).toMatch(/replay.*offline/);
  });

  it('stops calling the route once it says there is no key', async () => {
    const transport = vi.fn(async () => { throw new NoKeyError(); });
    const agent = agentWith(transport);
    await agent.editDesign(fixtureFor('hands-on-training'), 'move the logo to the top left');
    const out = await agent.editDesign(fixtureFor('hands-on-training'), 'move the logo to the top left');
    expect(transport).toHaveBeenCalledTimes(1);
    expect(out.design.brand.logoCorner).toBe('tl');
  });

  it('runs replay with no transport at all', async () => {
    const out = await agentWith(null).editDesign(fixtureFor('hands-on-training'), 'move the logo to the bottom left');
    expect(out.design.brand.logoCorner).toBe('bl');
  });

  it('reads ?replay=1', () => {
    expect(replayRequested('?replay=1')).toBe(true);
    expect(replayRequested('?replay=0')).toBe(false);
    expect(replayRequested('')).toBe(false);
  });
});

describe('live edit', () => {
  it('sends only the request and the Design, and keeps id and version', async () => {
    const sent: AgentRequest[] = [];
    const current = { ...fixtureFor('hands-on-training'), version: 4 };
    const agent = agentWith(async (req) => {
      sent.push(req);
      return { message: 'Moved the logo.', design: wire((w) => (w.brand.logoCorner = 'tl')) };
    });
    const out = await agent.editDesign(current, 'logo top left please');
    expect(out.design.version).toBe(4);
    expect(out.design.brand.logoCorner).toBe('tl');
    expect(Object.keys(sent[0]).sort()).toEqual(['design', 'kind', 'request']);
  });

  it('leaves the Design alone when the model output does not parse', async () => {
    const current = fixtureFor('hands-on-training');
    const out = await agentWith(async () => ({ nonsense: true })).editDesign(current, 'move the logo to the bottom left');
    expect(out.design.brand.logoCorner).toBe('bl'); // replay took over
  });
});

describe('capability filtering', () => {
  it('flags a Source no capability makes and drops it with its references', () => {
    const d = fixtureFor('hands-on-training');
    const bad = structuredClone(d);
    bad.sources.push({ id: 'src-odd', label: 'Odd', block: 'hub', kind: 'crop', art: 'room' });
    bad.scenes[0].tiles.push({ sourceId: 'src-odd', pinned: false });
    bad.modes[1].offeredSourceIds.push('src-odd');
    expect(designErrors(bad).join(' ')).toMatch(/src-odd is a hub crop/);
    const dropped = dropUnsupported(bad);
    expect(dropped).toEqual(d);
    expect(designErrors(dropped)).toEqual([]);
  });

  it('finds no problems in the three ready Designs', () => {
    for (const t of ['hands-on-training', 'classroom', 'design-review'] as const) expect(designErrors(fixtureFor(t)), t).toEqual([]);
  });
});

describe('route transport', () => {
  it('posts to the route and turns 503 no-key into NoKeyError', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ error: 'no-key' }), { status: 503 }));
    const send = routeTransport(fetchImpl as unknown as typeof fetch);
    await expect(send({ kind: 'edit', request: 'x', design: wire() })).rejects.toBeInstanceOf(NoKeyError);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/agent');
    expect(init.method).toBe('POST');
  });

  it('returns the output on success', async () => {
    const fetchImpl = async () => new Response(JSON.stringify({ output: { hello: 1 } }), { status: 200 });
    expect(await routeTransport(fetchImpl as typeof fetch)({ kind: 'edit', request: 'x', design: wire() })).toEqual({ hello: 1 });
  });
});

describe('replay pause', () => {
  it('waits the draft and edit pauses before a replay answer, and none by default', async () => {
    vi.useFakeTimers();
    try {
      const agent = createAgent({ transport: null, runChecks: noChecks, proposeFixes: () => [], log: quiet, replayDelayMs: { draft: 900, edit: 500 } });
      let drafted = false;
      const draft = agent.draftDesign('A lab', ['a', 'b']).then(() => (drafted = true));
      await vi.advanceTimersByTimeAsync(899);
      expect(drafted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await draft;
      expect(drafted).toBe(true);

      let edited = false;
      const edit = agent.editDesign(fixtureFor('hands-on-training'), 'move the logo to the top left').then(() => (edited = true));
      await vi.advanceTimersByTimeAsync(499);
      expect(edited).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await edit;
      expect(edited).toBe(true);
    } finally {
      vi.useRealTimers();
    }
    const fast = await agentWith(null).editDesign(fixtureFor('hands-on-training'), 'move the logo to the top left');
    expect(fast.design.brand.logoCorner).toBe('tl');
  });
});

describe('live path refuses scanning a person', () => {
  const volunteerWire = () =>
    wire((w) => {
      w.notes = [];
      const mode = w.modes.find((m) => m.label === 'Scanning')!;
      mode.label = 'Volunteer scanning';
    });

  it('declines a chat request to scan a volunteer without using the model reply', async () => {
    const transport = vi.fn(async () => ({ message: 'Volunteer scanning is on.', design: volunteerWire() }));
    const current = fixtureFor('hands-on-training');
    const live = await agentWith(transport).editDesign(current, 'can we scan a volunteer in the session?');
    const replay = await agentWith(null).editDesign(current, 'can we scan a volunteer in the session?');
    expect(transport).not.toHaveBeenCalled();
    expect(live).toEqual(replay);
    expect(live.design).toEqual(current);
    expect(live.message).toMatch(/practice model only/);
  });

  it('declines a live edit whose model reply adds a volunteer the request never asked for', async () => {
    const current = fixtureFor('hands-on-training');
    const out = await agentWith(async () => ({ message: 'Done.', design: volunteerWire() })).editDesign(current, 'tidy up the Modes');
    expect(out.design).toEqual(current);
    expect(out.message).toMatch(/privacy officer/);
  });

  it('drops a live draft that adds a volunteer and keeps the privacy note', async () => {
    const transport: Transport = async () => ({ questions: [], message: 'Volunteers welcome.', design: volunteerWire() });
    const turn = await agentWith(transport).draftDesign('We scan a volunteer on Fridays', ['a', 'b']);
    if (isQuestions(turn)) throw new Error('expected a Design');
    expect(turn.design.modes.map((m) => m.label)).not.toContain('Volunteer scanning');
    expect(turn.design.notes.join(' ')).toMatch(/privacy officer/);
    expect(turn.message).toMatch(/privacy officer/);
  });

  it('adds the privacy sentence to a live draft message that leaves it out', async () => {
    const transport: Transport = async () => ({ questions: [], message: 'Here it is.', design: wire((w) => (w.notes = [])) });
    const turn = await agentWith(transport).draftDesign('Sometimes we scan a patient.', ['a', 'b']);
    if (isQuestions(turn)) throw new Error('expected a Design');
    expect(turn.message).toMatch(/^Here it is\. .*privacy officer/);
    expect(turn.design.notes.join(' ')).toMatch(/privacy officer/);
  });
});

describe('live layout guard', () => {
  /** The ultrasound template squeezed to 22 by 16 ft, with everything left where it was. */
  const squeezed = () =>
    wire((w) => {
      w.room.widthFt = 22;
      w.room.depthFt = 16;
    });
  /** The same room laid out again: Camera A on the new rear wall, the door inside. */
  const laidOut = () =>
    wire((w) => {
      w.room.widthFt = 22;
      w.room.depthFt = 16;
      w.cameras[0].xFt = 11;
      w.cameras[0].yFt = 16;
      w.room.keepOut[0].xFt = 17;
    });

  it('sends things outside the room to the one repair pass and uses the repaired Design', async () => {
    const sent: AgentRequest[] = [];
    const transport: Transport = async (req) => {
      sent.push(req);
      return req.kind === 'draft' ? { questions: [], message: 'Draft.', design: squeezed() } : { message: 'Fixed.', design: laidOut() };
    };
    const turn = await agentWith(transport).draftDesign('A 22 by 16 foot lab', ['a', 'b']);
    expect(sent.map((r) => r.kind)).toEqual(['draft', 'repair']);
    const errors = sent[1].kind === 'repair' ? sent[1].errors.join('\n') : '';
    expect(errors).toMatch(/Camera A is at \(13, 20, 9\), outside the 22 by 16 ft room/);
    expect(errors).toMatch(/Keep-out area Corridor door/);
    if (isQuestions(turn)) throw new Error('expected a Design');
    expect(turn.design.cameras[0]).toMatchObject({ xFt: 11, yFt: 16 });
  });

  it('keeps a Design whose repair leaves only layout problems, with no second pass', async () => {
    const transport = vi.fn(async (req: AgentRequest) =>
      req.kind === 'draft' ? { questions: [], message: 'Draft.', design: squeezed() } : { message: 'Fixed?', design: squeezed() },
    );
    const turn = await agentWith(transport).draftDesign('A 22 by 16 foot lab', ['a', 'b']);
    expect(transport).toHaveBeenCalledTimes(2);
    if (isQuestions(turn)) throw new Error('expected a Design');
    expect(turn.design.room.widthFt).toBe(22);
  });

  it('gives back the Design as it was when a layout repair breaks references or fails', async () => {
    const broken = squeezed();
    broken.scenes[1].tiles[2].sourceId = 'src-missing';
    for (const repair of [async () => ({ message: 'Oops.', design: broken }), async () => { throw new Error('offline'); }]) {
      const transport: Transport = async (req) => (req.kind === 'draft' ? { questions: [], message: 'Draft.', design: squeezed() } : repair());
      const turn = await agentWith(transport).draftDesign('A 22 by 16 foot lab', ['a', 'b']);
      if (isQuestions(turn)) throw new Error('expected a Design');
      expect(turn.design.room.widthFt).toBe(22);
      expect(turn.design.scenes[1].tiles[2].sourceId).not.toBe('src-missing');
    }
  });

  it('flags a resized room whose targets kept the template places', async () => {
    const sent: AgentRequest[] = [];
    const big = toWire(fixtureFor('classroom'));
    big.room.widthFt = 120;
    big.room.depthFt = 95;
    big.cameras = big.cameras.map((c) => ({ ...c, xFt: c.xFt === 30 ? 120 : c.xFt, yFt: c.yFt === 24 ? 95 : c.yFt }));
    const transport: Transport = async (req) => {
      sent.push(req);
      return req.kind === 'draft' ? { questions: [], message: 'Draft.', design: big } : { message: 'Fixed.', design: big };
    };
    await agentWith(transport).draftDesign('A 120 by 95 foot theatre', ['a'], 'classroom');
    expect(sent[1]?.kind === 'repair' && sent[1].errors.join(' ')).toMatch(/kept the template's x and y/);
  });

  it('does not report layout problems an edit did not make, such as a camera a fix put on a stand', async () => {
    const current = fixtureFor('hands-on-training');
    current.cameras.push({ id: 'cam-c', label: 'Camera C', model: 'CR-N300', xFt: 13, yFt: 12, zFt: 4, framings: [] });
    const onStand = toWire(current);
    const transport = vi.fn(async () => ({ message: 'Moved the logo.', design: { ...onStand, brand: { ...onStand.brand, logoCorner: 'tl' as const } } }));
    const out = await agentWith(transport).editDesign(current, 'logo top left');
    expect(transport).toHaveBeenCalledTimes(1);
    expect(out.design.brand.logoCorner).toBe('tl');
  });

  it('reports a camera an edit put away from every wall', async () => {
    const sent: AgentRequest[] = [];
    const current = fixtureFor('hands-on-training');
    const moved = wire((w) => (w.cameras[1] = { ...w.cameras[1], xFt: 6, zFt: 5 }));
    await agentWith(async (req) => {
      sent.push(req);
      return { message: 'Moved Camera B.', design: moved };
    }).editDesign(current, 'move camera B a bit');
    expect(sent.map((r) => r.kind)).toEqual(['edit', 'repair']);
    expect(sent[1].kind === 'repair' && sent[1].errors.join(' ')).toMatch(/Camera B is at \(6, 8, 5\), 5 ft from the nearest wall/);
  });
});

describe('live replies to the customer', () => {
  it('treats a null edit design as unchanged, with one short call', async () => {
    const current = fixtureFor('hands-on-training');
    const transport = vi.fn(async () => ({ message: 'The rear camera (cam-a) covers the whiteboard at 2.9x.', design: null }));
    const out = await agentWith(transport).editDesign(current, 'Which camera covers the whiteboard?');
    expect(transport).toHaveBeenCalledTimes(1);
    expect(out.design).toBe(current);
    expect(out.message).toBe('The rear camera covers the whiteboard at 2.9x.');
  });

  it('strips ids from a draft message and from questions', async () => {
    let n = 0;
    const agent = agentWith(async () =>
      n++ === 0
        ? { questions: ['Should cam-b frame the hand?'], message: '', design: null }
        : { questions: [], message: 'Camera A (cam-a) frames the room.', design: wire() },
    );
    expect(await agent.draftDesign('A lab', [])).toEqual({ questions: ['Should Camera B frame the hand?'] });
    const turn = await agent.draftDesign('A lab', ['yes']);
    expect(!isQuestions(turn) && turn.message).toBe('Camera A frames the room.');
  });
});

describe('privacy wording by room', () => {
  it('keeps the ultrasound sentence word for word in a scanning lab', async () => {
    const transport: Transport = async () => ({ questions: [], message: 'Here it is.', design: wire((w) => (w.notes = [])) });
    const turn = await agentWith(transport).draftDesign('Sometimes we scan a volunteer.', ['a', 'b']);
    expect(!isQuestions(turn) && turn.message).toBe('Here it is. It covers the practice model only. Scanning a volunteer or patient needs your privacy officer first.');
    expect(!isQuestions(turn) && turn.design.notes[0]).toBe('This Design covers the practice model only. Scanning a person needs your privacy officer first.');
  });

  it('uses a neutral sentence in a design review or a workshop that scans nothing', async () => {
    const review = toWire(fixtureFor('design-review'));
    review.notes = [];
    const turn = await agentWith(async () => ({ questions: [], message: 'Here it is.', design: review })).draftDesign(
      'We film a live volunteer rider gripping the handlebar.',
      ['a'],
      'design-review',
    );
    if (isQuestions(turn)) throw new Error('expected a Design');
    expect(turn.message).toBe('Here it is. Showing or recording a real person this way needs your privacy officer first, so it is not in the Design.');
    expect(turn.message + turn.design.notes.join(' ')).not.toMatch(/practice model|patient/);
    expect(turn.design.notes.join(' ')).toMatch(/privacy officer/);

    const workshop = fixtureFor('hands-on-training');
    workshop.sources = workshop.sources.map((s) => ({ ...s, label: s.label.replace(/probe|scan/gi, 'Bench') }));
    workshop.room.targets = workshop.room.targets.map((t) => ({ ...t, label: t.label.replace(/probe|scan/gi, 'Bench') }));
    workshop.modes = workshop.modes.map((m) => ({ ...m, label: m.label.replace(/scanning/i, 'Build') }));
    const out = await agentWith(null).editDesign(workshop, 'Add a mode for a volunteer on the workbench.');
    expect(out.design).toBe(workshop);
    expect(out.message).toBe('Showing or recording a real person this way needs your privacy officer first, so it is not in the Design. Nothing changed.');
  });
});
