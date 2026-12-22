// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { fmtSmallLen, lengthUnitByKey } from './format';
import {
  cleanEmptyText,
  cleanReadout,
  cleanStatusText,
  elapsedText,
  localizeLengths,
  refusalHint,
  statusText,
  WORKSPACE_BUSY_MS,
  workspaceStatusText,
} from './nurbs-text';
import { VIEWER_IDLE, type NurbsModel, type ViewerState } from './nurbs-viewer';
import type { NurbsSummary } from './workers/nurbs-protocol';

describe('localizeLengths', () => {
  it('rewrites a length in cm into the display unit', () => {
    const msg = 'band: error 0.0675 cm above the target 0.005 cm';
    expect(localizeLengths(msg, lengthUnitByKey('mm'))).toBe(
      `band: error ${fmtSmallLen(0.0675, lengthUnitByKey('mm'))} above the target ${fmtSmallLen(0.005, lengthUnitByKey('mm'))}`,
    );
    const inches = localizeLengths(msg, lengthUnitByKey('in'));
    expect(inches).not.toMatch(/\bcm\b/);
    expect(inches).toContain(' in ');
  });

  it('leaves areas, volumes, ratios and other text alone', () => {
    const msg = 'law fidelity at 42.25 × its target near u = 0.5; volume 12000 cm³ over 300 cm²';
    expect(localizeLengths(msg, lengthUnitByKey('mm'))).toBe(msg);
  });

  it('keeps exponent notation intact', () => {
    expect(localizeLengths('identity 2.8e-14 cm', lengthUnitByKey('cm'))).toBe(
      `identity ${fmtSmallLen(2.8e-14, lengthUnitByKey('cm'))}`,
    );
  });
});

describe('elapsedText', () => {
  it('reads seconds, then minutes', () => {
    expect(elapsedText(0)).toBe('0 s');
    expect(elapsedText(12_400)).toBe('12 s');
    expect(elapsedText(65_000)).toBe('1 min 5 s');
    expect(elapsedText(-5)).toBe('0 s');
  });
});

describe('statusText', () => {
  const state = (patch: Partial<ViewerState>): ViewerState => ({ ...VIEWER_IDLE, ...patch });

  it('says what the first conversion is doing, and that classic stays up', () => {
    const text = statusText(state({ phase: 'converting' }), 'classic', 0);
    expect(text).toContain('Converting to NURBS…');
    expect(text).toContain('classic shown meanwhile');
  });

  it('shows a slow update with its elapsed time', () => {
    const text = statusText(state({ phase: 'ready', job: { startedAt: 0 } }), 'nurbs', 12_000);
    expect(text).toContain('Updating the NURBS surface');
    expect(text).toContain('12 s');
  });

  it('describes a refusal and the ready views, including a test board', () => {
    expect(statusText(state({ phase: 'failed' }), 'classic', 0)).toContain('refused');
    expect(statusText(state({ phase: 'ready' }), 'nurbs', 0)).toBe('Showing the NURBS surface');
    expect(statusText(state({ phase: 'ready' }), 'nurbs', 0, 'fish')).toBe(
      'Showing the fish test board',
    );
    expect(statusText(state({ phase: 'ready' }), 'classic', 0)).toBe('Showing classic');
    expect(statusText(VIEWER_IDLE, 'nurbs', 0)).toBe('');
  });
});

