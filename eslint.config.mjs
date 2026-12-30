// @ts-check
import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** UI and rendering modules the pure layers must never reach. */
const UI = ['react', 'react-dom', 'react/*', 'react-dom/*', 'three', 'three/*', '@react-three/*'];

/**
 * The layering in `.claude/CLAUDE.md` ("dependencies point inward"), enforced.
 * Each entry lists the workspace packages a package's *source* may not import.
 * Tests and benches are exempt: they may load fixtures through other packages.
 * An entry may name its own `files` and extra `ignores` when one package has two
 * layers (board2's core and its classic converter). `typeOnly` packages may be
 * imported for their types only, except the subpaths `runtime` lists.
 */
const LAYERS = {
  kernel: {
    pkgs: ['io', 'units', 'store', 'render2d', 'render3d', 'export', 'ui', 'geom', 'board2'],
    ui: true,
  },
  units: {
    pkgs: ['kernel', 'io', 'store', 'render2d', 'render3d', 'export', 'ui', 'geom', 'board2'],
    ui: true,
  },
  io: {
    pkgs: ['units', 'store', 'render2d', 'render3d', 'export', 'ui', 'geom', 'board2'],
    ui: true,
  },
  export: {
    pkgs: ['io', 'units', 'store', 'render2d', 'render3d', 'ui', 'geom', 'board2'],
    ui: true,
  },
  store: {
    pkgs: ['io', 'units', 'render2d', 'render3d', 'export', 'ui', 'geom', 'board2'],
    ui: true,
    ignores: [
      'packages/store/src/sections/**',
      'packages/store/src/rails/**',
      'packages/store/src/curves/**',
    ],
  },
  // The section store (docs/design/m2-editor.md §1) and the rails store edit board2's documents, so
  // they may name board2's *types*; a runtime import would put board2 and geom into the main chunk.
  // The one exception is `@openshaper/board2/defaults`: a module with no imports at all (a board2
  // test fails if it gains one), holding the engine defaults the store writes into a document, so
  // importing it brings those few constants into the chunk and nothing else.
  'store/sections': {
    files: ['packages/store/src/sections/**/*.{ts,tsx}'],
    pkgs: ['io', 'units', 'render2d', 'render3d', 'export', 'ui', 'geom'],
    typeOnly: ['board2'],
    runtime: ['@openshaper/board2/defaults'],
    ui: true,
    ignores: ['**/test-support/**'],
  },
  'store/rails': {
    files: ['packages/store/src/rails/**/*.{ts,tsx}'],
    pkgs: ['io', 'units', 'render2d', 'render3d', 'export', 'ui', 'geom'],
    typeOnly: ['board2'],
    runtime: ['@openshaper/board2/defaults'],
    ui: true,
    ignores: ['**/test-support/**'],
  },
  // The store of the new engine's board (docs/design/core-design.md, 2): the same, with nothing at run time.
  'store/curves': {
    files: ['packages/store/src/curves/**/*.{ts,tsx}'],
    pkgs: ['io', 'units', 'render2d', 'render3d', 'export', 'ui', 'geom'],
    typeOnly: ['board2'],
    ui: true,
    ignores: ['**/test-support/**'],
  },
  render2d: { pkgs: ['io', 'units', 'render3d', 'export', 'geom', 'board2'], ui: false },
  render3d: { pkgs: ['io', 'units', 'render2d', 'export', 'ui', 'geom', 'board2'], ui: false },
  ui: {
    pkgs: ['kernel', 'io', 'units', 'store', 'render2d', 'render3d', 'export', 'geom', 'board2'],
    ui: false,
  },
  // The NURBS core of the geometry overhaul (docs/design/geom-core.md §2): pure,
  // standalone, and no `node:*` either. Only board2 may import it (granted in
  // Phase 2, docs/design/board2.md §11.3); `geom` is listed in every other entry.
  geom: {
    pkgs: ['kernel', 'io', 'units', 'store', 'render2d', 'render3d', 'export', 'ui', 'board2'],
    ui: true,
    node: true,
    // Test-only oracles (geom-core.md §2): devDependencies, never shipped.
    extra: [
      {
        group: [
          'delaunator',
          '@kninnug/constrainautor',
          'occt-wasm',
          './testing',
          './testing/*',
          '../testing',
          '../testing/*',
          '@openshaper/geom/testing',
        ],
        message:
          'Test-only oracle or helper: import it from tests and benches only, never from src.',
      },
    ],
    // The OCCT protocol module has its own entry below.
    ignores: ['packages/geom/src/testing/occt/**'],
  },
  // The OCCT protocol (`@openshaper/geom/testing/occt`, docs/design/board2.md
  // §14 S4): test-only, run by `*.occt.test.ts` files of any package. The one
  // source file allowed to import `occt-wasm` (occt-isolation.test.ts checks
  // that nothing shipping reaches it); otherwise geom's rules.
  'geom/testing/occt': {
    files: ['packages/geom/src/testing/occt/**/*.{ts,tsx}'],
    pkgs: ['kernel', 'io', 'units', 'store', 'render2d', 'render3d', 'export', 'ui', 'board2'],
    ui: true,
    node: true,
    extra: [
      {
        group: ['delaunator', '@kninnug/constrainautor', '@openshaper/geom/testing'],
        message: 'The OCCT protocol uses geom through relative imports and occt-wasm only.',
      },
    ],
  },
  // The v2 board model (docs/design/board2.md §11.3). Its core may import
  // `@openshaper/geom` and nothing else of the workspace; the classic converter
  // (`src/classic/`, the entry below) is the only part allowed to reach the
  // kernel, and the core may not import it. `test-support/` holds test-only
  // loaders (sample files through io, `node:fs`) and is exempt like tests.
  board2: {
    pkgs: ['kernel', 'io', 'units', 'store', 'render2d', 'render3d', 'export', 'ui'],
    ui: true,
    node: true,
    ignores: ['packages/board2/src/classic/**', '**/test-support/**'],
    extra: [
      {
        group: [
          './classic',
          './classic/*',
          '../classic',
          '../classic/*',
          '@openshaper/board2/classic',
        ],
        message:
          'The board2 core may not import the classic converter (docs/design/board2.md §11.3).',
      },
      {
        group: [
          './testing',
          './testing/*',
          '../testing',
          '../testing/*',
          '@openshaper/board2/testing',
          '@openshaper/geom/testing',
          '@openshaper/geom/testing/*',
        ],
        message: 'Test-only helper: import it from tests and benches only, never from src.',
      },
    ],
  },
  'board2/classic': {
    files: ['packages/board2/src/classic/**/*.{ts,tsx}'],
    pkgs: ['io', 'units', 'store', 'render2d', 'render3d', 'export', 'ui'],
    ui: true,
    node: true,
    ignores: ['**/test-support/**'],
    extra: [
      {
        group: [
          '../testing',
          '../testing/*',
          '@openshaper/board2/testing',
          '@openshaper/geom/testing',
          '@openshaper/geom/testing/*',
        ],
        message: 'Test-only helper: import it from tests and benches only, never from src.',
      },
    ],
  },
};

