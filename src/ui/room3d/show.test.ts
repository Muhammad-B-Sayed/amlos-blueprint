import { describe, expect, it } from 'vitest';
import { DEFAULT_SHOW, overlaysOn, showsCamera, toggleCamera, type ShowState } from './show';

const ui = (show: Partial<ShowState>, rest: { selectedId?: string | null; cameraId?: string | null; view?: 'overview' | 'walk' | 'camera' } = {}) => ({
  show: { ...DEFAULT_SHOW, ...show },
  selectedId: rest.selectedId ?? null,
  cameraId: rest.cameraId ?? 'cam-a',
  view: rest.view ?? ('overview' as const),
});

describe('camera view switches', () => {
  it('shows only the selected camera by default', () => {
    expect(showsCamera(ui({}, { selectedId: 'cam-b' }), 'cam-b')).toBe(true);
    expect(showsCamera(ui({}, { selectedId: 'cam-b' }), 'cam-a')).toBe(false);
  });
  it('falls back to the current camera when nothing is selected', () => {
    expect(showsCamera(ui({}), 'cam-a')).toBe(true);
    expect(showsCamera(ui({}), 'cam-b')).toBe(false);
  });
  it('a selected target does not bring a camera view back', () => {
    expect(showsCamera(ui({}, { selectedId: 'tgt-hand' }), 'cam-a')).toBe(false);
  });
  it('all shows every camera except the ones switched off', () => {
    expect(showsCamera(ui({ views: 'all' }), 'cam-b')).toBe(true);
    expect(showsCamera(ui({ views: 'all', hiddenCameraIds: ['cam-b'] }), 'cam-b')).toBe(false);
  });
  it('none and clean hide every camera view', () => {
    expect(showsCamera(ui({ views: 'none' }, { selectedId: 'cam-a' }), 'cam-a')).toBe(false);
    expect(showsCamera(ui({ views: 'all', clean: true }), 'cam-a')).toBe(false);
    expect(overlaysOn(ui({ clean: true }))).toBe(false);
    expect(overlaysOn(ui({}))).toBe(true);
  });
  it('the camera being looked through keeps its windows under Selected; None, its eye switch and clean view hide them', () => {
    expect(showsCamera(ui({}, { view: 'camera', cameraId: 'cam-b', selectedId: 'cam-a' }), 'cam-b')).toBe(true);
    expect(showsCamera(ui({ views: 'none' }, { view: 'camera', cameraId: 'cam-b' }), 'cam-b')).toBe(false);
    expect(showsCamera(ui({ hiddenCameraIds: ['cam-b'] }, { view: 'camera', cameraId: 'cam-b' }), 'cam-b')).toBe(false);
    expect(showsCamera(ui({ clean: true }, { view: 'camera', cameraId: 'cam-b' }), 'cam-b')).toBe(false);
  });
  it('the eye button switches one camera off and on', () => {
    const off = toggleCamera({ ...DEFAULT_SHOW, views: 'all' }, 'cam-a', true);
    expect(off.hiddenCameraIds).toEqual(['cam-a']);
    expect(toggleCamera(off, 'cam-a', false).hiddenCameraIds).toEqual([]);
    expect(toggleCamera({ ...DEFAULT_SHOW, views: 'none' }, 'cam-a', false).views).toBe('all');
  });
});
