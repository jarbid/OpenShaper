// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * `@openshaper/board2/convert`: an old board as one of the new engine (docs/design/old-boards.md). A document of the older
 * editor is read here; the boards of BoardCAD, Shape3D and SurfCAD are read by `readKernel` in `../classic`.
 */
export { convert } from './convert';
export type { Converted } from './convert';
export { readDocument } from './document';
export type { ReadDocument } from './document';
