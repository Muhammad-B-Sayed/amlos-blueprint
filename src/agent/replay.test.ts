import { describe, expect, it } from 'vitest';
import { isQuestions, type CheckResult, type Design, type Fix } from '../contract';
import { fixtureFor } from '../fixtures';
import { NEEDS_LIVE, replayDraft, replayEdit, type EditDeps } from './replay';
import { fixtureFor as fx } from '../fixtures';

const base = () => fixtureFor('hands-on-training');
const label = (d: Design, id: string) => d.sources.find((s) => s.id === id)?.label;
const mode = (d: Design, l: string) => d.modes.find((m) => m.label === l)!;
const scene = (d: Design, l: string) => d.scenes.find((s) => s.id === mode(d, l).sceneId)!;

// Fixed Checks and fixes, so these tests do not depend on task B2.
const failed: CheckResult = { checkId: 'crop-sharpness', status: 'fail', subjectId: 'src-probe-hand', message: 'x', numbers: {} };
const zoomFix: Fix = {
  id: 'fix-zoom-b-hand',
  label: 'Zoom Camera B on the hand',
  cost: 'none',
  apply: (d) => ({ ...structuredClone(d), notes: [...d.notes, 'zoomed'] }),
};
const deps: EditDeps = { runChecks: () => [failed], proposeFixes: () => [zoomFix, { ...zoomFix, id: 'other', label: 'Add an overhead camera' }] };

describe('replay draft', () => {
  it('asks two questions, then drafts the ultrasound fixture', () => {
    const first = replayDraft('A lab with a bed and two cameras.', [], 'hands-on-training');
    expect(isQuestions(first) && first.questions.length).toBe(2);
    const second = replayDraft('A lab with a bed and two cameras.', ['practice model', 'arrange'], 'hands-on-training');
    if (isQuestions(second)) throw new Error('expected a Design');
    expect(second.design).toEqual(fixtureFor('hands-on-training'));
    const hand = second.design.sources.find((s) => s.id === 'src-probe-hand')!;
    expect(hand.cameraId).toBe('cam-a');
  });

  it('declines scanning a person when the description mentions a volunteer or patient', () => {
    for (const text of ['Sometimes we scan a volunteer.', 'Trainees practise on patients later.']) {
      const turn = replayDraft(text, ['a', 'b']);
      if (isQuestions(turn)) throw new Error('expected a Design');
      expect(turn.message).toMatch(/practice model only/);
      expect(turn.message).toMatch(/privacy officer/);
      expect(turn.design.notes.join(' ')).toMatch(/privacy officer/);
    }
    const plain = replayDraft('Just the practice model.', ['a', 'b']);
    if (isQuestions(plain)) throw new Error('expected a Design');
    expect(plain.message).not.toMatch(/privacy officer/);
  });

  it.each(['classroom', 'design-review'] as const)('drafts the %s fixture', (t) => {
    const turn = replayDraft('Anything', ['yes'], t);
    if (isQuestions(turn)) throw new Error('expected a Design');
    expect(turn.design).toEqual(fixtureFor(t));
  });
});

