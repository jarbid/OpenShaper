// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The workspace is documented where a person looks for it: a section of the editing page that names every
 * step with its key and says how to turn the layout on, and the shortcuts page lists the step keys in a group
 * of their own. (`docs/coverage.test.ts` holds the registry to the shortcut table; these hold the prose to
 * the step table, which the page reads rather than copies.)
 */
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import DocsEditing from '../pages/docs/Editing';
import DocsFins from '../pages/docs/Fins';
import DocsOverview from '../pages/docs/Overview';
import DocsShortcuts from '../pages/docs/Shortcuts';
import DocsSpecs from '../pages/docs/Specs';
import { FIN_PRESETS } from '@openshaper/kernel';
import { BUILT_IN_RAILS, PRESETS, type PresetFeature } from '@openshaper/store/rails';
import { BOARD_TYPES } from '../board-types';
import { BUILD_ENTRY, DESIGN_STEPS } from './steps';
import { VIEW_ONLY_NOTE } from './view-only';
import { LIGHTS, LOOK_GROUPS, LOOKS } from '../look';
import { OVERLAYS, WIREFRAME } from '../show';
import { QUALITY_3D } from '../view3d-settings';

// the page head needs the static-site generator's provider
vi.mock('../seo/Seo', () => ({ Seo: () => null }));
vi.mock('../seo/JsonLd', () => ({ JsonLd: () => null }));

const page = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('the editing page', () => {
  it('has a workspace section, linked from its contents', () => {
    page(<DocsEditing />);
    const section = document.getElementById('workspace');
    expect(section).not.toBeNull();
    expect(
      within(section!).getByRole('heading', { name: 'The workspace (rails boards)' }),
    ).toBeTruthy();
    expect(document.querySelector('a[href="#workspace"]')).not.toBeNull();
  });

  it('names every design step with its key, in the order of the list', () => {
    page(<DocsEditing />);
    const section = document.getElementById('workspace')!;
    const terms = Array.from(section.querySelectorAll('dt')).map((dt) => dt.textContent!.trim());
    for (const [i, s] of DESIGN_STEPS.entries()) {
      expect(terms[i], s.id).toBe(`${s.label} ${s.key}`);
    }
  });

  it('names Build as the entry that is not a step', () => {
    page(<DocsEditing />);
    const section = document.getElementById('workspace')!;
    const terms = Array.from(section.querySelectorAll('dt')).map((dt) => dt.textContent!.trim());
    expect(terms.slice(DESIGN_STEPS.length)).toEqual([BUILD_ENTRY.label]);
  });

  it('describes the panel and the specs under it, and no sidebar', () => {
    page(<DocsEditing />);
    const text = document.getElementById('workspace')!.textContent!;
    expect(text).toMatch(/The panel\. It shows one thing at a time/);
    expect(text).toMatch(/The specs\. The length, width and thickness/);
    expect(text).toContain('All specs');
    expect(text).not.toMatch(/sidebar/i);
  });

  it('says where the classic editor is: both switches, by their names in Settings', () => {
    page(<DocsEditing />);
    const section = document.getElementById('workspace')!;
    const text = section.textContent!;
    // the two switches as the Settings dialog labels them, in the group it puts them in
    expect(text).toContain('Settings › Editor');
    expect(text).toContain('NURBS engine');
    expect(text).toContain('Rails engine');
    expect(text).toMatch(/Turn both off for the classic editor/);
    // the workspace is the editor, not a preview
    expect(document.body.textContent).not.toMatch(/experimental/i);
  });

  it('says what a phone shows: the board, its looks and its specs, and no editing, in the words the app uses', () => {
    page(<DocsEditing />);
    const phone = document.getElementById('workspace-phone')!;
    expect(phone).not.toBeNull();
    expect(document.getElementById('workspace')!.contains(phone)).toBe(true);
    const text = phone.textContent!;
    expect(text).toMatch(/narrower than 640px/);
    expect(text).toContain('Look');
    expect(text).toContain('Show');
    expect(text).toMatch(/length, width, thickness and volume/);
    expect(text).toMatch(/unit picker/);
    // the line the app shows, read from where it is kept
    expect(text).toContain(VIEW_ONLY_NOTE);
    // what the menus leave out, and what they keep
    for (const gone of ['Undo and Redo', 'Resize', 'Load trace image'])
      expect(text).toContain(gone);
    expect(text).toMatch(/only Save and the command palette work/);
    // which screens: the whole phone tier (narrow, or short), a phone held either way and a window dragged either way
    expect(text).toMatch(/narrower than 640px, or 480px tall or less/);
    expect(text).toMatch(/a phone held either way/);
    expect(text).toMatch(/a desktop window dragged that narrow or that short/);
    // where the line is on a short screen, and what brings the workspace back
    expect(text).toMatch(/beside its title where the screen is short/);
    expect(text).toMatch(/wider than 640px and taller than 480px edits in the workspace/);
    // the browser's zoom counts toward both limits
    expect(text).toMatch(/zoom counts toward both limits/);
    expect(text).toMatch(/175 percent/);
    // the old rule is gone from the page: the width alone, a short screen keeping the tabs and its editing
    const everything = document.body.textContent!;
    expect(everything).not.toMatch(/Only the width decides this/);
    expect(everything).not.toMatch(/keeps the view tabs and edits/);
    expect(everything).not.toMatch(/wide but short/);
    expect(everything).not.toMatch(/also show where the workspace has no room/);
    expect(everything).not.toMatch(/phone always keeps the view tabs/);
    // the views section says the default editor has no tabs, and sends a reader there
    const views = document.getElementById('views')!.textContent!;
    expect(views).toMatch(/With the default editor there are no tabs/);
    expect(views).toMatch(/480px tall or less/);
    expect(document.querySelector('#views a[href="#workspace-phone"]')).not.toBeNull();
  });

  it('names every look of the Look menu, the light, and everything in Show, as the menus read them', () => {
    page(<DocsEditing />);
    const text = document.getElementById('workspace')!.textContent!;
    // from the tables the menus are built from: a look, a light or a choice added there is not left out
    const names = [
      ...LOOK_GROUPS.map((g) => g.label),
      ...LOOKS.map((l) => l.label),
      ...LIGHTS.map((l) => l.label),
      ...OVERLAYS.map((o) => o.label),
      ...WIREFRAME.map((w) => w.label),
      ...QUALITY_3D.map((q) => q.label),
      'Look',
      'Show',
      'Board colour',
      'Normals',
      'Mesh quality',
    ];
    const missing = names.filter((n) => !text.includes(n));
    expect(missing).toEqual([]);
    // what Show cannot do under a look that paints the board itself, and what the workspace leaves out
    expect(text).toMatch(/realistic looks only/);
    expect(text).toContain('Test board');
    expect(text).toContain('Deviation from classic');
  });

  it('describes the tap, the divider and the keys', () => {
    page(<DocsEditing />);
    const text = document.getElementById('workspace')!.textContent!;
    expect(text).toContain('Tapping the board');
    expect(text).toContain('The divider');
    expect(text).toMatch(/2%/);
    expect(text).toMatch(/Home and End/);
    expect(text).toMatch(/Patches/);
  });

  it('leaves the rest of the page where it was', () => {
    page(<DocsEditing />);
    for (const id of ['views', 'guides', 'analysis', 'nurbs', 'points', 'undo']) {
      expect(document.getElementById(id), id).not.toBeNull();
    }
  });
});

