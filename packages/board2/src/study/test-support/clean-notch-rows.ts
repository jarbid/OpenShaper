// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the rows that only a notched tail has (docs/design/clean-ends.md, section 12.2: the notch as the fill's own edge), read off a heights fill
 * whose tail edge is the notch (`heightsOf` with `tailCorner` and `tailBlend`; clean-notch.ts's plan map, no trim)
 * and added to the Shortboard's table (clean-rows.ts). Per fill: the notch edge (the fill's u = sT seam) by the ring's
 * stretch (what is left of the wing-tip fillet, the notch wall, the crotch) for G0, G1 outside cornerZone and the
 * fill's edge against the authored panel (E6); the stringer all the way to the crotch (it is no corner); a finer
 * det J scan; containment in the foot loop and its tail window. Per deck and bottom pair: the thickness beside the
 * authored panels and today's mesh rays at 0.1, 0.5, 1, 2 and 3 cm in from the outline along the wing tips, walls
 * and crotch, and where the solid is thinnest there (the "no taper to a point" criterion).
 */
import { createScratch, surfaceEvalGridInto, surfacePoint } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { CLEAN_BUDGET } from './clean-budget';
import { distanceToLoop, insideLoop, polygonLoop } from './clean-contain';
import type { PlanLoop } from './clean-contain';
import { stretchesOf } from './clean-ends';
import { DEG, angleOf, e2, f, nearCorner, normalOf, planSign, uGrid } from './clean-gates';
import { heightOver } from './clean-gates-authored';
import type { Heights } from './clean-heights';
import type { BoardRun, SeamsFor, Sink } from './clean-run';
import { foldGrid } from './clean-tips';

const g1 = CLEAN_BUDGET.g1Degrees;
const budgetT = CLEAN_BUDGET.endThickness;

/** What `notchFillRows` needs of the construction: the tail blend's reach (cm) and the notch depth it was set from. */
export interface NotchContext {
  readonly l: number;
  readonly d: number;
}

/** The foot loop of the band's foot row `vFoot` (the plus half nose to tail, then the mirror), as a plan loop. */
export function footLoopOf(band: NurbsSurface, vFoot: number, half: number): PlanLoop {
  const NS = 20001;
  const ss = Float64Array.from({ length: NS }, (_, i) => i / (NS - 1));
  const g = new Float64Array(NS * 9);
  surfaceEvalGridInto(
    band,
    ss,
    Float64Array.of(vFoot),
    1,
    g,
    createScratch({ maxDegree: 3, maxDerivs: 1 }),
  );
  const x = new Float64Array(2 * NS - 2);
  const y = new Float64Array(2 * NS - 2);
  for (let i = 0; i < NS; i++) {
    x[i] = g[9 * i]!;
    y[i] = g[9 * i + 1]!;
  }
  for (let i = 1; i < NS - 1; i++) {
    x[2 * NS - 2 - i] = g[9 * i]!;
    y[2 * NS - 2 - i] = -g[9 * i + 1]!;
  }
  const spacing = half / (NS - 1);
  return polygonLoop(x, y, (spacing * spacing) / (8 * 0.05));
}

/** The ring's stretch kind at w on a fill's tail edge (w and 1 - w are the same stretch). */
function kindOf(run: BoardRun, F: Heights): (w: number) => string {
  const st = stretchesOf(run.rr.half);
  const aT = 1 - F.sT;
  const NAME: Record<string, string> = {
    corner: 'wing-tip fillet (what is left of it)',
    wall: 'notch wall',
    crotch: 'crotch fillet',
    rail: 'rail',
    nose: 'nose',
  };
  return (w) => {
    const s = F.sT + 2 * aT * Math.min(w, 1 - w);
    const k = st.find((x) => s >= x.s0 && s <= x.s1);
    return NAME[k?.kind ?? 'rail']!;
  };
}