describe('replay edits', () => {
  it('moves the logo to the bottom left', () => {
    const { design, message } = replayEdit(base(), 'move the logo to the bottom left', deps);
    expect(design.brand.logoCorner).toBe('bl');
    expect(message).toBe('Moved the logo to the bottom left corner.');
  });

  it('adds the slides to Scanning without going over four tiles', () => {
    const { design, message } = replayEdit(base(), 'add the slides to Scanning', deps);
    const tiles = scene(design, 'Scanning').tiles;
    expect(tiles.length).toBeLessThanOrEqual(4);
    expect(tiles.map((t) => label(design, t.sourceId))).toContain('Slides');
    expect(tiles.filter((t) => t.pinned).map((t) => label(design, t.sourceId))).toEqual(['Probe hand', 'Scan image']);
    expect(mode(design, 'Scanning').offeredSourceIds.map((id) => label(design, id))).toContain('Whiteboard');
    expect(message).toMatch(/Slides/);
  });

  it('lets trainees only choose in Scanning and keeps Briefing Locked', () => {
    const { design, message } = replayEdit(base(), 'let trainees only choose, not arrange', deps);
    expect(mode(design, 'Scanning').permission['role-trainee']).toBe('choose');
    expect(mode(design, 'Briefing').permission['role-trainee']).toBe('locked');
    expect(message).toBe('Trainees can now choose Views but not arrange them in Scanning.');
  });

  it('drops the whiteboard from Briefing', () => {
    const { design, message } = replayEdit(base(), 'drop the whiteboard from Briefing', deps);
    expect(scene(design, 'Briefing').tiles.map((t) => label(design, t.sourceId))).toEqual(['Trainer', 'Slides']);
    expect(scene(design, 'Scanning').tiles.map((t) => label(design, t.sourceId))).toContain('Whiteboard');
    expect(message).toBe('Removed Whiteboard from Briefing. It now shows Trainer and Slides.');
  });

  it('makes the writing 2 inches tall', () => {
    const { design } = replayEdit(base(), 'make the writing bigger: 2 inch letters', deps);
    expect(design.room.targets.find((t) => t.kind === 'board')!.textHeightIn).toBe(2);
  });

  it('runs the whole chat script in a row', () => {
    let d = base();
    for (const req of [
      'move the logo to the bottom left',
      'add the slides to Scanning',
      'let trainees only choose, not arrange',
      'drop the whiteboard from Briefing',
      'make the writing bigger: 2 inch letters',
    ]) {
      const next = replayEdit(d, req, deps);
      expect(next.design, req).not.toEqual(d);
      d = next.design;
    }
  });

  it('applies a fix the request names', () => {
    const { design } = replayEdit(base(), 'Zoom camera B on the hand', deps);
    expect(design.notes).toContain('zoomed');
  });

  it('declines a chat request to scan a volunteer and notes the limit', () => {
    const out = replayEdit(base(), 'Can we scan a volunteer in Scanning?', deps);
    expect(out.message).toMatch(/practice model only/);
    expect(out.message).toMatch(/privacy officer/);
    expect(out.design.notes.join(' ')).toMatch(/practice model only/);
    expect(out.design.scenes).toEqual(base().scenes);
  });

  it('answers honestly when a request needs the live assistant', () => {
    const d = base();
    const out = replayEdit(d, 'add a third camera above the door', deps);
    expect(out.design).toBe(d);
    expect(out.message).toBe(NEEDS_LIVE);
  });

  it.each([
    'swap the room tile for slides',
    'Swap the Room view for the slides',
    'replace the room tile with slides',
    'put the slides in place of the room tile',
    'show slides instead of the room view in Scanning',
    'swap slides in for the room',
  ])('swaps a tile by name: %s', (req) => {
    const { design, message } = replayEdit(base(), req, deps);
    const tiles = scene(design, 'Scanning').tiles;
    expect(tiles.map((t) => label(design, t.sourceId))).toEqual(['Probe hand', 'Scan image', 'Slides', 'Whiteboard']);
    expect(tiles[2].pinned).toBe(false);
    expect(scene(design, 'Briefing').tiles).toEqual(scene(base(), 'Briefing').tiles);
    expect(message).toBe('The Room tile now shows Slides in Scanning.');
  });

  it('swaps using a short name such as "hand" or "board"', () => {
    const { design } = replayEdit(base(), 'swap the board tile for the trainer in Scanning', deps);
    expect(scene(design, 'Scanning').tiles.map((t) => label(design, t.sourceId))).toContain('Trainer');
    expect(scene(design, 'Scanning').tiles.map((t) => label(design, t.sourceId))).not.toContain('Whiteboard');
  });

  it('does not put the same Source on screen twice when swapping', () => {
    const d = base();
    const out = replayEdit(d, 'swap the whiteboard for slides in Briefing', deps);
    expect(out.design).toBe(d);
    expect(out.message).toMatch(/Nothing changed/);
  });

  it.each([
    ['pin the room tile in Scanning', true],
    ['Pin the room view', true],
  ])('pins a tile: %s', (req, pinned) => {
    const { design, message } = replayEdit(base(), req, deps);
    const room = scene(design, 'Scanning').tiles.find((t) => label(design, t.sourceId) === 'Room')!;
    expect(room.pinned).toBe(pinned);
    expect(message).toMatch(/Room is now a Pinned tile/);
  });

  it('unpins a tile', () => {
    const { design, message } = replayEdit(base(), 'unpin the scan image in Scanning', deps);
    const scan = scene(design, 'Scanning').tiles.find((t) => label(design, t.sourceId) === 'Scan image')!;
    expect(scan.pinned).toBe(false);
    expect(message).toMatch(/no longer Pinned/);
  });

  it.each([
    'rename Scanning to Practice',
    'Rename the Scanning mode to Practice.',
    "change Scanning's name to Practice",
    'call the Scanning mode Practice',
    'change the name of Scanning to "practice"',
  ])('renames a Mode: %s', (req) => {
    const { design, message } = replayEdit(base(), req, deps);
    expect(design.modes.map((m) => m.label)).toEqual(['Briefing', 'Practice']);
    expect(message).toBe('Renamed the Scanning Mode to Practice.');
  });

  it.each([
    ['put the logo in the lower left corner', 'bl'],
    ['logo: left bottom please', 'bl'],
    ['move logo to top-right', 'tr'],
  ] as const)('moves the logo with other wording: %s', (req, corner) => {
    expect(replayEdit(base(), req, deps).design.brand.logoCorner).toBe(corner);
  });

  it.each([
    'students should only pick views, not arrange them',
    'in Scanning, trainees can choose but cannot move tiles',
    'let the trainee pick views but not arrange them',
  ])('reads Permission requests with other wording: %s', (req) => {
    const { design } = replayEdit(base(), req, deps);
    expect(mode(design, 'Scanning').permission['role-trainee']).toBe('choose');
  });

  it.each(['take the whiteboard out of Briefing', 'remove the board view from Briefing'])('drops with other wording: %s', (req) => {
    const { design } = replayEdit(base(), req, deps);
    expect(scene(design, 'Briefing').tiles.map((t) => label(design, t.sourceId))).toEqual(['Trainer', 'Slides']);
  });

  it('reads letter sizes written as words', () => {
    expect(replayEdit(base(), 'plan the board letters at two inches', deps).design.room.targets.find((t) => t.kind === 'board')!.textHeightIn).toBe(2);
  });

  it.each(['classroom', 'design-review'] as const)('swaps, pins and renames in the %s Design', (t) => {
    let d = fixtureFor(t);
    const [m] = d.modes;
    const sc = d.scenes.find((s) => s.id === m.sceneId)!;
    const free = sc.tiles.find((x) => !x.pinned)!;
    const from = d.sources.find((s) => s.id === free.sourceId)!;
    const to = d.sources.find((s) => !sc.tiles.some((x) => x.sourceId === s.id))!;
    d = replayEdit(d, `swap the ${from.label.toLowerCase()} tile for ${to.label.toLowerCase()} in ${m.label}`, deps).design;
    expect(d.scenes.find((s) => s.id === m.sceneId)!.tiles.some((x) => x.sourceId === to.id)).toBe(true);
    d = replayEdit(d, `pin the ${to.label} tile in ${m.label}`, deps).design;
    expect(d.scenes.find((s) => s.id === m.sceneId)!.tiles.find((x) => x.sourceId === to.id)!.pinned).toBe(true);
    d = replayEdit(d, `rename ${m.label} to Intro`, deps).design;
    expect(d.modes[0].label).toBe('Intro');
  });
});

