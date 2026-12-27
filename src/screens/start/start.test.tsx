import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import StartScreen from './index';
import { EXAMPLE_DESCRIPTIONS, LOGO_MAX_BYTES, TEMPLATE_ORDER, designItHint, logoProblem, logoToUse, progressText } from './logic';

describe('start screen', () => {
  it('opens a conversation: the assistant asks, a large message box with Design it, and three room types', () => {
    const html = renderToString(<StartScreen />);
    expect(html).toContain('class="win"');
    expect(html).not.toContain('class="bar"');
    expect(html).toContain('What room are you setting up?');
    expect(html).not.toContain('st-sub');
    expect(html).toMatch(/<textarea[^>]*aria-label="Describe the room and the session"/);
    expect(html).toContain('Design it');
    for (const label of ['Hands-on training', 'Classroom', 'Design review']) expect(html).toContain(label);
    // Each room type is one button and nothing else: no extra links on the card.
    expect(html.match(/role="radio"/g)).toHaveLength(3);
    expect(html).not.toContain('example<');
    expect(html).not.toContain('st-link');
    expect(html).toContain('Add a logo');
    expect(html).toContain('aria-label="Logo file"');
    // Nothing is chosen yet, so Design it waits and says why.
    expect(html).toMatch(/<button[^>]*class="cta"[^>]*aria-disabled="true"/);
    expect(html).toContain('Describe the room, then pick a room type below.');
    expect(html).not.toContain('role="dialog"');
  });

  it('says what is missing before Design it can run', () => {
    expect(designItHint({ busy: false, template: true, text: false })).toBe('Describe the room to continue.');
    expect(designItHint({ busy: false, template: false, text: true })).toBe('Pick a room type below to continue.');
    expect(designItHint({ busy: false, template: true, text: true })).toBe('Ready.');
    expect(progressText('drafting', 2)).toContain('Drafting your Design from your answers');
    expect(progressText('drafting', 0)).toBe('Reading your description…');
  });
});

describe('logo check', () => {
  it('takes PNG, SVG and JPEG up to 300 KB', () => {
    expect(logoProblem({ type: 'image/png', size: 1000 })).toBeNull();
    expect(logoProblem({ type: 'image/svg+xml', size: LOGO_MAX_BYTES })).toBeNull();
    expect(logoProblem({ type: 'image/jpeg', size: 5 })).toBeNull();
    expect(logoProblem({ type: 'image/gif', size: 5 })).toMatch(/not a PNG, SVG or JPEG/);
    expect(logoProblem({ type: 'image/png', size: 400 * 1024 })).toMatch(/400 KB\. The limit is 300 KB/);
  });
});

describe('logo sent on from the start screen', () => {
  it("uses the Designer's file, else the template's sample, and nothing after Skip", () => {
    expect(logoToUse({ kind: 'file', dataUrl: 'data:mine' }, 'data:sample')).toBe('data:mine');
    expect(logoToUse({ kind: 'none' }, 'data:sample')).toBe('data:sample');
    expect(logoToUse({ kind: 'none' }, null)).toBeNull();
    expect(logoToUse({ kind: 'skipped' }, 'data:sample')).toBeNull();
  });
});

describe('example descriptions', () => {
  it('has a different example for each template', () => {
    const texts = TEMPLATE_ORDER.map((t) => EXAMPLE_DESCRIPTIONS[t]);
    expect(new Set(texts).size).toBe(3);
    expect(EXAMPLE_DESCRIPTIONS.classroom).toContain('blackboard');
    expect(EXAMPLE_DESCRIPTIONS['design-review']).toContain('mock-up');
  });
});
