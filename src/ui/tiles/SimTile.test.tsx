import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { ArtKeySchema, type ArtKey, type Source } from '../../contract';
import { SimTile } from './SimTile';

function makeSource(art: ArtKey): Source {
  return {
    id: `src-${art}`,
    label: `Source ${art}`,
    block: art === 'scan' || art === 'slides' || art === 'instrument' || art === 'model-3d' || art === 'chart' ? 'hub' : 'camera',
    kind:
      art === 'whiteboard' || art === 'blackboard'
        ? 'board'
        : art === 'scan' || art === 'instrument'
          ? 'device'
          : art === 'slides' || art === 'model-3d' || art === 'chart'
            ? 'media'
            : 'crop',
    art,
  };
}

function extractIds(markup: string): string[] {
  return [...markup.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
}

function extractUrlRefs(markup: string): string[] {
  return [...markup.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]);
}

function normalizeIds(markup: string): string {
  return markup
    .replace(/\bid="st_[^"]+"/g, 'id="ID"')
    .replace(/url\(#st_[^)]+\)/g, 'url(#ID)')
    .replace(/aria-label="[^"]+"/g, 'aria-label="LABEL"');
}

describe('SimTile', () => {
  const allArts = ArtKeySchema.options;

  it('renders every ArtKeySchema entry to a distinct, valid single SVG string without throwing', () => {
    const fingerprints = new Set<string>();

    for (const art of allArts) {
      const html = renderToString(<SimTile source={makeSource(art)} />);
      expect(html.startsWith('<svg')).toBe(true);
      expect(html.endsWith('</svg>')).toBe(true);
      expect(html.match(/<svg\b/g)?.length).toBe(1);
      expect(html).toContain('viewBox="0 0 320 180"');
      expect(html).toContain('preserveAspectRatio="xMidYMid slice"');
      expect(html).toContain('sim-tile--animated');

      // Every internal id is unique within the SVG and every url(#...) resolves to a defined id
      const ids = extractIds(html);
      const unique = new Set(ids);
      expect(ids.length).toBeGreaterThan(0);
      expect(unique.size).toBe(ids.length);

      for (const ref of extractUrlRefs(html)) {
        expect(unique.has(ref), `unresolved url(#${ref}) in art "${art}"`).toBe(true);
      }

      fingerprints.add(normalizeIds(html));
    }

    // All 14 art keys have their own distinct drawings
    expect(fingerprints.size).toBe(allArts.length);
  });

  it('produces no shared SVG ids when two instances of the same drawing render together', () => {
    for (const art of allArts) {
      const source = makeSource(art);
      const html = renderToString(
        <div>
          <SimTile source={source} />
          <SimTile source={source} blurry />
        </div>,
      );
      const ids = extractIds(html);
      const unique = new Set(ids);
      expect(unique.size, `duplicate ids found for art "${art}"`).toBe(ids.length);
    }
  });

  it('supports animated={false} still pictures with no animation class or SMIL timers', () => {
    for (const art of allArts) {
      const html = renderToString(<SimTile source={makeSource(art)} animated={false} />);
      expect(html).not.toContain('sim-tile--animated');
      expect(html).not.toContain('<animate');
    }
  });

  it('applies low-resolution blur and blockiness filter when blurry={true}', () => {
    const sharp = renderToString(<SimTile source={makeSource('probe-hand')} blurry={false} />);
    const blurry = renderToString(<SimTile source={makeSource('probe-hand')} blurry />);
    expect(sharp).not.toContain('feMorphology');
    expect(blurry).toContain('feMorphology');
    expect(blurry).toContain('feTile');
    expect(blurry).toContain('feGaussianBlur');
  });

  it('disables animations under prefers-reduced-motion in tiles.css', () => {
    const css = readFileSync(resolve(import.meta.dirname, 'tiles.css'), 'utf8');
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(css).toContain('animation: none');
  });
});
