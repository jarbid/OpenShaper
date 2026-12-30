// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A board's surface with its channels cut in (docs/design/core-channels.md, 4): the strips of the bottom, and the rail
 * over the channels that run off the tail. They share their edges, so they are made together.
 */
import { boundaryCurve, splitSurface, surfacePoint } from '@openshaper/geom';
import type { ClampedCurve } from '@openshaper/geom';
import type { NamedFace } from '../clean/faces';
import type { ChannelledBottom } from '../clean/finish';
import { madeUp, outAt } from './channels';
import type { ChannelFace, Channels } from './channels';
import type { ChannelKnots } from './knots';
import { chooseMouths, joinsOf as joinsOver, piecesOver, planMouths } from './mouth';
import type { Rail } from './mouth';
import { chooseStrips, cutsOf, joinsOf, planStrips, stripsOn } from './strips';
import type { Uncut } from './strips';

export interface ChannelParts {
  readonly bottom: ChannelledBottom;
  /** The rail over them, nose to tail. */
  readonly over: readonly NamedFace[];
  readonly knots: ChannelKnots;
  /** The most they are off the exact shape, cm. `null` where the knots were kept. */
  readonly miss: number | null;
}

const nameOf = ({ channel, name }: ChannelFace): string => `channel ${channel + 1} ${name}`;

/** `held`: the knots of an earlier build, kept if the set was made up the same way. */
export function channelParts(
  board: Uncut & Rail,
  channels: Channels,
  held?: ChannelKnots,
): ChannelParts {
  const { band, bottom, height } = board;
  const of = madeUp(channels);
  const kept = held?.of === of ? held : undefined;
  const cuts = cutsOf(board, channels);
  // the rail over them first, for their floors end on it
  const mouths = channels.end === null ? planMouths(board, height, channels, cuts.front.u) : null;
  const rail =
    mouths &&
    (kept?.mouths
      ? {
          pieces: mouths.channels.map((faces, i) =>
            piecesOver(board, faces, mouths.deepest, kept.mouths![i]!),
          ),
          knots: kept.mouths,
          miss: 0,
        }
      : chooseMouths(board, mouths));
  const pieces = [...(rail?.pieces ?? [])].reverse().flat();
  const plan = planStrips(
    board,
    channels,
    cuts,
    mouths && {
      exits: mouths.exits,
      mouths: pieces.map((q) => boundaryCurve(q, 'v1') as ClampedCurve<3>).reverse(),
    },
  );
  const { strips, knots, miss } = kept
    ? { strips: stripsOn(plan, kept.strips), knots: kept.strips, miss: 0 }
    : chooseStrips(plan);

  const [front, rest] = splitSurface(bottom.surface, 'u', cuts.front.u);
  const back = cuts.back && splitSurface(rest, 'u', cuts.back.u)[1];
  const nameAt = (i: number): string => {
    const { face } = strips[i]!;
    if (face) return nameOf(face);
    if (i === 0) return 'centre strip';
    return i === strips.length - 1 ? 'outer strip' : `flat ${strips[i - 1]!.face!.channel + 1}`;
  };
  return {
    bottom: {
      front: { ...bottom, surface: front, sT: cuts.front.u },
      back: back && { ...bottom, surface: back, sN: cuts.back!.u },
      strips: strips.map(({ surface }, i) => {
        const [first, end] = plan.strips[i]!.ends;
        return { name: nameAt(i), surface, front: first.on, end: end.on };
      }),
      lips: channels.lines.flatMap((line, i) => {
        if (!line.lip) return [];
        const { start, end } = channels;
        const last = end ?? surfacePoint(strips[i]!.surface, 1, 0).x;
        return [[last, outAt(line, last), start, outAt(line, start)] as const];
      }),
      corner: plan.corner,
      joins: [...joinsOf(plan, strips), ...pieces.flatMap((q) => joinsOver(q, band))],
    },
    over: [...channels.faces]
      .reverse()
      .flatMap((face, i) =>
        pieces[i] ? [{ name: `rail over ${nameOf(face)}`, surface: pieces[i] }] : [],
      ),
    knots: { of, strips: knots, mouths: rail && rail.knots },
    miss: kept ? null : Math.max(miss, rail?.miss ?? 0),
  };
}
