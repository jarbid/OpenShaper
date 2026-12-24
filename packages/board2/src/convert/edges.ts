// SPDX-License-Identifier: GPL-3.0-or-later
/** The hard edges of an old board, and the rail that is left where one was drawn as a rail that is hardly there. */
import { CONVERSION } from '../clean/budget';
import type { PanelName } from '../core/heights';
import { amountAt, runOf } from '../core/run';
import { hardened } from '../core/section';
import type { HardEdge } from '../core/types';
import type { Along } from './along';
import type { OldBoard, OldSection } from './old-board';
import { quartersOf } from './rail';

const { thin, usual, fade, near } = CONVERSION.edge;

/** How hard the rail's join with a panel is, 0 to 1, by what the new engine makes of a hard one. */
function hardOf(s: OldSection, seam: PanelName): number {
  const smooth = quartersOf(s)(seam, s.rail);
  const angleTo = (z: number): number => Math.atan((z - smooth.edge) / smooth.width);
  const own = angleTo(smooth.corner);
  const hard = (angleTo(s.corner[seam]) - own) / (angleTo(hardened(smooth, 1).corner) - own);
  return Math.min(1, Math.max(0, hard));
}

/** Where a tail edge that follows the fins fades and ends, as the editor has it, or null where there is no pair of them. */
function behindFins({ fins, length }: OldBoard): readonly [fade: number, end: number] | null {
  const pairs = fins?.fins.filter((f) => f.where === 'pair') ?? [];
  if (pairs.length === 0) return null;
  const front = Math.max(...pairs.map((f) => f.at * length + f.base)) / length;
  return [front, Math.min(1, front + fade / length)];
}

/** The hard edges, and the board's sections with the rail that is left beside them. */
export function edgesOf(
  old: OldBoard,
  { at, sections, length }: Along,
): { readonly edges: readonly HardEdge[]; readonly sections: readonly OldSection[] } {
  const inside = sections.flatMap((s, i) => (at[i]! > 0 && at[i]! < 1 ? [{ s, t: at[i]! }] : []));
  const edges: HardEdge[] = old.edges.map(({ seam, places }) => {
    const [, full, fades] = places;
    const off = (t: number): number => Math.max(full - t, t - fades, 0);
    const least = Math.min(...inside.map(({ t }) => off(t)));
    const hard = inside.flatMap(({ s, t }) => (off(t) === least ? [hardOf(s, seam)] : []));
    const middle = (Math.min(...hard) + Math.max(...hard)) / 2;
    return { seam, hard: Number(middle.toFixed(2)), places };
  });
  // a tuck of a millimetre at the tail is an edge that was drawn as a rail
  const wider = (cm: number): number => sections.findIndex((s) => s.rail.tuck > cm);
  const [first, last] = [wider(thin), wider(usual)];
  const none = first >= 0 && at[first]! * length < CONVERSION.room;
  let beside = sections;
  if (!none && !edges.some((e) => e.seam === 'bottom' && e.places[0] === 0)) {
    const fades = first < 0 ? 1 : at[first]!;
    const gone = last < 0 ? 1 : Math.min(1, Math.max(at[last]!, fades + CONVERSION.room / length));
    edges.push({ seam: 'bottom', hard: 1, places: [0, 0, fades, gone] });
    // there the rail is the one from where that edge is gone, with the edge on it
    const { tuck, tuckShape } =
      last < 0 ? { ...sections[0]!.rail, tuck: usual } : sections[last]!.rail;
    const run = runOf([0, 0, fades, gone], 1);
    beside = sections.map((s, i) => {
      if (last >= 0 && i >= last) return s;
      const rail = { ...s.rail, tuck, tuckShape };
      const { corner } = hardened(quartersOf(s)('bottom', rail), amountAt(run, at[i]!)[0]);
      return { ...s, rail, corner: { ...s.corner, bottom: corner } };
    });
  }
  const fins = behindFins(old);
  return {
    edges: edges.map((e) => {
      const [start, full, fades, gone] = e.places;
      if (!fins || e.seam !== 'bottom' || start > 0 || full > 0) return e;
      const off = Math.max(Math.abs(fades - fins[0]), Math.abs(gone - fins[1])) * length;
      return off <= near ? { ...e, places: [0, 0, ...fins], follows: 'fins' } : e;
    }),
    sections: beside,
  };
}