/** The plan Jacobian scan: the fold test at every u of the grid plus 0.01 cm steps over the tail window, on 401 w. */
function detScan(
  F: Heights,
  half: number,
  tailCm: number,
): { total: number; bad: number; badIn: number; minDet: number; at: string } {
  const sign = planSign(F.surface);
  const set = new Set<number>();
  for (const t of foldGrid()) set.add(F.sN + (F.sT - F.sN) * t);
  for (let c = 0; c <= tailCm * 100; c++) set.add(F.sT - c / 100 / half);
  const us = Float64Array.from(
    [...set].filter((u) => u >= F.sN && u <= F.sT).sort((a, b) => a - b),
  );
  const NW = 401;
  const ws = Float64Array.from({ length: NW }, (_, j) => j / (NW - 1));
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  let bad = 0;
  let badIn = 0;
  let minDet = Infinity;
  let at = '';
  const CHUNK = 200;
  for (let a = 0; a < us.length; a += CHUNK) {
    const chunk = us.subarray(a, Math.min(us.length, a + CHUNK));
    const out = new Float64Array(chunk.length * NW * 9);
    surfaceEvalGridInto(F.surface, chunk, ws, 1, out, sc);
    for (let i = 0; i < chunk.length; i++)
      for (let j = 0; j < NW; j++) {
        const o = (i * NW + j) * 9;
        const det = (sign * (out[o + 3]! * out[o + 7]! - out[o + 4]! * out[o + 6]!)) / half;
        const inZone = nearCorner(F, out[o]!, out[o + 1]!) < CLEAN_BUDGET.cornerZone;
        if (det <= 0) {
          if (inZone) badIn++;
          else bad++;
        } else if (!inZone && det < minDet) {
          minDet = det;
          at = `x ${f(out[o]!, 2)} y ${f(out[o + 1]!, 2)}, u ${f((F.sT - chunk[i]!) * half, 2)} cm from the tail corner, w ${f(ws[j]!, 3)}`;
        }
      }
  }
  return { total: us.length * NW, bad, badIn, minDet, at };
}

/** Samples of `S` over a window of u and all of v outside `L` by more than the loop's tolerance, and the worst distance. */
function outside(
  S: NurbsSurface,
  L: PlanLoop,
  [u0, u1]: [number, number],
  nu: number,
  nv: number,
): { n: number; samples: number; worst: number } {
  const tol = CLEAN_BUDGET.curveFit + L.sagitta;
  let [n, worst] = [0, 0];
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const p = surfacePoint(S, u0 + ((u1 - u0) * i) / (nu - 1), j / (nv - 1));
      if (insideLoop(L, p.x, p.y)) continue;
      const d = distanceToLoop(L, p.x, p.y);
      if (d > tol) n++;
      worst = Math.max(worst, d);
    }
  return { n, samples: nu * nv, worst };
}

