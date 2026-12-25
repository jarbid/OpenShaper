import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { DOOR, ENTRIES, reached } from './curves-boundary';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

/** Written for the new engine or its screen, and the design system: nothing of the older editor is in these. */
const WHOLE = [
  'apps/web/src/curves/',
  'packages/board2/src/clean/',
  'packages/board2/src/core/',
  'packages/board2/src/starters/',
  'packages/board2/src/trim/',
  'packages/export/src/sheets/',
  'packages/geom/src/',
  'packages/store/src/curves/',
  'packages/ui/src/',
];

/** Files the older editor uses too. Before one is added here: who wrote it, and was it taken from BoardCAD? */
const SHARED = [
  'apps/web/src/is-tauri.ts',
  'apps/web/src/slug.ts',
  'apps/web/src/share-video/ShareVideoPanel.tsx',
  'apps/web/src/share-video/reel-draw.ts',
  'apps/web/src/share-video/reel-template.ts',
  'apps/web/src/share-video/reel-video.ts',
  'packages/render3d/src/reel-stage.tsx',
  'packages/render3d/src/reel-surface.tsx',
  'apps/web/src/AnalysisLegend.tsx',
  'apps/web/src/LookMenu.tsx',
  'apps/web/src/PatchKey.tsx',
  'apps/web/src/components/brandmark.tsx',
  'apps/web/src/components/fine-tune.tsx',
  'apps/web/src/components/modal.tsx',
  'apps/web/src/components/num-field.tsx',
  'apps/web/src/components/pick-list.tsx',
  'apps/web/src/components/picture.ts',
  'apps/web/src/components/spec-row.tsx',
  'apps/web/src/components/unit-select.tsx',
  'apps/web/src/idb.ts',
  'apps/web/src/lengths.ts',
  'apps/web/src/look-settings.ts',
  'apps/web/src/look.ts',
  'apps/web/src/menu-button.tsx',
  'apps/web/src/CommandPalette.tsx',
  'apps/web/src/is-new.ts',
  'apps/web/src/support.ts',
  'apps/web/src/patch-text.ts',
  'apps/web/src/nurbs-flag.ts',
  'apps/web/src/persisted.ts',
  'apps/web/src/seo/site.ts',
  'apps/web/src/share-bootstrap.ts',
  'apps/web/src/share-origin.ts',
  'apps/web/src/shortcut-keys.ts',
  'apps/web/src/use-element-size.ts',
  'apps/web/src/use-numeric-field.ts',
  'apps/web/src/useMediaQuery.ts',
  'apps/web/src/workers/nurbs-curvature.ts',
  'apps/web/src/workers/nurbs-levels.ts',
  'apps/web/src/workers/nurbs-curves-bands.ts',
  'apps/web/src/workers/nurbs-curves-spec.ts',
  'apps/web/src/workers/nurbs-curves-export-worker.ts',
  'apps/web/src/workers/nurbs-curves-export.ts',
  'apps/web/src/workers/nurbs-curves-worker.ts',
  'apps/web/src/workers/nurbs-curves.ts',
  'apps/web/src/workers/patch-map.ts',
  'apps/web/src/workspace/SplitPane.tsx',
  'apps/web/src/workspace/split.ts',
  'apps/web/src/workspace/step-list.ts',
  'packages/board2/src/chain.ts',
  'packages/board2/src/convert/report.ts',
  'packages/board2/src/defaults.ts',
  'packages/board2/src/frame.ts',
  'packages/board2/src/params.ts',
  'packages/board2/src/types.ts',
  'packages/export/src/brand.ts',
  'packages/export/src/dxf-text.ts',
  'packages/export/src/paper.ts',
  'packages/export/src/pdf-core.ts',
  'packages/render2d/src/viewport.ts',
  'packages/render3d/src/CurvatureSurface.tsx',
  'packages/render3d/src/studio-presets.ts',
  'packages/render3d/src/ShadowTools.tsx',
  'packages/render3d/src/StudioLights.tsx',
  'packages/render3d/src/SurfaceMaterial.tsx',
  'packages/render3d/src/matcap.ts',
  'packages/render3d/src/surface-patterns.ts',
  'packages/render3d/src/use-matcap.ts',
  'packages/render3d/src/use-settled.ts',
  'packages/render3d/src/surface-presets.ts',
  'packages/render3d/src/FinBodies.tsx',
  'packages/render3d/src/PatchSurface.tsx',
  'packages/render3d/src/SurfaceView.tsx',
  'packages/render3d/src/SurfaceHandles.tsx',
  'packages/render3d/src/handles.ts',
  'packages/render3d/src/LevelSurface.tsx',
  'packages/render3d/src/ViewCube.tsx',
  'packages/render3d/src/analysis-modes.ts',
  'packages/render3d/src/analysis-palette.ts',
  'packages/render3d/src/curvature-scale.ts',
  'packages/render3d/src/look-parts.tsx',
  'packages/render3d/src/looks.ts',
  'packages/render3d/src/patch-shader.ts',
  'packages/render3d/src/patches.ts',
  'packages/render3d/src/ramp-shader.ts',
  'packages/render3d/src/seam-lines.ts',
  'packages/render3d/src/surface-geometry.ts',
  'packages/render3d/src/surface.ts',
  'packages/render3d/src/tap.ts',
  'packages/render3d/src/view-directions.ts',
  'packages/render3d/src/view-framing.ts',
  'packages/store/src/bottom-choices.ts',
  'packages/store/src/deck-choices.ts',
  'packages/store/src/history.ts',
  'packages/store/src/rail-choices.ts',
  'packages/store/src/rocker-numbers.ts',
  'packages/store/src/tail-choices.ts',
];

const found = reached(ROOT, ENTRIES);

it('reaches the engine, by every way there is to import a file', () => {
  for (const f of [
    'packages/geom/src/index.ts',
    'packages/board2/src/core/build.ts',
    'packages/board2/src/starters/boards.json',
    // lazily, and for its types alone
    'packages/render3d/src/SurfaceView.tsx',
    'packages/render3d/src/curvature-scale.ts',
  ])
    expect([...found.keys()]).toContain(f);
  // and would see the older editor, a worker by its address included
  const old = reached(ROOT, ['apps/web/src/App.tsx']);
  for (const f of ['packages/kernel/src/index.ts', 'apps/web/src/workers/nurbs-worker.ts'])
    expect([...old.keys()]).toContain(f);
});

it('uses nothing of the older editor but what is listed, not even a type', () => {
  const stray = [...found].filter(
    ([f]) => f !== DOOR && !WHOLE.some((dir) => f.startsWith(dir)) && !SHARED.includes(f),
  );
  expect(stray.map(([f, by]) => `${f} (from ${by})`)).toEqual([]);
  expect(SHARED.filter((f) => !found.has(f))).toEqual([]);
});

it('reaches older files by one door only', () => {
  expect(found.get(DOOR)).toBe('apps/web/src/curves/old-files.ts');
  const module = DOOR.replace('-worker', '');
  expect([...found.keys()]).not.toContain(module);
  expect([...reached(ROOT, [module]).keys()]).toContain('packages/kernel/src/index.ts');
});