const layerConfigs = Object.entries(LAYERS).map(
  ([
    name,
    { pkgs, typeOnly = [], runtime = [], ui, node = false, extra = [], files, ignores = [] },
  ]) => ({
    files: files ?? [`packages/${name}/src/**/*.{ts,tsx}`],
    ignores: ['**/*.test.{ts,tsx}', '**/*.bench.ts', ...ignores],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: pkgs.map((p) => `@openshaper/${p}`),
              message: `@openshaper/${name} may not depend on this package (see the layering in .claude/CLAUDE.md).`,
            },
            ...typeOnly.map((p) => ({
              // the package and every subpath, except those `runtime` names (a regex: a gitignore
              // group cannot re-include a subpath of a package it excludes)
              regex: `^@openshaper/${p}${runtime
                .filter((r) => r.startsWith(`@openshaper/${p}/`))
                .map((r) => `(?!${r.slice(`@openshaper/${p}`.length)}$)`)
                .join('')}(/.*)?$`,
              allowTypeImports: true,
              message: `@openshaper/${name} may import the types of this package only (see the layering in .claude/CLAUDE.md).`,
            })),
            ...(ui
              ? [
                  {
                    group: UI,
                    message: `@openshaper/${name} is a pure layer: no React, DOM or three.js.`,
                  },
                ]
              : []),
            ...(node
              ? [
                  {
                    group: ['node:*'],
                    message: `@openshaper/${name} is a pure layer: no Node built-ins outside tests.`,
                  },
                ]
              : []),
            ...extra,
          ],
        },
      ],
    },
  }),
);

