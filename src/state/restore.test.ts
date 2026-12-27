import { describe, expect, it } from 'vitest';
import { parsePersisted, useStore } from './store';

const tab = { viewerLayouts: {}, viewerRoleChoice: null, draftModeId: '' };

function saved(extra: Record<string, unknown>): string {
  const s = useStore.getState();
  return JSON.stringify({ design: s.design, approved: null, assets: s.assets, modeId: s.modeId, template: s.template, phase: 'ready', ...extra });
}

describe('restoring saved state', () => {
  it('drops broken chat, question, answer and camera entries instead of passing them to the screens', () => {
    const state = parsePersisted(
      saved({
        chat: [null, { id: 'm1', from: 'agent', text: 'Hello' }, { id: 'm2', from: 'nobody', text: 'x' }, 7],
        pendingQuestions: [null, 'One?'],
        answers: ['yes', {}],
        cameraLive: { 'cam-a': null, 'cam-b': { zoomOffset: 1, refocusedAt: null }, 'cam-c': { zoomOffset: 'far' } },
      }),
      tab,
    )!;
    expect(state.chat).toEqual([{ id: 'm1', from: 'agent', text: 'Hello' }]);
    expect(state.pendingQuestions).toEqual(['One?']);
    expect(state.answers).toEqual(['yes']);
    expect(Object.keys(state.cameraLive)).toEqual(['cam-b']);
  });

  it('falls back to a Mode the Design has, and to a known phase', () => {
    const state = parsePersisted(saved({ modeId: 'mode-gone', phase: 'sideways' }), tab)!;
    expect(state.design.modes.some((m) => m.id === state.modeId)).toBe(true);
    expect(state.phase).toBe('idle');
  });

  it('gives an older Design that pointed at the shared logo slot its own picture id', () => {
    const s = useStore.getState();
    const design = structuredClone(s.design);
    design.brand.logoAssetId = 'asset-logo';
    const state = parsePersisted(saved({ design, assets: { 'asset-logo': 'data:image/png;base64,AAAA' } }), tab)!;
    const id = state.design.brand.logoAssetId!;
    expect(id).toMatch(/^asset-logo-/);
    expect(state.assets[id]).toBe('data:image/png;base64,AAAA');
  });

  it('refuses saved state whose Design is not valid', () => {
    expect(parsePersisted(JSON.stringify({ design: { id: 'x' } }), tab)).toBeNull();
    expect(parsePersisted('not json', tab)).toBeNull();
  });

  it('keeps an approved-only Mode id when restoring, and falls back to the approved last Mode if unknown', () => {
    const s = useStore.getState();
    const approved = structuredClone(s.design);
    approved.status = 'approved';
    const draft = structuredClone(s.design);
    draft.version += 1;
    draft.modes = [draft.modes[0]]; // draft dropped Scanning; approved still has Briefing and Scanning

    const kept = parsePersisted(saved({ design: draft, approved, reviewerName: 'Dana', modeId: 'mode-scanning' }), tab)!;
    expect(kept.modeId).toBe('mode-scanning');

    const fallback = parsePersisted(saved({ design: draft, approved, reviewerName: 'Dana', modeId: 'mode-missing' }), tab)!;
    expect(fallback.modeId).toBe('mode-scanning'); // approved's last Mode
  });

  it('restores state saved before live screens followed the approved copy, logo and all', () => {
    const s = useStore.getState();
    const approved = structuredClone(s.design);
    approved.status = 'approved';
    approved.brand.logoAssetId = 'asset-logo'; // older saves pointed at the shared slot
    const design = structuredClone(approved);
    design.version += 1;
    design.status = 'draft';
    design.brand.logoCorner = 'bl';
    const raw = saved({ design, approved, reviewerName: 'Dana', assets: { 'asset-logo': 'data:image/png;base64,CCCC' } });
    const state = parsePersisted(raw, tab)!;
    expect(state.approved).not.toBeNull();
    const id = state.approved!.brand.logoAssetId!;
    expect(id).toMatch(/^asset-logo-/);
    expect(state.assets[id]).toBe('data:image/png;base64,CCCC');
    expect(state.design.brand.logoAssetId).toBe(id);
  });
});