describe('the shortcuts page', () => {
  it('lists the seven step keys in a Design steps group, from the shortcut table', () => {
    page(<DocsShortcuts />);
    const group = document.getElementById('design-steps')!;
    expect(group).not.toBeNull();
    expect(within(group).getByRole('heading', { name: 'Design steps' })).toBeTruthy();
    const rows = within(group).getAllByRole('row').slice(1);
    expect(rows.map((r) => r.textContent)).toEqual(
      DESIGN_STEPS.map((s) => `${s.key}${s.label} step`),
    );
  });

  it('still lists the view keys, with a note that the workspace has none', () => {
    page(<DocsShortcuts />);
    const view = document.getElementById('view')!;
    expect(within(view).getByText('Quad view')).toBeTruthy();
    expect(within(view).getByText('Split view')).toBeTruthy();
    expect(view.textContent).toMatch(/workspace/);
    expect(screen.getAllByRole('link', { name: 'workspace' }).length).toBeGreaterThan(0);
  });
});

describe('the Rails step on the editing page', () => {
  it('has a section of its own, linked from the contents, that the Rails step points to', () => {
    page(<DocsEditing />);
    const section = document.getElementById('rails-step');
    expect(section).not.toBeNull();
    expect(within(section!).getByRole('heading', { name: 'The Rails step' })).toBeTruthy();
    expect(document.querySelector('a[href="#rails-step"]')).not.toBeNull();
    // the Rails entry of the workspace section points at it
    expect(
      document.getElementById('workspace')!.querySelector('a[href="#rails-step"]'),
    ).not.toBeNull();
  });

  it('says what a zone and a blend are, and names the three dials, the sides, My rails and Tidy rails', () => {
    page(<DocsEditing />);
    const section = document.getElementById('rails-step')!;
    const terms = Array.from(section.querySelectorAll('dt')).map((dt) => dt.textContent!.trim());
    for (const name of ['Zone', 'Blend', 'Apex', 'Tuck', 'Edge', 'Sides', 'More']) {
      expect(terms, name).toContain(name);
    }
    const text = section.textContent!;
    expect(text).toContain('My rails');
    expect(text).toContain('Tidy rails');
    expect(text).toContain('Save as my rail');
    expect(text).toContain('carries it in its file');
  });

  it('lists every built-in rail with its summary, from the library', () => {
    page(<DocsEditing />);
    const section = document.getElementById('rails-step')!;
    const terms = Array.from(section.querySelectorAll('dt')).map((dt) => dt.textContent!.trim());
    for (const r of BUILT_IN_RAILS) {
      expect(terms, r.id).toContain(r.name);
      expect(section.textContent, r.id).toContain(r.summary);
    }
  });

  it('uses the words of the panel and none of the engine’s: no rail keys, no recipe', () => {
    page(<DocsEditing />);
    const text = document.getElementById('rails-step')!.textContent!;
    expect(text).not.toMatch(/rail keys?\b|\brecipe\b/i);
  });
});