/**
 * The apps are not in LAYERS (they may use every package above), except the
 * experiment's NURBS core and board model. Only `apps/web` may import
 * `@openshaper/geom` and `@openshaper/board2` (the read-only NURBS viewer,
 * docs/design/board2.md "V1 viewer"), and only from the viewer's compute module and
 * its worker: everything else reaches them through a dynamic `import()` of, or a
 * `new Worker(...)` on, those modules, which keeps both packages out of the main
 * chunk. Every other app (the desktop shell) imports neither.
 */
const NURBS_VIEWER_MODULES = [
  'apps/web/src/workers/nurbs-core.ts',
  'apps/web/src/workers/nurbs-worker.ts',
  // the new engine's worker, and the little its screen reads on the page (both load with that screen only)
  'apps/web/src/workers/nurbs-curves.ts',
  'apps/web/src/workers/nurbs-curves-worker.ts',
  'apps/web/src/workers/nurbs-levels.ts',
  'apps/web/src/curves/engine.ts',
  // the files of its Export menu, made in a worker of their own
  'apps/web/src/workers/nurbs-curves-export.ts',
  'apps/web/src/workers/nurbs-curves-bands.ts',
  'apps/web/src/workers/nurbs-curves-spec.ts',
  'apps/web/src/workers/nurbs-curves-export-worker.ts',
  // older boards for the new screen, read and converted in a worker of their own
  'apps/web/src/workers/old-boards.ts',
];

const appConfigs = [
  {
    files: ['apps/*/src/**/*.{ts,tsx}'],
    ignores: ['**/*.test.{ts,tsx}', '**/*.bench.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@openshaper/geom', '@openshaper/geom/*'],
              message:
                '@openshaper/geom may only be imported by the NURBS viewer worker modules (apps/web/src/workers/nurbs-core.ts, nurbs-worker.ts); load them lazily (docs/design/board2.md, "V1 viewer").',
            },
            {
              // Types cost nothing at run time (the document the section store holds, the worker
              // protocol); the code stays in the worker modules.
              group: ['@openshaper/board2', '@openshaper/board2/*'],
              allowTypeImports: true,
              message:
                '@openshaper/board2 code may only be imported by the NURBS viewer worker modules (apps/web/src/workers/nurbs-core.ts, nurbs-worker.ts); load them lazily (docs/design/board2.md, "V1 viewer"). `import type` is fine.',
            },
            {
              // The compute module carries board2 and geom (~0.3 MB): a static import
              // from anywhere else puts them in that module's chunk. Only the worker
              // shell (exempt below) imports it; the client's no-Worker fallback loads
              // it with a dynamic `import()`. Types cost nothing and stay allowed.
              group: ['**/nurbs-core', '**/nurbs-core.ts'],
              allowTypeImports: true,
              message:
                'workers/nurbs-core.ts may only be imported (at runtime) by workers/nurbs-worker.ts; load it with a dynamic import() or a Worker (docs/design/board2.md, "V1 viewer"). `import type` is fine.',
            },
          ],
        },
      ],
    },
  },
  {
    // The viewer's own modules: the one place in the apps that may use them.
    files: NURBS_VIEWER_MODULES,
    rules: { 'no-restricted-imports': 'off' },
  },
];

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/',
      '**/dist/',
      '**/target/',
      '**/test-results/',
      '**/playwright-report/',
      'apps/desktop/src-tauri/',
      'apps/web/pw.local*.config.ts',
      'docs/',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.node },
    },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      // The two classic hooks rules. The plugin's newer React Compiler rules are
      // not enabled: the app does not use the compiler.
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      // Ported code mirrors the legacy Java: locals are declared with a value and
      // assigned later. Harmless, and rewriting kernel ports for style is churn.
      'no-useless-assignment': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' },
      ],
    },
  },
  ...layerConfigs,
  ...appConfigs,
);
