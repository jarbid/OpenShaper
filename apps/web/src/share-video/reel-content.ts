// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What the share reel says, where it goes and when it appears — pure, so it is unit-tested
 * without a browser. The drawing (`reel-draw.ts`) and encoding (`export-reel.ts`) only consume
 * this. The look is the launch reel in openshaper_media: the board stands on the right, the
 * name and specs stack on the left, the address runs down the left edge, and everything
 * staggers in over the first two seconds while the board is already rolling.
 */
import { FIN_SETUP_LABELS, type FinSetup } from '@openshaper/kernel';
import { slugifyName } from '../file-io';
import { fmtLen, fmtVol, lengthUnitByKey } from '../format';

/** The fixed template. There are deliberately no layout controls. */
export const REEL = {
  width: 1080,
  height: 1920,
  fps: 30,
  seconds: 12,
  /** The board stands nose-up on the right, as large as the frame allows. */
  board: { centreX: 705, centreY: 900, boardPx: 1215 },
  /** Left column: kicker, name, then five label/value rows. */
  text: {
    x: 113,
    kickerY: 280,
    nameY: 378,
    nameMaxWidth: 460,
    rowsTop: 645,
    rowPitch: 158,
  },
  /** The address runs down the far-left edge, reading top-to-bottom, over a thin rule. */
  url: { text: 'OPENSHAPER.COM', x: 22, y: 300, ruleTop: 855, ruleBottom: 1275 },
  kicker: 'MADE WITH OPENSHAPER.COM',
} as const;

/** The dialog's preview is drawn at this fraction of the real size: cheap, and sharp at 2x. */
export const REEL_PREVIEW_SCALE = 0.4;

export const REEL_FRAMES = REEL.fps * REEL.seconds;

/** The board holds still on its finished turn for this long before the clip ends. */
export const REEL_END_HOLD_SECONDS = 0.3;
export const REEL_END_HOLD_FRAMES = Math.round(REEL.fps * REEL_END_HOLD_SECONDS);

/**
 * Roll angle (radians) of frame `frame` of `total`: one full turn that lands on exactly 2π
 * (the starting pose) with `hold` frames left, then stays there until the clip ends. The
 * default hold is 0.3 s; it is capped so a very short clip still rolls.
 */
export const reelAngle = (
  frame: number,
  total: number = REEL_FRAMES,
  hold: number = REEL_END_HOLD_FRAMES,
): number => {
  const rollFrames = Math.max(1, total - Math.min(hold, total - 1));
  return Math.min(1, frame / rollFrames) * Math.PI * 2;
};

// --- motion ------------------------------------------------------------------

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** Cubic ease-out: fast start, soft landing. */
export const easeOut = (x: number): number => 1 - (1 - clamp01(x)) ** 3;

/** Progress 0→1 of an element that starts at `start` seconds and takes `dur` to settle. */
export const reveal = (t: number, start: number, dur: number): number => easeOut((t - start) / dur);

/** When each element appears, in seconds. The board is on screen and rolling from frame 0. */
export const REVEAL = {
  url: { start: 0, dur: 0.5 },
  head: { start: 0.33, dur: 0.25 },
  rowStart: 0.55,
  rowStep: 0.23,
  rowDur: 0.3,
  /** Pixels an element rises while it fades in. */
  rise: 14,
} as const;

export const rowReveal = (t: number, row: number): number =>
  reveal(t, REVEAL.rowStart + REVEAL.rowStep * row, REVEAL.rowDur);

/** The first moment every element is fully in; from here the text layer never changes. */
export const REEL_SETTLED_AT = REVEAL.rowStart + REVEAL.rowStep * 4 + REVEAL.rowDur;

// --- specs -------------------------------------------------------------------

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

/**
 * Surfboards are specced in feet and inches, so the reel always is — whatever the editor's
 * unit selector says. (A deliberate exception to "lengths follow the toolbar unit": the reel
 * is something you post, and the shaper's standard is the one everyone reads.) Straight
 * quotes become the typographic ’ and ″, and the gap after the foot mark goes: 6’2″.
 */
const FT_IN = lengthUnitByKey('ftin');
export const typographicFtIn = (s: string): string => s.replace(/'\s*/g, '’').replace(/"/g, '″');

/** The five rows: length, width, thickness (ft·in), volume (litres) and fin setup. */
export function reelSpecRows(specs: ReelSpecInput, finSetup: FinSetup): ReelSpecRow[] {
  return [
    { label: 'LENGTH', value: typographicFtIn(fmtLen(specs.length, FT_IN)) },
    { label: 'WIDTH', value: typographicFtIn(fmtLen(specs.maxWidth, FT_IN)) },
    { label: 'THICKNESS', value: typographicFtIn(fmtLen(specs.thickness, FT_IN)) },
    { label: 'VOLUME', value: fmtVol(specs.volume).replace(/L$/, ' L') },
    { label: 'FINS', value: FIN_SETUP_LABELS[finSetup] },
  ];
}

/**
 * `<name>-openshaper.mp4`. The stem is `slugifyName`, the same rule every other download in
 * the app uses (lowercase, hyphens, `board` when there is nothing usable), so a board's
 * files sort together and no platform's reserved characters can reach the file name.
 */
export const reelFileName = (name: string): string => `${slugifyName(name)}-openshaper.mp4`;