describe('workspaceStatusText', () => {
  const state = (patch: Partial<ViewerState>): ViewerState => ({ ...VIEWER_IDLE, ...patch });

  it('has nothing to say while the surface is built and on screen, or before there is a board', () => {
    expect(workspaceStatusText(state({ phase: 'ready' }), 0)).toBe('');
    expect(workspaceStatusText(VIEWER_IDLE, 0)).toBe('');
    // the engine is the only one there: it never says which surface is showing
    expect(workspaceStatusText(state({ phase: 'ready' }), 0)).not.toMatch(/NURBS|Showing/);
  });

  it('does not announce an update that finishes within a moment, and says how long a slow one has taken', () => {
    const busy = state({ phase: 'ready', job: { startedAt: 0 } });
    expect(workspaceStatusText(busy, 0)).toBe('');
    expect(workspaceStatusText(busy, WORKSPACE_BUSY_MS - 1)).toBe('');
    expect(workspaceStatusText(busy, 12_000)).toBe('Building the board… 12 s');
  });

  it('says at once that the first conversion is building, since the board is plain until it lands', () => {
    expect(workspaceStatusText(state({ phase: 'converting' }), 0)).toBe('Building the board…');
    expect(workspaceStatusText(state({ phase: 'converting', job: { startedAt: 0 } }), 0)).toBe(
      'Building the board…',
    );
  });

  it('describes a refusal, and whether a last good shape is kept', () => {
    expect(workspaceStatusText(state({ phase: 'failed', stale: true }), 0)).toContain(
      'last good shape stays',
    );
    expect(workspaceStatusText(state({ phase: 'failed' }), 0)).toContain('classic mesh is shown');
    for (const stale of [true, false]) {
      const text = workspaceStatusText(state({ phase: 'failed', stale }), 0);
      expect(text).toContain('see details');
      expect(text).not.toMatch(/NURBS/);
    }
  });
});

describe('refusalHint', () => {
  it('explains the refusals a person can act on', () => {
    expect(refusalHint('thickness')).toMatch(/not above the rocker/);
    expect(refusalHint('tail-start')).toMatch(/x = 0/);
    expect(refusalHint('convert-slice')).toMatch(/cannot be converted/);
    expect(refusalHint('convert-plan')).toMatch(/function of x/);
    expect(refusalHint('geom')).toBeNull();
  });
});

describe('the new engine’s preview', () => {
  const mm = lengthUnitByKey('mm');
  const model = { generation: 3 } as NurbsModel;
  const with_ = (patch: Partial<ViewerState>): ViewerState => ({
    ...VIEWER_IDLE,
    phase: 'ready',
    generation: 3,
    model,
    ...patch,
  });

  it('says where the surface on screen stands, and nothing when it is the board’s', () => {
    expect(cleanStatusText(with_({}), 0)).toBe('');
    expect(cleanStatusText(with_({ behind: 'waiting' }), 0)).toContain('when you let go');
    expect(cleanStatusText(with_({ behind: 'building' }), 0)).toBe('Updating the surface…');
    expect(
      cleanStatusText(with_({ behind: 'building', job: { startedAt: 0 } }), WORKSPACE_BUSY_MS),
    ).toContain(elapsedText(WORKSPACE_BUSY_MS));
    expect(cleanStatusText(with_({ phase: 'failed', stale: true }), 0)).toContain('refused');
  });

  it('stands a message where the board would be only while there is no surface of it', () => {
    expect(cleanEmptyText(with_({}), mm)).toBeNull();
    expect(cleanEmptyText(with_({ phase: 'failed', stale: true }), mm)).toBeNull();
    expect(cleanEmptyText(with_({ model: null, phase: 'converting' }), mm)!.title).toContain(
      'Building',
    );
    // another file's surface is not this board's
    expect(cleanEmptyText(with_({ generation: 4 }), mm)).not.toBeNull();
    const no = with_({ model: null, phase: 'failed', error: 'folds 12.0 cm from the tail' });
    expect(cleanEmptyText(no, mm)!.reason).toBe(`folds ${fmtSmallLen(12, mm)} from the tail`);
  });

  it('reads out the volume, the worst angle and the time, and says so when the angle is over its limit', () => {
    const summary = (seamDegrees: number) =>
      ({
        volume: 27_400,
        clean: {
          centreX: 90,
          seamDegrees,
          seamBudget: 0.05,
          seamAt: [20, 15, 3],
          controls: 9,
          builtMs: 1430,
        },
      }) as unknown as NurbsSummary;
    expect(cleanReadout(summary(0.03), mm)).toEqual(['27.4L', 'seam 0.030°', 'built in 1.4 s']);
    expect(cleanReadout(summary(0.067), mm)[1]).toBe('seam 0.067° at 200.0 mm (limit 0.05°)');
  });
});