/** One fill's notch rows (module comment). */
export function notchFillRows(
  run: BoardRun,
  F: Heights,
  seamsFor: SeamsFor,
  { row, attempt }: Sink,
  ctx: NotchContext,
): void {
  const { half } = run;
  const w = F.which;
  const kind = kindOf(run, F);
  attempt(`${w} notch edge by stretch`, () => {
    const S = seamsFor(F)[3]!;
    const P = S.profile;
    const by = new Map<
      string,
      { n: number; gap: number; any: number; out: number; outW: number }
    >();
    for (let i = 0; i < P.t.length; i++) {
      const k = kind(P.t[i]!);
      let g = by.get(k);
      if (g === undefined) by.set(k, (g = { n: 0, gap: 0, any: 0, out: NaN, outW: NaN }));
      g.n++;
      g.gap = Math.max(g.gap, P.gap[i]!);
      const a = P.normalAngle[i]! * DEG;
      g.any = Math.max(g.any, a);
      if (S.dist[i]! >= CLEAN_BUDGET.cornerZone && !(a <= g.out)) [g.out, g.outW] = [a, P.t[i]!];
    }
    for (const [k, g] of by) {
      row(`${w} notch edge G0, ${k} (cm)`, e2(g.gap), '1e-9', g.gap <= 1e-9);
      const q = Number.isNaN(g.outW) ? null : surfacePoint(F.surface, F.sT, g.outW);
      row(
        `${w} notch edge G1 outside cornerZone, ${k} (deg)`,
        q === null
          ? 'not read (wholly inside cornerZone)'
          : `${e2(g.out)} at w ${f(g.outW, 4)} (x ${f(q.x, 2)} y ${f(q.y, 2)}; ${f(nearCorner(F, q.x, q.y), 2)} cm from a corner)`,
        `${g1}`,
        q === null ? null : g.out <= g1,
      );
      row(
        `${w} notch edge G1 anywhere, ${k}, corner zones included (deg)`,
        e2(g.any),
        'reported',
        null,
      );
    }
  });
  attempt(`${w} notch edge against the authored panel`, () => {
    const H = run.heightOf(w);
    const worst = new Map<string, { m: number; at: string }>();
    for (let q = 0; q <= 4000; q++) {
      const t = q / 4000;
      const p = surfacePoint(F.surface, F.sT, t);
      const e = p.z - H(p.x, p.y);
      const k = kind(t);
      const cur = worst.get(k);
      if (cur === undefined || Math.abs(e) > Math.abs(cur.m))
        worst.set(k, { m: e, at: `x ${f(p.x, 2)} y ${f(p.y, 2)}` });
    }
    for (const [k, v] of worst)
      row(
        `${w} E6 along the notch edge, ${k}: the fill's edge less the authored panel (cm)`,
        `${e2(v.m)} at ${v.at}`,
        `${budgetT}`,
        Math.abs(v.m) <= budgetT,
      );
  });
  attempt(`${w} stringer to the crotch`, () => {
    let [m, at] = [0, NaN];
    for (const u of uGrid(F.sN, F.sT, 2000)) {
      if ((u - F.sN) * half < CLEAN_BUDGET.cornerZone) continue;
      const a = angleOf(normalOf(F.surface, u, 0.5, 'left'), normalOf(F.surface, u, 0.5, 'right'));
      if (a > m) [m, at] = [a, u];
    }
    const p = Number.isNaN(at) ? null : surfacePoint(F.surface, at, 0.5);
    row(
      `${w} stringer G1 to the crotch (the nose corner zone only), kink (deg)`,
      p === null ? e2(m) : `${e2(m)} at x ${f(p.x, 2)}`,
      `${g1}`,
      m <= g1,
    );
  });
  attempt(`${w} det J scan`, () => {
    const r = detScan(F, half, ctx.l + 15);
    row(
      `${w} plan det J <= 0, samples outside cornerZone (finer scan: grid plus 0.01 cm steps over the last l + 15 cm, 401 w)`,
      `${r.bad} of ${r.total} (inside cornerZone ${r.badIn})`,
      '0',
      r.bad === 0,
    );
    row(
      `${w} plan min det J outside cornerZone (cm per cm of outline per unit w)`,
      `${e2(r.minDet)} at ${r.at}`,
      'reported',
      null,
    );
  });
  attempt(`${w} containment in the foot loop`, () => {
    const L = footLoopOf(run.band, F.vFoot, half);
    const whole = outside(F.surface, L, [F.sN, F.sT], 400, 120);
    const win = outside(F.surface, L, [F.sT - (ctx.l + 10) / half, F.sT], 600, 400);
    row(
      `${w} containment in the foot loop, samples outside: whole fill 400 x 120 / tail window l + 10 cm, 600 x 400`,
      `${whole.n} of ${whole.samples} (worst ${e2(whole.worst)}) / ${win.n} of ${win.samples} (worst ${e2(win.worst)})`,
      '0',
      whole.n === 0 && win.n === 0,
    );
  });
  row(
    `${w} row laws' fit and held-out error (cm); chains: collocation matrices' worst ||A^-1||`,
    `${e2(F.law.fit)} / ${e2(F.law.held)}; ${F.chains.map((c) => `${c.name} ${c.count} controls kappa ${e2(c.kappa)} miss ${e2(c.maxError)}`).join('; ')}`,
    'reported',
    null,
  );
  row(
    `${w} corner redundancy (the dropped collocation rows): worst slope miss (cm/cm) and plan distance from its corner`,
    F.redundancy.length === 0
      ? 'none'
      : F.redundancy
          .map((r) => `${r.corner} ${e2(r.slope)} at ${f(r.fromCorner, 3)} cm`)
          .join('; '),
    'reported',
    null,
  );
}

/** Offsets in from the outline at which the thickness is read (cm): the task's list. */
export const NOTCH_OFFSETS = [0.1, 0.5, 1, 2, 3] as const;

interface Reading {
  n: number;
  nulls: number;
  /** Largest |ours - authored| (signed) and where. */
  a: number;
  aAt: string;
  /** Ours less the rays, largest, signed. */
  r: number;
  /** Deck and bottom alone against the authored panels, largest signed. */
  top: number;
  bot: number;
  /** The thinnest sample: ours, authored, rays. */
  thin: { ours: number; authored: number; rays: number | null; at: string } | null;
}

const blank = (): Reading => ({
  n: 0,
  nulls: 0,
  a: 0,
  aAt: '-',
  r: 0,
  top: 0,
  bot: 0,
  thin: null,
});

