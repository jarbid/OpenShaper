# Graphics designer — a layered paint-and-artwork mode

Status: **MVP built** (see "MVP as built" below); the rest is a proposal. Agreed in a
design interview; the open questions at the end still need an owner decision.

Today's designer (`apps/web/src/GraphicsPanel.tsx`, model in
`packages/kernel/src/graphics.ts`, paint in `packages/render3d/src/graphics-paint.ts`)
is a side panel in the 3D view: three flat colour zones, up to 12 rail-following
stripes and up to 24 decals (circle, rect, text). It has no gradients, masks, brushes,
image mapping, per-element alpha or undo. This document replaces it with a dedicated
**Graphics** layout mode.

## MVP as built

The first slice extends the existing `GraphicsSettings` model rather than introducing the
layer stack. It covers: decals and logos with opacity, an image mapped over the board,
rail colour and width, stripes, borders and the pinline tool, in a dedicated Graphics
view (flat deck/bottom canvas + live 3D) with its own undo.

Where it differs from this document, and why:

- **A flat layer stack, not the full one.** A design is an ordered `layers` array of stripes
  (including borders and pinlines) and decals (including images), bottom first. Each layer has
  a name, visibility, lock, blend mode (canvas 2D composite operations: normal, multiply,
  screen, overlay, darken, lighten, soft light) and opacity, and can be raised, lowered and
  duplicated. Not built: fill and gradient layers, layer masks, groups, drag-to-reorder, and a
  layer on both faces at once.
- **Blends need the face colour in the texture.** The painter fills the enabled deck or bottom
  colour first and blends each layer onto it, so a multiply layer has something to act on
  (over a transparent backdrop canvas 2D would just paint the source colour). The rail colour
  stays in the shader. A layer that is normal-blended at full opacity is drawn straight in;
  any other is drawn alone and then composited, so a stroke that overlaps itself is not
  darkened twice. Changing a face colour now repaints the texture.
- **File format.** Only `layers` is written. A document with the older `stripes` and `decals`
  arrays is still read and becomes layers, stripes first and then decals (the order the MVP
  painted them in), so old designs look the same. A build from before the stack opens a file
  saved in the new format without its graphics.
- **Image storage.** Images are downscaled (max 1024 px, WebP, alpha kept; SVG is
  rasterised on import) and stored as data URLs **inside the design in the board file**,
  capped at 8 images and ~2 MB of text each. The IndexedDB working copy, flattened-image
  export and locked-base-layer behaviour of the Storage section are not built; they only
  matter once raster painting exists.
- **Share links drop image decals** (`withoutImages`), so a link stays short.
- **Mapping.** Plan-view projection as designed; the rail strip is not built, so nothing
  is drawn on the rail itself (the shader hides decals and stripes there and shows the rail
  colour). `railWidth` controls how far round the rail that colour reaches.
- **Borders** are the set of points whose distance to the planshape outline lies in
  `[inset, inset + width]`, drawn as a clipped stroke minus a narrower one, so corners are
  round and an offset curve can never fold over itself near the tips.
- **Pinlines** are Catmull-Rom curves through hand-placed points, optionally mirrored across
  the stringer. Brush, airbrush, masks, tape lines and the swatch/asset libraries are not
  built.
- **Undo** is a separate in-memory stack in `graphics-store.ts` holding whole designs
  (unchanged parts are shared), coalescing rapid edits to one item into one step.
- **Texture resolution** rose from 2048 to 4096 px along the board (about 20 px/cm on a
  190 cm board); touch devices keep 2048.
- The old floating panel is gone: the 3D toolbar's Graphics button opens the Graphics view.

## Goals

- Easy for someone who wants a good-looking board in a minute; powerful enough for a
  painter to build a real design.
- Cover the common surfboard styles (below) with real, editable building blocks.
- Draw, spray and mask directly on the board; place logos and artwork with alpha.
- Stay client-side, never block the UI, never touch the board geometry.

Audience: preview-and-sell and pure creative design. Painter briefs, tape/stencil
print templates and tint-code spec sheets are **out of scope** for now.

## Styles the tools must express

