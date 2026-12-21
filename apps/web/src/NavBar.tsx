// SPDX-License-Identifier: GPL-3.0-or-later
import type { NavCommand } from '@openshaper/render3d';
import { Button } from '@openshaper/ui';
import { useState } from 'react';
import { MAX_SAVED_VIEWS } from './view-state';
import { navHud, useNavHud } from './nav-hud';
import { NAV_HELP } from './nav-help';
import type { SavedView } from './view3d-settings';
import { Sel } from './view-toolkit';

type Issue = (type: NavCommand['type'], view?: NavCommand['view']) => void;

/**
 * The 3D view's navigation controls: zoom readout, fit, level, view history, orbit mode,
 * inertia, saved views and the mouse/keyboard help. Lives over the canvas, bottom-left.
 */
export function NavBar({
  navMode,
  inertia,
  savedViews,
  hasSelection,
  onIssue,
  onMode,
  onInertia,
  onSavedViews,
}: {
  navMode: 'boardUp' | 'free';
  inertia: boolean;
  savedViews: SavedView[];
  hasSelection: boolean;
  onIssue: Issue;
  onMode: (m: 'boardUp' | 'free') => void;
  onInertia: (on: boolean) => void;
  onSavedViews: (v: SavedView[]) => void;
}) {
  const hud = useNavHud();
  const [help, setHelp] = useState(false);

  const saveView = () => {
    const view = navHud.currentView();
    if (!view || savedViews.length >= MAX_SAVED_VIEWS) return;
    onSavedViews([...savedViews, { name: `View ${savedViews.length + 1}`, view }]);
  };

  return (
    <div
      data-nav-obstruction="bottom"
      className="absolute bottom-2 left-2 z-10 flex flex-wrap items-center gap-1 rounded-md border border-border bg-card/95 p-1 text-xs text-card-foreground shadow"
    >
      <span
        className="w-12 text-center tabular-nums"
        title="Zoom, relative to the default framing of the whole board"
        data-testid="zoom-percent"
      >
        {hud.percent}%
      </span>
      <Button size="sm" variant="ghost" onClick={() => onIssue('fit')} title="Fit board (F)">
        Fit
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={!hasSelection}
        onClick={() => onIssue('fitSelection')}
        title={
          hasSelection
            ? 'Fit the selection: the active section or reference point (Shift+F)'
            : 'Select a cross-section or reference point to fit it'
        }
      >
        Fit selection
      </Button>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => onIssue('level')}
        title="Level the view: remove roll (V)"
      >
        Level
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={!hud.canBack}
        onClick={() => onIssue('back')}
        title="Previous view (,)"
        aria-label="Previous view"
      >
        ◀
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={!hud.canForward}
        onClick={() => onIssue('forward')}
        title="Next view (.)"
        aria-label="Next view"
      >
        ▶
      </Button>
      <Button
        size="sm"
        variant={navMode === 'free' ? 'secondary' : 'ghost'}
        onClick={() => onMode(navMode === 'free' ? 'boardUp' : 'free')}
        title={
          navMode === 'free'
            ? 'Free orbit: turns any way, can roll. Click for board-up.'
            : 'Board-up orbit: the board stays upright. Click for free orbit.'
        }
        aria-pressed={navMode === 'free'}
      >
        {navMode === 'free' ? 'Free orbit' : 'Board-up'}
      </Button>
      <Button
        size="sm"
        variant={inertia ? 'secondary' : 'ghost'}
        onClick={() => onInertia(!inertia)}
        title="Keep turning after a flick (off automatically with reduced motion)"
        aria-pressed={inertia}
      >
        Glide
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={!hud.pivotSet}
        onClick={() => onIssue('resetPivot')}
        title="Orbit about the board centre again (double-click empty space)"
      >
        Reset pivot
      </Button>
      <Sel
        title="Saved views"
        value=""
        onChange={(v) => {
          const i = Number(v);
          const saved = savedViews[i];
          if (saved) onIssue('restore', saved.view);
        }}
        options={[
          { value: '', label: savedViews.length ? 'Views…' : 'No saved views' },
          ...savedViews.map((s, i) => ({ value: String(i), label: s.name })),
        ]}
        disabled={savedViews.length === 0}
      />
      <Button
        size="sm"
        variant="ghost"
        disabled={savedViews.length >= MAX_SAVED_VIEWS}
        onClick={saveView}
        title="Save the current view"
      >
        Save view
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={savedViews.length === 0}
        onClick={() => onSavedViews(savedViews.slice(0, -1))}
        title="Delete the newest saved view"
      >
        Delete view
      </Button>
      <Button
        size="sm"
        variant="ghost"
        aria-expanded={help}
        onClick={() => setHelp((h) => !h)}
        title="Mouse, touch and keyboard controls"
      >
        ?
      </Button>
      {help && (
        <div
          role="dialog"
          aria-label="3D navigation help"
          className="absolute bottom-full left-0 mb-1 w-72 rounded-md border border-border bg-card p-2 shadow"
        >
          <table className="w-full text-left">
            <tbody>
              {NAV_HELP.map((r) => (
                <tr key={r.action}>
                  <th className="pr-2 font-medium align-top">{r.action}</th>
                  <td className="text-muted-foreground">{r.how}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
