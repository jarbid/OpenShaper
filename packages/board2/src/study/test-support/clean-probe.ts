// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the clean-model probe's set-up from today's engine (docs/design/clean-model.md,
 * section 9): today's board read along its outline (`clean-old.ts`), then the design curves
 * fitted to it one by one on a shared knot vector `K` and the net built from them by the rules
 * of `clean-net.ts` (`clean-assemble.ts`, which is the same for any source).
 *
 * This is the route the first probes were measured on. The native route (`clean-native.ts`)
 * hands the same fit the board's authored data instead.
 */
import { curvePoint } from '@openshaper/geom';
import type { NurbsCurve } from '@openshaper/geom';
import { probeFrom } from './clean-assemble';
import type { ProbeBase } from './clean-assemble';
import { denseOutline } from './clean-curves';
import { stationDrops, todayAlong } from './clean-old';
import { halfLayout, evenTaus, siteData } from './fit-layout';
import type { HalfLayout, SiteData } from './fit-layout';
import { kernelOf } from './strip';
import type { Kernel } from './strip';
import { studyBoard } from './boards';
import type { ProbeOptions } from './clean-assemble';

export type { ContourKind, CurveReport, KChoice, ProbeOptions } from './clean-assemble';

export interface Probe extends ProbeBase {
  readonly k: Kernel;
  readonly layout: HalfLayout;
  /** Stage 6's site data on the even samples, used only to seed projections. */
  readonly seeds: SiteData;
}

export function runProbe(o: ProbeOptions): Probe {
  const k = kernelOf(studyBoard(o.board), false);
  const layout = halfLayout(k, {
    taus: [evenTaus(4), ...[1, 2, 3].map(() => evenTaus(4).slice(1))],
  });
  const dense = denseOutline(k, o.spacing ?? 0.05);
  const today = todayAlong(layout, k, o.gs, (x, y, sb) => dense.sAt(x, y, sb), o.panelAt);
  const core = probeFrom(
    {
      board: k.board,
      dense,
      today,
      breaks: layout.breaks,
      drops: (which, gs) => stationDrops(today, k, which, gs),
    },
    o,
  );
  const seeds = siteData(
    layout,
    k,
    layout.samples.filter((i) => i % 2 === 0),
  );
  return { ...core, k, layout, seeds };
}

/** A law's value at `s` (for checks against what the shaper typed). */
export const lawValue = (c: NurbsCurve<1>, s: number): number => curvePoint(c, s);