| Style                      | Built from                                                    |
| -------------------------- | ------------------------------------------------------------- |
| Solid / tinted resin       | Fill layer, material `tint` (translucent) or `opaque`         |
| Resin swirl, tie-dye       | Swirl brush + blur, or noise-driven gradient, translucent     |
| Airbrush fade, sunburst    | Linear/radial/angle gradient with stops, blend and layer mask |
| Panels, colour-blocking    | Tape-line masks bounding fills; stringer/cutlap as seams      |
| Pinlines, rail stripes     | Pinstripe tool following a guide curve (rail, outline, tape)  |
| Geometric (check, chevron) | Pattern/tile image layer, or vector shapes                    |
| Splatter, spray, stencil   | Airbrush with speckle through a selection or stencil mask     |
| Logos, art, photos         | Image layer: transform, warp, alpha, blend                    |
| Finish                     | Global gloss / matte / sanded; clear areas show foam/stringer |

## Model

A design is an ordered **layer stack** over the board's plan-view texture space.

```ts
type Layer = {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number; // 0..1
  blend: BlendMode; // normal, multiply, screen, overlay, ...
  material: 'paint' | 'tint' | 'opaque'; // see "Material model"
  mirror: boolean; // across the stringer, per layer, default false
  mask?: LayerMask; // painted greyscale, or a reference to a selection/tape mask
  content:
    | { kind: 'fill'; color: string }
    | { kind: 'gradient'; stops: Stop[]; type: 'linear' | 'radial' | 'angle'; ... }
    | { kind: 'image'; assetId: string; transform: Affine; warp?: Mesh; tile?: Tile }
    | { kind: 'shape'; paths: Path[]; fill: string; stroke?: Stroke }
    | { kind: 'text'; text: string; font: string; ... }
    | { kind: 'stripe'; guide: GuideCurve; width: number; ... }
    | { kind: 'paint'; strokes: Stroke[] } // brush / airbrush / pen, replayable
}
```

- Positions are **board coordinates in cm** (tail at x=0, nose toward +x), as today, so
  a design follows the board when it is edited. Vector layers always follow the outline.
- `paint` layers store **strokes** (point lists with brush parameters and a seeded RNG
  for speckle), not pixels, so a stroke replays identically at any resolution.
- Masks: tape lines (crisp curve edges), selections (shape, lasso, magic wand, with
  feather and invert) and stencils from images, text or shapes. A selection can be
  saved as a layer mask; a layer mask is greyscale and brushable.
- Pure data, no DOM, in `packages/kernel` next to the existing `graphics.ts` (which keeps
  `sanitizeGraphics`-style validation: every field checked and clamped on load).

### Mapping and the rail strip

The texture space is **plan-view projection with a rail wrap**, matching today's
`planMap`:

- Two canvases, **Deck** and **Bottom**, each the plan outline in board cm.
- A narrow **rail strip** between them, unrolling the rail band by arc length along the
  section so a stroke crossing the rail edge continues across the seam. A distortion
  overlay shows where plan projection stretches (the steep part of the rail).

This is a parametrization of the one surface, not a second surface definition: it never
feeds geometry, specs or CAD export, and it is derived from the board each time. The
continuity requirement is on the _mapping_: texture coordinates are continuous (C0, and
arc-length-consistent) across deck↔rail and rail↔bottom, which the tests below check.

### Material model

Each layer carries a `material`:

- `paint` — opaque pigment, drawn as shown, lit by the finish.
- `tint` — translucent resin colour; the foam and stringer show through, and tint
  layers multiply.
- `opaque` — resin that fully hides what is beneath.

A global **finish** (gloss, matte, sanded) sets roughness/clearcoat. The shader
composes: foam base (with stringer) → layers in order → finish. Clear areas therefore
show the blank. Layers still blend by their own `blend` mode inside the composite.

## Storage

Heavy layer data stays **client-side**; the board file stays small.

- **Working state** (all layers, strokes, image assets) lives in IndexedDB (`idb.ts`),
  keyed by a design id stored in the board file. Autosaved.
- **Board file / share link** carry only a **flattened image** per face (deck, bottom,
  rail strip) plus the finish settings: about 20 px/cm, capped, as compressed
  WebP/PNG, a few hundred KB for a typical board.
- **Layers missing** (other machine, storage cleared): the flattened image opens as a
  single **locked base layer**. A banner says the layers were not found, and offers to
  import an exported design project. The user can paint over the base layer.
