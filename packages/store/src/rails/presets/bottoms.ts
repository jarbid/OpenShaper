// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The bottom's pick list: the usual runs of concave, vee and channels from nose to tail. Where each contour runs is a share
 * of the board's length from the tail, so a choice fits any board, and its depth is held to what the board's thickness allows
 * (`addContour`). The numbers are those of `docs/design/feature-presets.md` 6; the channels' width and spacing are this
 * project's own, because no source gives them.
 */
import type { RailsBoard } from '@openshaper/board2';
import type { FeatureParams } from '../../sections/features';
import {
  addContour,
  contourDepth,
  contourExtent,
  setContourParams,
  type ContourKind,
} from '../contours';
import { featureKindOf } from '../../sections/features';
import { lengthOf, unlessSame, type PresetList } from './preset';

export type BottomPresetId =
  | 'flat'
  | 'single'
  | 'single-double'
  | 'single-double-vee'
  | 'single-vee'
  | 'vee'
  | 'nose-vee'
  | 'four-channels'
  | 'six-channels';

/** One contour of a choice: its kind, where it runs (shares of the length from the tail), its depth (cm) and its sizes. */
type Run = readonly [
  kind: ContourKind,
  from: number,
  to: number,
  depth: number,
  params?: FeatureParams,
];

/** A single concave is this share of the bottom's half width wide; one under the nose is set in from the rails. */
const WIDE = { width: 0.8 };
const NOSE = { width: 0.75 };

const RUNS: Readonly<Record<BottomPresetId, readonly Run[]>> = {
  flat: [],
  single: [['single-concave', 0, 0.8, 0.3, WIDE]],
  'single-double': [
    ['single-concave', 0.25, 0.8, 0.3, WIDE],
    ['double-concave', 0, 0.45, 0.3],
  ],
  'single-double-vee': [
    ['single-concave', 0.25, 0.8, 0.3, WIDE],
    ['double-concave', 0, 0.45, 0.3],
    ['vee', 0.02, 0.2, 0.3],
  ],
  'single-vee': [
    ['single-concave', 0.3, 0.8, 0.3, WIDE],
    ['vee', 0.03, 0.35, 0.5],
  ],
  vee: [['vee', 0.03, 0.4, 0.5]],
  'nose-vee': [
    ['single-concave', 0.62, 0.95, 0.4, NOSE],
    ['vee', 0.03, 0.35, 0.4],
  ],
  'four-channels': [['channels', 0.07, 0.35, 0.5, { count: 2, width: 2.4, pitch: 3.2 }]],
  'six-channels': [['channels', 0.07, 0.35, 0.5, { count: 3, width: 2, pitch: 2.8 }]],
};

/** A single concave whose middle is past this share of the length is under the nose. */
const NOSE_FROM = 0.65;

function apply(doc: RailsBoard, id: BottomPresetId): RailsBoard {
  const L = lengthOf(doc);
  let next: RailsBoard = { ...doc, features: [] };
  for (const [kind, from, to, depth, params] of RUNS[id]) {
    next = addContour(next, kind, { from: from * L, to: to * L, depth });
    if (params) next = setContourParams(next, next.features.at(-1)!.id, params);
  }
  return unlessSame(doc, next);
}

/** The contours the board has, by kind and by where a single concave is; a contour that is off or has no depth is not there. */
function read(doc: RailsBoard): BottomPresetId | null {
  const has = { single: 0, nose: 0, double: 0, vee: 0, channels: 0 };
  let grooves = 0;
  for (const f of doc.features) {
    if (!f.enabled || contourDepth(f) === 0) continue;
    const kind = featureKindOf(f);
    if (kind === 'single-concave') {
      const { from, to } = contourExtent(f);
      if ((from + to) / 2 > NOSE_FROM * lengthOf(doc)) has.nose++;
      else has.single++;
    } else if (kind === 'double-concave') has.double++;
    else if (kind === 'vee') has.vee++;
    else {
      has.channels++;
      grooves = f.kind === 'channels' ? f.count : 0;
    }
  }
  const is = (single: number, nose: number, double: number, vee: number, channels: number) =>
    has.single === single &&
    has.nose === nose &&
    has.double === double &&
    has.vee === vee &&
    has.channels === channels;
  if (is(0, 0, 0, 0, 0)) return 'flat';
  if (is(1, 0, 0, 0, 0)) return 'single';
  if (is(1, 0, 1, 0, 0)) return 'single-double';
  if (is(1, 0, 1, 1, 0)) return 'single-double-vee';
  if (is(1, 0, 0, 1, 0)) return 'single-vee';
  if (is(0, 0, 0, 1, 0)) return 'vee';
  if (is(0, 1, 0, 1, 0)) return 'nose-vee';
  if (is(0, 0, 0, 0, 1))
    return grooves === 2 ? 'four-channels' : grooves === 3 ? 'six-channels' : null;
  return null;
}

export const BOTTOM_PRESETS: PresetList<BottomPresetId> = {
  name: 'Bottom',
  choices: [
    { id: 'flat', label: 'Flat', note: 'No contour. Simple, fast and predictable.' },
    {
      id: 'single',
      label: 'Single concave',
      note: 'One shallow hollow from the front third back to the tail. Lift and speed.',
    },
    {
      id: 'single-double',
      label: 'Single to double',
      note: 'A single concave that splits in two under the fins. The usual shortboard bottom.',
    },
    {
      id: 'single-double-vee',
      label: 'Single to double, vee tail',
      note: 'The same, with a short vee behind the fins to help it roll from rail to rail.',
    },
    {
      id: 'single-vee',
      label: 'Single with vee tail',
      note: 'A hollow in front for speed, and a vee behind that makes a wider board easy to turn.',
    },
    {
      id: 'vee',
      label: 'Flat with vee tail',
      note: 'Flat in front, with a vee under the fins. Smooth rail to rail: longboards, mid-lengths and retro fish.',
    },
    {
      id: 'nose-vee',
      label: 'Nose concave, vee tail',
      note: 'A hollow under the nose holds it up for noseriding, and the vee helps the tail turn.',
    },
    {
      id: 'four-channels',
      label: 'Four channels',
      note: 'Two grooves each side through the tail. Hold and drive in clean waves.',
    },
    {
      id: 'six-channels',
      label: 'Six channels',
      note: 'Three grooves each side. More bite, and more sensitive to chop.',
    },
  ],
  apply,
  read,
};