/** The thickness along the notched tail, in from the outline (module comment). */
export function notchPairRows(
  run: BoardRun,
  deck: Heights,
  bottom: Heights,
  { row, attempt }: Sink,
): void {
  attempt('thickness in from the notched tail', () => {
    const { sec, rr, loop, half } = run;
    const zDeck = heightOver(deck.surface, [deck.sN, deck.sT, 0, 0.5], 1500, 100);
    const zBottom = heightOver(bottom.surface, [bottom.sN, bottom.sT, 0, 0.5], 1500, 100);
    const { top: zRingTop, bottom: zRingBottom } = run.ringHeights();
    const R = run.rays();
    const rays = R.caster;
    const D = rr.half.dense;
    const st = stretchesOf(rr.half);
    const sKind = (s: number): string => st.find((x) => s >= x.s0 && s <= x.s1)?.kind ?? 'rail';
    const corner = st.find((x) => x.kind === 'corner');
    if (corner === undefined) throw new Error('notchPairRows: no wing-tip fillet on this board');
    const zone = corner.s0 - 2 / half;
    const n = D.x.length;
    for (const d of NOTCH_OFFSETS) {
      const both = blank();
      const ringy = blank();
      for (let j = 1; j < n; j++) {
        if (D.s[j]! < zone) continue;
        const a = Math.max(0, j - 1);
        const b = Math.min(n - 1, j + 1);
        const tx = D.x[b]! - D.x[a]!;
        const ty = D.y[b]! - D.y[a]!;
        const l = Math.hypot(tx, ty);
        const x = D.x[j]! - (d * ty) / l;
        const y = D.y[j]! + (d * tx) / l;
        // the point must lie inside the board and d from the outline (not nearer another stretch of it)
        if (!insideLoop(loop, x, y) || distanceToLoop(loop, x, y) < d - 0.002) continue;
        const ay = Math.abs(y);
        const td = zDeck(x, ay);
        const tb = zBottom(x, ay);
        const top = td ?? zRingTop(x, ay);
        const bot = tb ?? zRingBottom(x, ay);
        const slot = td !== null && tb !== null ? both : ringy;
        if (top === null || bot === null) {
          slot.nulls++;
          continue;
        }
        slot.n++;
        const aTop = sec.height('deck', x, ay);
        const aBot = sec.height('bottom', x, ay);
        const dv = top - bot - (aTop - aBot);
        const where = `x ${f(x, 2)} y ${f(y, 2)} (${sKind(D.s[j]!)})`;
        if (Math.abs(dv) > Math.abs(slot.a)) [slot.a, slot.aAt] = [dv, where];
        if (Math.abs(top - aTop) > Math.abs(slot.top)) slot.top = top - aTop;
        if (Math.abs(bot - aBot) > Math.abs(slot.bot)) slot.bot = bot - aBot;
        const t = rays === null ? null : rays(x, y);
        if (t !== null && Math.abs(top - bot - (t.top - t.bottom)) > Math.abs(slot.r))
          slot.r = top - bot - (t.top - t.bottom);
        if (slot.thin === null || top - bot < slot.thin.ours)
          slot.thin = {
            ours: top - bot,
            authored: aTop - aBot,
            rays: t === null ? null : t.top - t.bottom,
            at: where,
          };
      }
      for (const [tag, r] of [
        ['inside both fills', both],
        ['ring only (or one fill)', ringy],
      ] as const) {
        row(
          `thickness less the authored panels, ${d} cm in from the outline along wing tips, walls and crotch, ${tag} (cm)`,
          r.n === 0
            ? `no point (${r.nulls} off the surfaces)`
            : `${e2(r.a)} at ${r.aAt} (${r.n} points, ${r.nulls} off the surfaces; ours less the rays ${rays === null ? 'n/a' : e2(r.r)}; deck alone ${e2(r.top)}, bottom alone ${e2(r.bot)})`,
          `${budgetT}`,
          r.n === 0 ? null : Math.abs(r.a) <= budgetT,
        );
        if (r.thin !== null)
          row(
            `thinnest sample, ${d} cm in, ${tag}: ours / authored / today's mesh rays (cm)`,
            `${f(r.thin.ours, 4)} / ${f(r.thin.authored, 4)} / ${r.thin.rays === null ? 'n/a' : f(r.thin.rays, 4)} at ${r.thin.at}`,
            'reported',
            null,
          );
      }
    }
  });
}
