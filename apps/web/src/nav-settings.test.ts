import { afterEach, describe, expect, it } from 'vitest';
import { loadViewState, saveViewState, DEFAULT_VIEW_STATE, MAX_SAVED_VIEWS } from './view-state';
import { DEFAULT_VIEW_3D } from './view3d-settings';

afterEach(() => localStorage.clear());

const roundTrip = (patch: Record<string, unknown>) => {
  saveViewState({ ...DEFAULT_VIEW_STATE, ...patch } as never);
  return loadViewState();
};

describe('3D navigation persistence', () => {
  it('keeps a valid camera with up and zoom', () => {
    const v = roundTrip({
      camera3d: { position: [0, -200, 80], target: [0, 0, 0], up: [0, 0, 1], zoom: 3.2 },
    });
    expect(v.camera3d).toEqual({
      position: [0, -200, 80],
      target: [0, 0, 0],
      up: [0, 0, 1],
      zoom: 3.2,
    });
  });

  it('drops a degenerate camera, and bad up / zoom fields individually', () => {
    expect(
      roundTrip({ camera3d: { position: [1, 2, 3], target: [1, 2, 3] } }).camera3d,
    ).toBeUndefined();
    const v = roundTrip({
      camera3d: { position: [0, -200, 80], target: [0, 0, 0], up: [0, 0, 0], zoom: -4 },
    });
    expect(v.camera3d).toEqual({ position: [0, -200, 80], target: [0, 0, 0] });
    const nan = roundTrip({
      camera3d: { position: [0, -200, 80], target: [0, 0, 0], up: [0, 0, 1], zoom: 1e12 },
    });
    expect(nan.camera3d?.zoom).toBeUndefined();
  });

  it('sanitises mode, inertia and saved views', () => {
    const good = {
      name: 'Nose',
      view: { position: [0, -1, 1], target: [0, 0, 0], up: [0, 0, 1], zoom: 2 },
    };
    const bad = {
      name: 'Broken',
      view: { position: [0, 1], target: [0, 0, 0], up: [0, 0, 1], zoom: 2 },
    };
    const many = Array.from({ length: MAX_SAVED_VIEWS + 5 }, () => good);
    const v = roundTrip({
      view3d: {
        ...DEFAULT_VIEW_3D,
        navMode: 'sideways',
        inertia: 'yes',
        savedViews: [bad, ...many],
      },
    });
    expect(v.view3d?.navMode).toBe('boardUp');
    expect(v.view3d?.inertia).toBe(true);
    expect(v.view3d?.savedViews).toHaveLength(MAX_SAVED_VIEWS);
    expect(v.view3d?.savedViews[0]?.name).toBe('Nose');
  });
});