- **Export design project** — a file (zip of layer JSON plus assets) that keeps every
  layer, for backup and moving between machines. Prominent in the UI and mentioned in the
  missing-layers banner. A _beforeunload_ warning appears when there are layers not yet
  backed up.
- **Share links** probably cannot carry the flattened image (size). They carry the
  finish and flat colours only unless an image budget is agreed. See open questions.
- `.brd`, `.s3dx`, `.srf` cannot hold graphics, as today.

### Migration

Existing `GraphicsSettings` become layers on first open in the new mode:

| Old                  | New layer                                          |
| -------------------- | -------------------------------------------------- |
| `deck/bottom/rails`  | Fill layers masked to the deck/bottom/rail regions |
| `Stripe`             | `stripe` layer following the rail guide            |
| `Decal` circle/rect  | `shape` layer                                      |
| `Decal` text         | `text` layer                                       |
| `opacity` (strength) | Design-wide opacity                                |

The old `board.json` field is read forever and rewritten only when the user saves from
the new mode. A round-trip test pins that every saved design in the test fixtures
renders identically before and after conversion.

## UI

A dedicated layout mode beside the existing views, not a panel.

```
┌──────────────────────────────────────────────────────────────────┐
│ Toolbar: select  brush  airbrush  pinline  tape  fill/gradient   │
│          shapes  text  image  eraser  selection   [mirror] [fit] │
├────────────┬──────────────────────────────┬──────────────────────┤
│ Tool       │  Flat canvas                 │  3D board (live)     │
│ options    │  [Deck | Bottom | Rail strip]│                      │
│ Swatches   │  guides: stringer, outline,  │                      │
│ Assets     │  centre line, distortion     │                      │
├────────────┴──────────────────────────────┴──────────────────────┤
│ Layers: list, blend, opacity, material, mask, mirror, lock       │
└──────────────────────────────────────────────────────────────────┘
```

- Painting works in **either** pane. In 3D, the cursor ray is mapped to texture space
  through the same plan projection, so what you paint matches the flat view.
- **Style gallery** on a new design (skippable, with "Blank"): Resin tint, Fade,
  Pinline, Panels, Retro 70s, Sunburst. Each builds real, editable layers with a few
  controls (colours, angle, width) and is then refined like any other design.
- **Swatch/palette manager** and a reusable **asset library** (decals, logos, stencils)
  are in v1. Swatches are local, named, and can be built from an imported image.
- **Brushes:** airbrush (soft edge, flow, build-up, speckle), hard brush / posca /
  pinline pen, and a pinstripe tool that follows a guide curve (rail, outline, tape line)
  at constant width. Straight-line mode for pinstripes. Pen pressure is a later goal.
- **Image tools:** free transform clipped to the board, fit/fill presets (fit deck, fit
  bottom, fill length, mirror across stringer), mesh warp, tile as a pattern.
- **Symmetry:** a _mirror across stringer_ toggle, off by default, remembered per
  layer. Logos are usually asymmetric; stripes usually are not.
- **Undo:** a separate undo stack in this mode (strokes and layer edits), not the
  board's 200-step shape history. The stack stores deltas (strokes, layer property
  changes), not full rasters.
- **Units:** every length shown follows the editor's unit selector (`apps/web/CLAUDE.md`):
  use `fmtLen`/`parseLen`, never a literal suffix.

## Performance and architecture

- Compositing, blending, masking, stroke replay and flattening run in a **module Web
  Worker** on `OffscreenCanvas`, following `useSpecsWorker` (monotonic request ids, drop
  stale responses, synchronous fallback where `Worker`/`OffscreenCanvas` is absent in
  tests and prerender).
- **Dirty-region updates:** a stroke repaints only its bounding rect in the affected
  layer, re-composites that rect, and uploads a sub-rect to the GPU texture.
  `invalidate()` after mutating the texture (`frameloop="demand"`).
- Texture size is capped by device (phone budget), separate from the saved flattened
  resolution. Working resolution follows zoom; saving flattens at 20 px/cm.
- Layer caches keyed by immutable data are `WeakMap`s; image assets are reference
  counted and evicted with the design.
