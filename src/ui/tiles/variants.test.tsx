import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { FIXTURES } from '../../fixtures';
import { SimTile } from './SimTile';
import { SlidesArt } from './art/Slides';
import { artFor, boardNotesFromDesign, deckFromDesign, instrumentFor, mockupViewFor, slideDeckFor, subjectOf } from './variants';

const slidesOf = (template: keyof typeof FIXTURES) => FIXTURES[template].sources.find((s) => s.art === 'slides');

describe('what a room is about', () => {
  it('gives each ready room its own subject', () => {
    expect(subjectOf(FIXTURES['hands-on-training'])).toBe('ultrasound');
    expect(subjectOf(FIXTURES.classroom)).toBe('chemistry');
    expect(subjectOf(FIXTURES['design-review'])).toBe('pump');
  });

  it('calls any other room neutral, whatever template it started from', () => {
    const lab = {
      template: 'hands-on-training',
      room: { targets: [{ label: 'Whiteboard' }, { label: 'Hands on the circuit board' }, { label: 'Oscilloscope' }] },
      sources: [
        { label: 'Whiteboard', art: 'whiteboard' as const },
        { label: 'Hands on the circuit board', art: 'bench-hands' as const },
        { label: 'Slides', art: 'slides' as const },
      ],
      modes: [{ label: 'At the whiteboard' }, { label: 'Working at the bench' }],
    };
    expect(subjectOf(lab as never)).toBe('neutral');
    expect(deckFromDesign(lab as never)).toBe('neutral');
  });
});

describe('fresh rooms never borrow a ready room\'s pictures', () => {
  const room = (targets: string[], sources: [string, string][], modes: string[]) =>
    ({ room: { targets: targets.map((label) => ({ label })) }, sources: sources.map(([label, art]) => ({ label, art })), modes: modes.map((label) => ({ label })) }) as never;

  it.each([
    ['a welding shop', room(['Welding booth', 'Torch hand', 'Whiteboard'], [['Torch hand', 'probe-hand'], ['Booth wide', 'room'], ['Whiteboard', 'whiteboard']], ['Safety talk', 'At the booth'])],
    ['an electronics lab that names a probe', room(['Oscilloscope probe', 'Circuit board'], [['Oscilloscope screen', 'scan'], ['Hands on the board', 'bench-hands']], ['Working at the bench'])],
    ['a dental lab with one scanner screen', room(['Scanner screen', 'Model on the bench'], [['Scanner screen', 'scan'], ['Bench', 'bench']], ['Scanning the model'])],
    ['a science lab with a bench', room(['Lab bench', 'Microscope'], [['Lab bench', 'bench'], ['Board', 'blackboard'], ['Lecturer', 'lecturer']], ['Lecture', 'Lab work'])],
    ['a kitchen class', room(['Stove', 'Chopping board', 'Phone stand'], [['Hands at the board', 'bench-hands'], ['Stove', 'bench']], ['Demonstration at the stove'])],
    ['a design review of a chair', room(['Chair prototype', 'Wall charts'], [['Chair prototype', 'mockup'], ['3D model', 'model-3d'], ['Wall charts', 'chart']], ['Walkthrough'])],
  ])('%s is neutral', (_name, design) => {
    expect(subjectOf(design)).toBe('neutral');
    expect(deckFromDesign(design)).toBe('neutral');
    expect(boardNotesFromDesign(design)).toBe('neutral');
  });

  it('draws hands and a device screen where the model picked an ultrasound drawing', () => {
    expect(artFor('probe-hand', 'neutral')).toBe('bench-hands');
    expect(artFor('scan', 'neutral')).toBe('instrument');
    expect(artFor('room', 'neutral')).toBe('room');
    expect(artFor('probe-hand', 'ultrasound')).toBe('probe-hand');
    expect(artFor('scan')).toBe('scan');
  });

  it('keeps the ultrasound room an ultrasound room after a View is renamed', () => {
    const d = structuredClone(FIXTURES['hands-on-training']);
    for (const s of d.sources) s.label = `View of ${s.id}`;
    for (const m of d.modes) m.label = 'Part';
    expect(subjectOf(d)).toBe('ultrasound');
  });
});

describe('slide deck choice', () => {
  it('uses the label or asset id when they name a subject', () => {
    expect(slideDeckFor({ label: 'Titration slides' })).toBe('chemistry');
    expect(slideDeckFor({ label: 'Slides', assetId: 'asset-ultrasound-deck' })).toBe('probe');
    expect(slideDeckFor({ label: 'Pump review deck' })).toBe('design-review');
  });

  it('falls back to the Design hint, then to the neutral agenda', () => {
    expect(slideDeckFor({ label: 'Slides', assetId: 'asset-slides' }, 'chemistry')).toBe('chemistry');
    expect(slideDeckFor({ label: 'Slides', assetId: 'asset-slides' })).toBe('neutral');
    expect(slideDeckFor({ label: 'Slides' }, 'anything else')).toBe('neutral');
  });

  it('maps each Design to its own deck', () => {
    expect(deckFromDesign(FIXTURES['hands-on-training'])).toBe('probe');
    expect(deckFromDesign(FIXTURES.classroom)).toBe('chemistry');
    expect(deckFromDesign(FIXTURES['design-review'])).toBe('design-review');
    // The labels in the Design decide, not the template.
    const { template: _t, ...noTemplate } = FIXTURES.classroom;
    expect(deckFromDesign(noTemplate)).toBe('chemistry');
  });

  it('draws the chosen deck: chemistry for the classroom, probe grips for the ultrasound lab', () => {
    // Server rendering always sees the store's first Design, so pass the hint the store would give.
    const ids = (n: string) => `t-${n}`;
    const draw = (template: keyof typeof FIXTURES) =>
      renderToString(
        <svg>
          <SlidesArt id={ids} animated={false} source={slidesOf(template)!} deckHint={deckFromDesign(FIXTURES[template])} />
        </svg>,
      );
    expect(draw('classroom')).toContain('Titration steps');
    expect(draw('classroom')).not.toContain('Three probe grips');
    expect(draw('hands-on-training')).toContain('Three probe grips');
  });
});

describe('close-up and instrument choice', () => {
  it('frames the seal and the connector as their own close-ups', () => {
    const views = FIXTURES['design-review'].sources.filter((s) => s.art === 'mockup').map(mockupViewFor);
    expect(views.sort()).toEqual(['connector', 'seal', 'whole']);
  });

  it('draws a pH meter for the classroom meter and a scope otherwise', () => {
    const meter = FIXTURES.classroom.sources.find((s) => s.art === 'instrument')!;
    expect(instrumentFor(meter)).toBe('ph-meter');
    expect(instrumentFor({ label: 'Bench scope' })).toBe('scope');
  });

  it('marks a blurry tile so the frame does not blur it a second time', () => {
    const src = FIXTURES.classroom.sources[0];
    expect(renderToString(<SimTile source={src} blurry />)).toContain('sim-tile--blurry');
    expect(renderToString(<SimTile source={src} />)).not.toContain('sim-tile--blurry');
  });
});
