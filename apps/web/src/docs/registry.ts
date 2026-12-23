// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What the documentation covers.
 *
 * This is the join between the app's features and `/docs`. Every entry claims
 * that a feature is documented on a particular page; `coverage.test.ts` then
 * checks that claim against the app's own definitions — the fin unions, the
 * export formats, the shortcut table, the starter templates — and fails when
 * something ships without an entry.
 *
 * What it buys: a feature can no longer be added *silently* undocumented. What it
 * does not buy: any guarantee the prose is correct. See `.claude/CLAUDE.md`.
 *
 * Adding a feature? Add its id here and write the section on the named page.
 */

export const DOCS_ROUTES = [
  '/docs',
  '/docs/editing',
  '/docs/specs',
  '/docs/fins',
  '/docs/construction',
  '/docs/export',
  '/docs/files',
  '/docs/offline',
  '/docs/shortcuts',
] as const;

export type DocsRoute = (typeof DOCS_ROUTES)[number];

/** Feature kinds the coverage test knows how to enumerate from source. */
export type FeatureKind =
  | 'fin-setup'
  | 'fin-system'
  | 'fin-profile'
  | 'export-format'
  | 'board-template'
  | 'rail-preset'
  | 'analysis-mode'
  | 'tail-type'
  | 'bottom-feature'
  | 'built-in-rail'
  | 'preset'
  | 'shortcut';

export interface DocEntry {
  /**
   * Identifier as the app defines it — a `FinSetup` value, an `ExportFormat`, a
   * template name, a shortcut id. Must match exactly; that's the whole point.
   */
  id: string;
  kind: FeatureKind;
  /** Where it is documented. */
  route: DocsRoute;
}

const entries = <K extends FeatureKind>(kind: K, route: DocsRoute, ids: readonly string[]) =>
  ids.map((id): DocEntry => ({ id, kind, route }));

export const DOC_ENTRIES: readonly DocEntry[] = [
  ...entries('fin-setup', '/docs/fins', [
    'none',
    'single',
    'twin',
    'thruster',
    'quad',
    '2+1',
    '5-fin',
  ]),
  ...entries('fin-system', '/docs/fins', ['glass-on', 'fcs-ii', 'fcs-x2', 'futures']),
  ...entries('fin-profile', '/docs/fins', ['thruster', 'single', 'noserider', 'keel']),
  ...entries('export-format', '/docs/export', [
    'stl',
    'step',
    'dxf',
    'dxf-spline',
    'pdf-1to1',
    'rail-bands',
  ]),
  ...entries('board-template', '/docs/files', [
    'Shortboard',
    'Funboard',
    'Longboard',
    'Swallow shortboard',
    'Fish shortboard',
  ]),
  // Spelled out rather than imported from the kernel on purpose: the registry is an
  // independent claim that the coverage test diffs against `RAIL_PRESETS`. Import the
  // array here and the assertion becomes `x === x`.
  ...entries('rail-preset', '/docs/editing', [
    '50-50-soft',
    '60-40-tucked',
    '70-30-tucked',
    '80-20-hard',
    'boxy',
    'pinched',
    'egg',
    'knifey',
  ]),
  // The 3D view's Surface analysis menu (the Surface group of the workspace's Look menu), by mode id
  // (`ANALYSIS_3D`), 'none' aside.
  ...entries('analysis-mode', '/docs/editing', [
    'zebra',
    'mean-curvature',
    'gaussian-curvature',
    'rail-radius',
    'curvature',
    'slope',
  ]),
  // Documented with the ghost board it compares against (and listed on /docs/editing).
  ...entries('analysis-mode', '/docs/specs', ['ghost-deviation']),
  // Only offered with the NURBS engine on; documented in its section.
  ...entries('analysis-mode', '/docs/editing', ['nurbs-deviation']),
  // Only offered with the rails engine; documented in the analysis section.
  ...entries('analysis-mode', '/docs/editing', ['patches']),
  // The Board shape section's tail types (NURBS engine only); documented in its section.
  ...entries('tail-type', '/docs/editing', ['standard', 'swallow', 'fish']),
  // The Bottom features section's kinds (NURBS engine only); documented in its section.
  ...entries('bottom-feature', '/docs/editing', [
    'vee',
    'single-concave',
    'double-concave',
    'channels',
  ]),
  // The rails of the Rail menu (rail zones, `packages/store/src/rails/library.ts`); the Editing page lists each
  // with its summary, read from the library.
  ...entries('built-in-rail', '/docs/editing', [
    'round',
    'soft',
    'down',
    'tucked',
    'boxy',
    'hard',
    'full',
    'tip',
  ]),
  // The pick lists the design steps open on (`packages/store/src/rails/presets`), as feature/choice; each is listed in
  // the section of its step.
  ...entries('preset', '/docs/editing', [
    'tail/squash',
    'tail/square',
    'tail/round',
    'tail/rounded-pin',
    'tail/pin',
    'tail/diamond',
    'tail/swallow',
    'tail/fish',
    'noseRocker/low',
    'noseRocker/medium',
    'noseRocker/high',
    'tailRocker/low',
    'tailRocker/medium',
    'tailRocker/high',
    'deck/flat',
    'deck/medium',
    'deck/domed',
    'rails/60-40-hard',
    'rails/60-40-soft',
    'rails/50-50-hard',
    'rails/50-50-soft',
    'rails/down-hard',
    'rails/boxy-hard',
    'bottom/flat',
    'bottom/single',
    'bottom/single-double',
    'bottom/single-double-vee',
    'bottom/single-vee',
    'bottom/vee',
    'bottom/nose-vee',
    'bottom/four-channels',
    'bottom/six-channels',
  ]),
  ...entries('preset', '/docs/fins', [
    'fins/thruster',
    'fins/quad',
    'fins/twin',
    'fins/keel-twin',
    'fins/single',
    'fins/2+1',
    'fins/5-fin',
    'fins/none',
  ]),
  ...entries('shortcut', '/docs/shortcuts', [
    'undo',
    'redo',
    'redo-alt',
    'delete-point',
    'select-next-point',
    'select-prev-point',
    'toggle-lock',
    'nudge',
    'nudge-shift',
    'nudge-rotate',
    'nudge-length',
    'save',
    'command-palette',
    'cross-section-prev',
    'cross-section-next',
    // The Deck step's station strip and crown handle: keys of the focused widget, live in the workspace only.
    'station-strip-choose',
    'station-strip-move',
    'station-strip-remove',
    'crown-handle',
    // The Bottom step's handles on the plan from below, the slice and the law lane: keys of the focused widget.
    'contour-handle',
    'depth-handle',
    'contour-law-key',
    'plan-station',
    // The Tail step's round handles: keys of the focused handle, live in the workspace only.
    'tail-corner-handle',
    'tail-width-handle',
    'cross-section-blur',
    'view-1',
    'view-2',
    'view-3',
    'view-4',
    'view-5',
    'view-6',
    // The workspace's design-step keys (rails boards): the same numbers, live in that layout only.
    'step-1',
    'step-2',
    'step-3',
    'step-4',
    'step-5',
    'step-6',
    'step-7',
  ]),
];

/** Ids documented for a given feature kind. */
export function documentedIds(kind: FeatureKind): Set<string> {
  return new Set(DOC_ENTRIES.filter((e) => e.kind === kind).map((e) => e.id));
}