- Layer data is **never** in `AppShell` state; panels subscribe to the graphics store
  themselves (existing pattern in `graphics-store.ts`).

## Layering

```
packages/kernel       layer model, validation, mask/guide geometry, plan↔texture map (pure)
packages/render3d     shader composition, texture upload, finish
packages/render2d     (or new package) flat-canvas viewport reuse
apps/web              Graphics mode UI, worker, IndexedDB, design-project export
packages/io           board.json flattened-image field, migration reader
```

Nothing in `kernel`/`io` imports React, the DOM or Three. The worker owns pixels; the
kernel owns the description of the design. A new **`packages/graphics`** (pure compositing
maths over typed arrays) is preferred over growing `render3d` so the compositor is
testable without a browser; decide at step 1.

## Testing

- **Analytic oracles** for the mapping: for a rectangle-section board of known
  dimensions the plan↔texture map has closed-form values; for a circular-section rail
  the rail-strip arc length is exact. Check C0 and arc-length continuity at both seams,
  and the round trip texture→board→texture to within one texel.
- Blend modes against hand-computed pixel values; gradient stops and interpolation
  against exact colours; mask feather as a known function.
- Stroke replay is deterministic: the same strokes and seed produce byte-identical
  pixels in the worker and the synchronous fallback.
- Migration: every graphics fixture converts and renders identically.
- Characterization: save/load of the flattened image, banner behaviour when layers are
  missing, undo/redo of strokes, design-project export/import round trip.
- e2e: open Graphics mode, pick a gallery style, paint a stroke, save, reload without
  IndexedDB, confirm the locked base layer and banner.
- No tolerances are loosened to pass; stated tolerances live in one named file for this
  feature (texel error, colour error in 8-bit units).

## Documentation (required by the build)

`apps/web/src/docs/registry.ts` and `apps/web/src/pages/docs/Graphics.tsx` must be
rewritten for the new mode: layers, brushes, masks, images, finish, storage and the
missing-layers behaviour. New keyboard shortcuts go in `apps/web/src/shortcuts.ts`.
`docs/design/sidebar.md` is unaffected (this is its own layout, not a sidebar tab).

## Build order

1. **Model + compositor + flat canvas.** Layer model, fill/gradient/shape layers,
   blend and opacity, deck/bottom/rail canvases, flat→3D, own undo, migration of old
   designs. Gallery with Resin tint, Fade, Pinline.
2. **Brushes and masks.** Airbrush/hard brush/pinline, stroke storage, selection and
   tape-line masks, mirror, painting in 3D.
3. **Images and stencils.** Import, transform, fit/fill, tile, mesh warp, stencils, asset
   library, swatch manager.
4. **Material and finish.** Tint/opaque/paint, translucent foam show-through, finish.
5. **Persistence.** IndexedDB working state, flattened image in `board.json`,
   missing-layers banner, design-project export, share-link policy.
6. **Polish.** Remaining gallery styles, rail distortion overlay, pen pressure.

Steps are shippable one at a time; the old panel stays until step 1 can fully replace
it and migration is proven.

## Known failure modes

- **Plan projection stretches** on steep rails; mitigated by the rail strip and the
  distortion overlay, not eliminated. Arc-length mapping is the cause fix.
- **Board edits move the art.** Vector layers follow the outline. Raster `paint` and
  `image` layers are in board coordinates and are re-projected; a large outline change
  can clip them. Proposed: warn before a board edit that would clip painted pixels.
- **Layers are local.** Cleared storage or another machine loses them (see Storage).
- **Phones:** large textures and compositing; the worker and device-capped working
  resolution address this, and `browser-perf.mjs` should record the numbers.

## Open questions (owner decision needed)

1. Are fin and stringer guides and PNG/PDF design exports in v1? Not chosen so far;
   the existing PNG export stays regardless.
2. What do share links carry, given the size limit? The proposal is finish and flat
   colours only.
3. How is a raster layer handled when a board edit moves its region: re-project, warn
   or freeze?
4. Is pen pressure and tablet support in scope after v1?
5. Is the layer data in a new `packages/graphics`, or inside `render3d`?
6. Does the owner accept the plan-projection-plus-rail-strip mapping and its continuity
   claim as written above, or is a true unwrap wanted later?