describe('replay follows the stated direction and refuses what was not asked', () => {
  it.each([
    ['Replace Slides with Room in Scanning'],
    ['swap slides for room in Scanning'],
  ])('does not reverse a swap whose first Source is not on screen: %s', (req) => {
    const d = base();
    const out = replayEdit(d, req, deps);
    expect(out.design).toBe(d);
    expect(out.message).toMatch(/No tile shows Slides/);
  });

  it.each([
    'replace Room with Slides in Scanning',
    'swap Room for Slides in Scanning',
    'change the room tile to slides',
    'switch the room tile to slides',
  ])('removes the first Source and shows the second: %s', (req) => {
    const { design, message } = replayEdit(base(), req, deps);
    expect(scene(design, 'Scanning').tiles.map((t) => label(design, t.sourceId))).toEqual(['Probe hand', 'Scan image', 'Slides', 'Whiteboard']);
    expect(message).toBe('The Room tile now shows Slides in Scanning.');
  });

  it('swaps both ways for "swap A and B" only by what is on screen', () => {
    const { design } = replayEdit(base(), 'swap slides and room in Scanning', deps);
    expect(scene(design, 'Scanning').tiles.map((t) => label(design, t.sourceId))).toContain('Slides');
  });

  it.each([
    'Do not unpin the probe hand in Scanning',
    "don't move the logo to the top left",
    'Never swap the room tile for slides',
    'please do not rename Scanning to Practice',
    "Don't add the slides to Scanning",
  ])('leaves the Design alone for a negated request: %s', (req) => {
    const d = base();
    const out = replayEdit(d, req, deps);
    expect(out.design).toBe(d);
    expect(out.message).toMatch(/Nothing changed/);
  });

  it.each([
    'What is the name of the Scanning mode again?',
    'Which tiles are pinned in Scanning?',
    'Is the logo in the bottom left?',
    'Where does the slides tile show?',
  ])('answers a question without changing the Design: %s', (req) => {
    const d = base();
    const out = replayEdit(d, req, deps);
    expect(out.design).toBe(d);
    expect(out.message).toMatch(/Nothing changed/);
  });

  it('still takes a polite request phrased as a question', () => {
    expect(replayEdit(base(), 'Could you move the logo to the bottom left?', deps).design.brand.logoCorner).toBe('bl');
  });

  it('leaves unmatched wording alone', () => {
    const d = base();
    expect(replayEdit(d, 'the name is fine again', deps).design).toBe(d);
  });
});

