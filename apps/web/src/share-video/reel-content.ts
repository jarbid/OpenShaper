// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What the share reel says and where it goes — pure, so it is unit-tested without a
 * browser. The drawing (`reel-draw.ts`) and encoding (`export-reel.ts`) only consume this.
 *
 * Lengths use the editor's unit via `format.ts` (see apps/web/CLAUDE.md); volume is
 * always litres.
 */
import { FIN_SETUP_LABELS, type FinSetup } from '@openshaper/kernel';
import { slugifyName } from '../file-io';
import { fmtLen, fmtVol, type LengthUnit } from '../format';

/**
 * The fixed template — no layout controls. Positions follow the 9:16 launch reels in
 * openshaper_media: headline top-left, content below it, everything inside the Reels safe
 * zones (platform UI covers the top 220 px, bottom 420 px and right 160 px).
 */
export const REEL = {
  width: 1080,
  height: 1920,
  fps: 30,
  seconds: 12,
  safe: { left: 64, right: 1080 - 160, top: 220, bottom: 1920 - 420 },
  /** The board name, as the headline: Bricolage 800, top-left, as large as fits. */
  head: { x: 72, y: 252, maxWidth: 840 },
  /** The board stands nose-up in the left column, under the headline. */
  board: { centreX: 300, centreY: 1000, boardPx: 880 },
  /** Spec rows, then the "Made with OpenShaper" lockup, in the right column. */
  specs: { x: 580, width: 340, top: 600 },
  lockup: { x: 580, top: 1290 },
  /** The URL also runs down the left edge, reading bottom-to-top. */
  url: 'OPENSHAPER.COM',
} as const;

/** The dialog's preview is drawn at this fraction of the real size: cheap, and sharp at 2x. */
export const REEL_PREVIEW_SCALE = 0.4;

export const REEL_FRAMES = REEL.fps * REEL.seconds;

/**
 * Roll angle (radians) of frame `frame` of `total`: exactly one full turn over the clip, so
 * it loops seamlessly (the last frame stops one step short of the first).
 */
export const reelAngle = (frame: number, total: number = REEL_FRAMES): number =>
  (frame / total) * Math.PI * 2;

export interface ReelSpecInput {
  /** Centimetres, as `selectSpecs` reports them. */
  length: number;
  maxWidth: number;
  thickness: number;
  /** cm³ */
  volume: number;
}

export interface ReelSpecRow {
  label: string;
  value: string;
}

/** The rows in the text column: the board's dimensions, volume and fin setup. */
export function reelSpecRows(
  specs: ReelSpecInput,
  units: LengthUnit,
  finSetup: FinSetup,
): ReelSpecRow[] {
  return [
    { label: 'LENGTH', value: fmtLen(specs.length, units) },
    { label: 'WIDTH', value: fmtLen(specs.maxWidth, units) },
    { label: 'THICKNESS', value: fmtLen(specs.thickness, units) },
    { label: 'VOLUME', value: fmtVol(specs.volume) },
    { label: 'FINS', value: FIN_SETUP_LABELS[finSetup] },
  ];
}

/**
 * `<name>-openshaper.mp4`. The stem is `slugifyName`, the same rule every other download in
 * the app uses (lowercase, hyphens, `board` when there is nothing usable), so a board's
 * files sort together and no platform's reserved characters can reach the file name.
 */
export const reelFileName = (name: string): string => `${slugifyName(name)}-openshaper.mp4`;
