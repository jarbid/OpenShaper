// SPDX-License-Identifier: GPL-3.0-or-later
/** The hard edges of an old board: on record, drawn into its sections, or drawn as a rail that is hardly there. */
import { CONVERSION } from '../clean/budget';
import type { PanelName } from '../core/heights';
import { amountAt, runOf } from '../core/run';
import { hardened } from '../core/section';
import type { HardEdge } from '../core/types';
import type { Along } from './along';
import type { OldBoard, OldSection } from './old-board';
import { quartersOf } from './rail';

const { thin, usual, fade, near } = CONVERSION.edge;

/** The angle that the rail leaves a panel at, radians, and the one it would have if it were fully hard. */
function anglesOf(s: OldSection, seam: PanelName): readonly [is: number, most: number] {
  const smooth = quartersOf(s)(seam, s.rail);
  const angleTo = (z: number): number => Math.atan((z - smooth.edge) / smooth.width);
  const own = angleTo(smooth.corner);
  return [angleTo(s.corner[seam]) - own, angleTo(hardened(smooth, 1).corner) - own];
}

/** How hard that is to the new engine, 0 to 1. */
function hardOf(s: OldSection, seam: PanelName): number {
  const [is, most] = anglesOf(s, seam);
  return Math.min(1, Math.max(0, is / most));
}

/**
 * The edges that were drawn into the sections: where the rail leaves a panel at a corner for longer than an edge takes to
 * fade. Two are one if they have no room to fade between them. `free`: where on the bottom the edge at the tail is gone.
 */
function drawnIn({ at, sections, length }: Along, free: number): OldBoard['edges'] {
  const [long, room] = [fade / length, CONVERSION.room / length];
  return (['bottom', 'deck'] as const).flatMap((seam) => {
    const from = seam === 'bottom' ? free : 0;
    const runs: [first: number, last: number][] = [];
    sections.forEach((s, i) => {
      const t = at[i]! < room ? 0 : at[i]! > 1 - room ? 1 : at[i]!;
      if (from > 0 && t < from + room) return;
      // a rail without any width has no angle
      if (!(Math.abs(anglesOf(s, seam)[0]) >= CONVERSION.corner.turn)) return;
      const run = runs.at(-1);
      if (run && t - run[1] < 2 * long) run[1] = t;
      else runs.push([t, t]);
    });
    return runs
      .filter(([first, last]) => last - first > long)
      .map(([first, last]) => ({
        seam,
        places: [Math.max(from, first - long), first, last, Math.min(1, last + long)] as const,
      }));
  });
}

/** Where a tail edge that follows the fins fades and ends, as the editor has it, or null where none stands beside the stringer. */
function behindFins({ fins, length }: OldBoard): readonly [fade: number, end: number] | null {
  const beside = fins?.fins.filter((f) => f.where !== 'centre') ?? [];
  if (beside.length === 0) return null;
  const front = Math.max(...beside.map((f) => f.at * length + f.base)) / length;
  return [front, Math.min(1, front + fade / length)];
}

/** The hard edges, and the board's sections with the rail that is left beside them. */
export function edgesOf(
  old: OldBoard,
  along: Along,
): { readonly edges: readonly HardEdge[]; readonly sections: readonly OldSection[] } {
  const { at, sections, length } = along;
  // a tuck of a millimetre at the tail is an edge that was drawn as a rail
  const wider = (cm: number): number => sections.findIndex((s) => s.rail.tuck > cm);
  const [first, last] = [wider(thin), wider(usual)];
  const none = first >= 0 && at[first]! * length < CONVERSION.room;
  const fades = first < 0 ? 1 : at[first]!;
  const gone = last < 0 ? 1 : Math.min(1, Math.max(at[last]!, fades + CONVERSION.room / length));
  const tail = !none && !old.edges.some((e) => e.seam === 'bottom' && e.places[0] < gone);
  const others = old.edges.length > 0 ? old.edges : drawnIn(along, tail ? gone : 0);
  const inside = sections.flatMap((s, i) => (at[i]! > 0 && at[i]! < 1 ? [{ s, t: at[i]! }] : []));
  const edges: HardEdge[] = others.map(({ seam, places }) => {
    const [, full, fades] = places;
    const off = (t: number): number => Math.max(full - t, t - fades, 0);
    const least = Math.min(...inside.map(({ t }) => off(t)));
    const hard = inside.flatMap(({ s, t }) => (off(t) === least ? [hardOf(s, seam)] : []));
    const middle = (Math.min(...hard) + Math.max(...hard)) / 2;
    return { seam, hard: Number(middle.toFixed(2)), places };
  });
  let beside = sections;
  if (tail) {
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
