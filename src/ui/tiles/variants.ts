import type { ArtKey, Design, Source } from '../../contract';

/** Which slide deck a slides Source shows. `neutral` is a plain session agenda that fits any room. */
export type SlideDeck = 'probe' | 'chemistry' | 'design-review' | 'neutral';

const DECK_WORDS: [SlideDeck, RegExp][] = [
  ['probe', /probe|ultrasound|sonograph|scan/],
  ['chemistry', /chem|titrat|\bph\b|acid/],
  ['design-review', /design|review|pump|prototype|\bcad\b|\brev\b/],
];

function deckFromText(text: string): SlideDeck | null {
  const t = text.toLowerCase().replace(/[-_]/g, ' ');
  for (const [deck, re] of DECK_WORDS) if (re.test(t)) return deck;
  return null;
}

/**
 * What a room is about, read from its own labels and drawings. The three ready rooms each have a
 * subject with its own pictures. Any other room is `neutral` and gets plain stock pictures.
 */
export type Subject = 'ultrasound' | 'chemistry' | 'pump' | 'neutral';

const SUBJECT_WORDS: [Subject, RegExp][] = [
  ['ultrasound', /ultrasound|sonograph/],
  ['chemistry', /chem|titrat|\bph\b|\bacid|burette|reagent/],
  ['pump', /\bpump|impeller/],
];

type Labelled = { label: string };

export function subjectOf(design: Pick<Design, 'sources'> & { room?: { targets: Labelled[] }; modes?: Labelled[] }): Subject {
  // The ready ultrasound room shows both the probe hand and the scan. One of them alone can be a
  // model's pick for some other room's hand or screen, so it does not make the room an ultrasound lab.
  const arts = new Set(design.sources.map((s) => s.art));
  if (arts.has('probe-hand') && arts.has('scan')) return 'ultrasound';
  const text = [...(design.room?.targets ?? []), ...design.sources, ...(design.modes ?? [])]
    .map((x) => x.label)
    .join(' ')
    .toLowerCase()
    .replace(/[-_]/g, ' ');
  for (const [subject, re] of SUBJECT_WORDS) if (re.test(text)) return subject;
  return 'neutral';
}

const SUBJECT_DECK: Record<Subject, SlideDeck> = { ultrasound: 'probe', chemistry: 'chemistry', pump: 'design-review', neutral: 'neutral' };

/** The deck a Design's slides belong to. Used only when the slides Source's own label and asset id say nothing. */
export function deckFromDesign(design: Parameters<typeof subjectOf>[0]): SlideDeck {
  return SUBJECT_DECK[subjectOf(design)];
}

/** What is written on the whiteboard drawing: the ultrasound lesson's notes only in the ultrasound room. */
export function boardNotesFromDesign(design: Parameters<typeof subjectOf>[0]): 'probe' | 'neutral' {
  return subjectOf(design) === 'ultrasound' ? 'probe' : 'neutral';
}

/**
 * The drawing a Source gets. In a room that is not one of the ready three, the two ultrasound
 * drawings stand for what they most likely mean there: a close-up of hands and a device's screen.
 */
export function artFor(art: ArtKey, subject?: Subject): ArtKey {
  if (subject !== 'neutral') return art;
  return art === 'probe-hand' ? 'bench-hands' : art === 'scan' ? 'instrument' : art;
}

/** Label first, then asset id, then the Design's hint, then the neutral agenda deck. */
export function slideDeckFor(source: Pick<Source, 'label' | 'assetId'>, hint?: string): SlideDeck {
  return (
    deckFromText(source.label) ??
    deckFromText(source.assetId ?? '') ??
    (hint === 'probe' || hint === 'chemistry' || hint === 'design-review' ? hint : 'neutral')
  );
}

/** Which part of the pump a mock-up camera frames. */
export type MockupView = 'whole' | 'seal' | 'connector';

export function mockupViewFor(source: Pick<Source, 'label' | 'targetId'>): MockupView {
  const t = `${source.label} ${source.targetId ?? ''}`.toLowerCase();
  if (/seal|shaft|gland/.test(t)) return 'seal';
  if (/connector|flange|port|coupling|fitting/.test(t)) return 'connector';
  return 'whole';
}

/** Which instrument a device or bench crop shows. */
export type InstrumentKind = 'ph-meter' | 'scope';

export function instrumentFor(source: Pick<Source, 'label' | 'targetId'>): InstrumentKind {
  const t = `${source.label} ${source.targetId ?? ''}`.toLowerCase().replace(/[-_]/g, ' ');
  return /\bph\b|acid|meter/.test(t) && !/scope/.test(t) ? 'ph-meter' : 'scope';
}