describe('the usual choices', () => {
  const texts = (id: string) =>
    Array.from(document.getElementById(id)!.querySelectorAll('dt')).map((dt) => [
      dt.textContent,
      dt.nextElementSibling!.textContent,
    ]);

  it('are in the section of their step, each with the words the step says of it', () => {
    page(<DocsEditing />);
    const sections: Readonly<Record<Exclude<PresetFeature, 'fins'>, string>> = {
      tail: 'tail-step',
      noseRocker: 'board-dials',
      tailRocker: 'board-dials',
      deck: 'deck-step',
      rails: 'rails-step',
      bottom: 'bottom-step',
    };
    for (const [feature, id] of Object.entries(sections)) {
      const listed = texts(id);
      for (const c of PRESETS[feature as PresetFeature].choices)
        expect(listed, `${feature}/${c.id}`).toContainEqual([c.label, c.note]);
    }
  });

  it('are on the fins page for the fins', () => {
    page(<DocsFins />);
    expect(texts('setups')).toEqual(FIN_PRESETS.map((p) => [p.label, p.note]));
  });

  it('are said for each kind of new board', () => {
    page(<DocsEditing />);
    const listed = texts('presets');
    expect(listed.map(([name]) => name)).toEqual(BOARD_TYPES.map((t) => t.name));
    const fish = listed.find(([name]) => name === 'Fish shortboard')!;
    expect(fish[1]).toContain('Tail: Fish.');
    expect(fish[1]).toContain('Fins: ');
    expect(document.querySelector('a[href="#presets"]')).not.toBeNull();
  });
});

describe('the pages that say which screens do not edit', () => {
  const PHONE_TIER = /narrower than 640px or 480px tall or less/;
  // the rule as it was, and as the shortcuts page and the overview once wrote it
  const OLD_RULE = /wide but short|narrower than 640px shows the board|screen narrower than 640px/;

  it('say the phone tier on the shortcuts page: a phone-sized screen has only Save and the command palette', () => {
    page(<DocsShortcuts />);
    const text = document.body.textContent!;
    expect(text).toMatch(/phone-sized screen, narrower than 640px or 480px tall or less/);
    expect(text).toMatch(/only Save and the command palette have keys/);
    expect(text).toMatch(/the screen is not phone-sized/);
    expect(text).not.toMatch(OLD_RULE);
  });

  it("say it on the overview: the steps and their panel come first, the tabs are the classic editor's, and a phone-sized screen shows the board", () => {
    page(<DocsOverview />);
    const text = document.body.textContent!;
    const layout = document.getElementById('layout')!;
    const classic = within(layout).getByRole('heading', { name: 'The classic editor' });
    const terms = Array.from(layout.querySelectorAll('dt'));
    const before = terms
      .filter((t) => t.compareDocumentPosition(classic) & Node.DOCUMENT_POSITION_FOLLOWING)
      .map((t) => t.textContent);
    expect(before).toEqual([
      'The steps',
      'The board and the drawing',
      'The panel',
      'The specs',
      'On a smaller screen',
      'The menu bar',
    ]);
    // the sidebar and its tabs are only ever the classic editor's
    expect(terms.slice(before.length).map((t) => t.textContent)).toContain('The sidebar');
    expect(text).toMatch(PHONE_TIER);
    expect(text).not.toMatch(OLD_RULE);
    expect(document.querySelector('a[href="/docs/editing#workspace-phone"]')).not.toBeNull();
  });

  it('say it on the specs page: Resize is not offered on a phone-sized screen', () => {
    page(<DocsSpecs />);
    const text = document.getElementById('resize')!.textContent!;
    expect(text).toMatch(PHONE_TIER);
    expect(text).toMatch(/Resize is not offered there/);
    expect(text).not.toMatch(OLD_RULE);
  });
});