describe('replay draft uses the answers it asks for', () => {
  const desc = 'A lab with a bed and two cameras.';
  const draft = (t: Parameters<typeof replayDraft>[2], answers: string[]) => {
    const turn = replayDraft(desc, answers, t);
    if (isQuestions(turn)) throw new Error('expected a Design');
    return turn.design;
  };

  it.each([
    ['They can only watch.', 'locked'],
    ['Only watch.', 'locked'],
    ['No, they just watch', 'locked'],
    ['They can arrange their own screen.', 'arrange'],
    ['Yes', 'arrange'],
    ['Not sure', 'arrange'],
  ])('maps the ultrasound screen answer "%s" to %s in Scanning', (answer, level) => {
    const d = draft('hands-on-training', ['A practice model only.', answer]);
    expect(mode(d, 'Scanning').permission['role-trainee']).toBe(level);
    expect(mode(d, 'Briefing').permission['role-trainee']).toBe('locked');
  });

  it.each([
    ['No, they only watch.', 'locked'],
    ['Yes', 'choose'],
    ['They may arrange them too.', 'arrange'],
    ['hmm', 'choose'],
  ])('maps the classroom answer "%s" to %s in Lab', (answer, level) => {
    const d = draft('classroom', [answer]);
    expect(d.modes.find((m) => m.label === 'Lab')!.permission['role-student']).toBe(level);
  });

  it.each([
    ['choose in lab, locked in lecture', 'choose', 'locked'],
    ['Locked in Lecture, but in the Lab they can arrange.', 'arrange', 'locked'],
    ['Students choose in the lab and are locked in lecture', 'choose', 'locked'],
    ['In lab they pick but cannot arrange. In lecture they only watch.', 'choose', 'locked'],
    ['They can choose in lecture too, and arrange in lab', 'arrange', 'choose'],
  ])('reads a classroom answer that names Modes, Mode by Mode: "%s"', (answer, lab, lecture) => {
    const d = draft('classroom', [answer]);
    expect(d.modes.find((m) => m.label === 'Lab')!.permission['role-student']).toBe(lab);
    expect(d.modes.find((m) => m.label === 'Lecture')!.permission['role-student']).toBe(lecture);
  });

  it('gives the supplier what the engineers have when they should not see fewer Views', () => {
    const d = draft('design-review', ['No, the same as our engineers.']);
    for (const m of d.modes) expect(m.permission['role-supplier']).toBe(m.permission['role-engineer']);
    expect(d.notes.join(' ')).not.toMatch(/supplier is Locked/);
    expect(draft('design-review', ['Yes'])).toEqual(fx('design-review'));
  });

  it('keeps the scripted walk exactly as the fixture', async () => {
    const { EXAMPLE_DESCRIPTION } = await import('../screens/start/logic');
    const turn = replayDraft(EXAMPLE_DESCRIPTION, ['A practice model only.', 'They can arrange their own screen.'], 'hands-on-training');
    if (isQuestions(turn)) throw new Error('expected a Design');
    expect(turn.design).toEqual(fx('hands-on-training'));
    expect(turn.message).toBe(
      'Here is a first Design. It covers the practice model only. Scanning a volunteer or patient needs your privacy officer first.',
    );
    const declined = replayEdit(turn.design, 'can we scan a volunteer in the session?', deps);
    expect(declined.design).toBe(turn.design);
    expect(declined.message).toBe('This Design covers the practice model only. Scanning a person needs your privacy officer first. I have not added it.');
  });

  it('declines showing a person in a classroom with the neutral sentence', () => {
    const d = fx('classroom');
    const out = replayEdit(d, 'show a volunteer from the audience', deps);
    expect(out.design).toBe(d);
    expect(out.message).toBe('Showing or recording a real person this way needs your privacy officer first, so it is not in the Design. Nothing changed.');
  });
});
