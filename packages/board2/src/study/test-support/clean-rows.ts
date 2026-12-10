// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The rows of the Shortboard's gate table (clean-heights.measure.test.ts, part `vizfills`) read off one
 * board's run (clean-run.ts) and one setting's fills: per fill the folds, containment, the four seams' G0
 * and G1, the stringer and the fill against the authored panel (body, E6); per deck and bottom pair the
 * closure and the thickness beside the authored panels and today's mesh. Moved out of
 * clean-family.measure.test.ts, which reads one setting per board, so that clean-sweep.measure.test.ts
 * reads many settings on one run: a row is the same code for both.
 */
import { surfacePoint } from '@openshaper/geom';
import { CLEAN_BUDGET } from './clean-budget';
import { containFace } from './clean-contain';
import { DEG, angleOf, cornersOf, e2, f, foldsOf, normalOf, uGrid } from './clean-gates';
import { againstAuthored, creaseAt, heightOver, lawGradient } from './clean-gates-authored';
import type { Heights } from './clean-heights';
import { MESH, widthAt } from './clean-run';
import type { BoardRun, SeamsFor, Sink } from './clean-run';

const g1 = CLEAN_BUDGET.g1Degrees;

/** One fill's rows (module comment); `onLines` takes the against-the-authored-panel reports. */
export function fillRows(
  run: BoardRun,
  F: Heights,
  seamsFor: SeamsFor,
  { row, attempt }: Sink,
  onLines?: (which: string, lines: string[]) => void,
): void {
  const { half, loop, to, heightOf } = run;
  const w = F.which;
  attempt(`${w} folds and containment`, () => {
    const n = foldsOf(F, half).outside;
    row(`${w} folds (flips + plan-wrong), corner zones included`, `${n}`, '0', n === 0);
    const c = containFace(w, F.surface, loop, 400, 120).outside;
    row(`${w} containment, samples outside`, `${c}`, '0', c === 0);
  });
  attempt(`${w} seams`, () => {
    const seams = seamsFor(F);
    const g0 = Math.max(...seams.map((s) => s.gap));
    row(`${w} G0 along the foot, four seams (cm)`, e2(g0), '1e-9', g0 <= 1e-9);
    for (const [k, side] of [
      [0, '+'],
      [1, '-'],
    ] as const)
      for (const [e, end] of [
        [0, 'nose'],
        [1, 'tail'],
      ] as const) {
        const a = seams[k]!.ends[e]!.out;
        row(
          `${w} side-seam G1 outside cornerZone, ${end} ${side} (deg)`,
          Number.isNaN(a) ? 'not read (wholly inside cornerZone)' : e2(a),
          `${g1}`,
          Number.isNaN(a) ? null : a <= g1,
        );
      }
    row(
      `${w} side-seam G1 over ${g1} deg out to (cm from the corner): nose + / tail + / nose - / tail -`,
      [seams[0]!.ends[0]!, seams[0]!.ends[1]!, seams[1]!.ends[0]!, seams[1]!.ends[1]!]
        .map((x) => f(x.reach, 2))
        .join(' / '),
      'reported',
      null,
    );
    row(
      `${w} side-seam G1 max, corner zones included, plus / minus (deg)`,
      `${e2(seams[0]!.max)} / ${e2(seams[1]!.max)}`,
      'reported',
      null,
    );
    {
      const S = seams[0]!;
      const bins = [1, 3, 6, 12, 25, 50, Infinity];
      const byBin = (end: number): string =>
        bins
          .slice(0, -1)
          .map((lo, b) => {
            let m = -1;
            for (let i = 0; i < S.dist.length; i++)
              if (S.end[i] === end && S.dist[i]! >= lo && S.dist[i]! < bins[b + 1]!)
                m = Math.max(m, S.profile.normalAngle[i]! * DEG);
            return m < 0 ? '-' : e2(m);
          })
          .join(' / ');
      row(
        `${w} side-seam G1 by distance from the corner, plus side (deg); bins 1-3 / 3-6 / 6-12 / 12-25 / 25-50 / 50+ cm`,
        `nose ${byBin(0)}; tail ${byBin(1)}`,
        'reported',
        null,
      );
    }
    for (const [k, end] of [
      [2, 'nose'],
      [3, 'tail'],
    ] as const) {
      const a = seams[k]!.out;
      row(
        `${w} ${end} end-seam G1 outside cornerZone (deg)`,
        Number.isNaN(a) ? 'not read (wholly inside cornerZone)' : e2(a),
        'reported',
        null,
      );
    }
    const cs = cornersOf(F);
    for (const S of seams) {
      if (S.name.startsWith('w=1')) continue;
      let top = -1;
      const kk = S.profile.curvatureMismatch;
      for (let i = 0; i < kk.length; i++)
        if (S.dist[i]! >= CLEAN_BUDGET.cornerZone && (top < 0 || kk[i]! > kk[top]!)) top = i;
      if (top < 0) {
        row(
          `${w} curvature jump peak outside cornerZone, ${S.name} (/cm)`,
          'wholly inside cornerZone',
          'reported',
          null,
        );
        continue;
      }
      const t = S.profile.t[top]!;
      const [u, v] = S.name.startsWith('w=') ? [t, 0] : [S.name.includes('nose') ? F.sN : F.sT, t];
      const q = surfacePoint(F.surface, u, v);
      const [nc, tc] = [0, 1].map((e) =>
        Math.min(...cs.filter((_, j) => j % 2 === e).map(([x, y]) => Math.hypot(q.x - x, q.y - y))),
      );
      row(
        `${w} curvature jump peak outside cornerZone, ${S.name} (/cm)`,
        `${e2(kk[top]!)} at x ${f(q.x, 2)} y ${f(q.y, 2)}; ${f(nc!, 2)} cm from the nose corner, ${f(tc!, 2)} cm from the tail corner`,
        'reported',
        null,
      );
    }
  });
  attempt(`${w} stringer`, () => {
    let m = 0;
    for (const u of uGrid(F.sN, F.sT)) {
      if (Math.min(u - F.sN, F.sT - u) * half < CLEAN_BUDGET.cornerZone) continue;
      m = Math.max(
        m,
        angleOf(normalOf(F.surface, u, 0.5, 'left'), normalOf(F.surface, u, 0.5, 'right')),
      );
    }
    row(`${w} stringer G1, kink outside the corner zones (deg)`, e2(m), `${g1}`, m <= g1);
    const grad = lawGradient(heightOf(w));
    let [cMax, cAt] = [0, 0];
    for (const u of uGrid(F.sN, F.sT, 800)) {
      if (Math.min(u - F.sN, F.sT - u) * half < CLEAN_BUDGET.cornerZone) continue;
      const x = surfacePoint(F.surface, u, 0.5).x;
      const c = creaseAt(grad(x));
      if (c > cMax) [cMax, cAt] = [c, x];
    }
    row(
      `${w} the authored crease across the stringer, largest outside the corner zones (deg)`,
      `${e2(cMax)} at x ${f(cAt, 2)}`,
      'reported',
      null,
    );
  });
  attempt(`${w} against the authored panel`, () => {
    const A = againstAuthored(F, heightOf(w), to, half);
    onLines?.(w, A.lines);
    row(
      `${w} body against the authored panel (cm)`,
      `${e2(A.body)} at ${A.lines[1]!.replace(/^.* cm at /, '')}`,
      `${CLEAN_BUDGET.curveFit}`,
      Math.abs(A.body) <= CLEAN_BUDGET.curveFit,
    );
    const xb = Number(/ at x (-?[\d.]+)/.exec(A.lines[1]!)?.[1]);
    row(
      `${w} the authored crease across the stringer at the body miss's x (deg)`,
      Number.isFinite(xb)
        ? `${e2(creaseAt(lawGradient(heightOf(w))(xb)))} at x ${f(xb, 2)}`
        : 'n/a',
      'reported',
      null,
    );
    // where the misses start: the fill's own edges (G0 with the ring) against the authored panel
    const H = heightOf(w);
    const worstAlong = (pts: [number, number][]): string => {
      let [m, at] = [0, ''];
      for (const [u, v] of pts) {
        const q = surfacePoint(F.surface, u, v);
        const e = q.z - H(q.x, q.y);
        if (Math.abs(e) > Math.abs(m)) [m, at] = [e, `x ${f(q.x, 2)} y ${f(q.y, 2)}`];
      }
      return `${e2(m)} at ${at}`;
    };
    const across = Array.from({ length: 401 }, (_, j) => j / 400);
    const along = Array.from(uGrid(F.sN, F.sT, 800))
      .filter((u) => Math.min(u - F.sN, F.sT - u) * half >= CLEAN_BUDGET.cornerZone)
      .map((u): [number, number] => [u, 0]);
    row(
      `${w} the fill's edges less the authored panel (cm): tail edge / nose edge / side foot outside cornerZone`,
      `${worstAlong(across.map((v): [number, number] => [F.sT, v]))} / ${worstAlong(across.map((v): [number, number] => [F.sN, v]))} / ${worstAlong(along)}`,
      'reported',
      null,
    );
    for (const zone of ['tail', 'nose'] as const) {
      const zs = A.stations.filter((x) => x.name.startsWith(zone));
      const worst = zs.reduce((m, x) => (Math.abs(x.max) > Math.abs(m.max) ? x : m), zs[0]!);
      row(
        `${w} E6 ${zone} stations, largest abs(fill - authored) within 3 cm of the edge, corner zones included (cm)`,
        `${e2(worst.max)} (${worst.name})`,
        `${CLEAN_BUDGET.endThickness}`,
        Math.abs(worst.max) <= CLEAN_BUDGET.endThickness,
      );
    }
    const tip = A.stations.find((x) => x.name === 'nose tip - 0.5')!;
    row(
      `${w} E6 nose tip - 0.5 (cm)`,
      e2(tip.max),
      `${CLEAN_BUDGET.endThickness}`,
      Math.abs(tip.max) <= CLEAN_BUDGET.endThickness,
    );
  });
  row(
    `${w} fill build: time (ms); controls nu x nv`,
    `${f(F.ms, 0)} ms; ${F.surface.u.count} x ${F.surface.v.count}`,
    'reported',
    null,
  );
}

/** The deck and the bottom together: the solid's closure and the thickness (module comment). */
export function pairRows(
  run: BoardRun,
  deck: Heights,
  bottom: Heights,
  seamsFor: SeamsFor,
  { row, attempt }: Sink,
): void {
  const { sec, rr } = run;
  attempt('solid closure', () => {
    let least = Infinity;
    for (const u of uGrid(deck.sN, deck.sT, 400))
      for (let j = 1; j < 20; j++) {
        const v = (0.5 * j) / 20;
        least = Math.min(
          least,
          surfacePoint(deck.surface, u, v).z - surfacePoint(bottom.surface, u, v).z,
        );
      }
    const shared = deck.sN === bottom.sN && deck.sT === bottom.sT;
    const g0 = [deck, bottom].every((F) => Math.max(...seamsFor(F).map((s) => s.gap)) <= 1e-9);
    row(
      'solid closure: the fills share the ring corners, every seam G0, deck over bottom (least deck - bottom inside, cm)',
      `${shared ? 'corners shared' : 'CORNERS DIFFER'}; ${e2(least)}`,
      'shared, > 0',
      shared && least > 0 && g0,
    );
  });
  attempt('thickness', () => {
    const zDeck = heightOver(deck.surface, [deck.sN, deck.sT, 0, 0.5]);
    const zBottom = heightOver(bottom.surface, [bottom.sN, bottom.sT, 0, 0.5]);
    const { top: zRingTop, bottom: zRingBottom } = run.ringHeights();
    // today's mesh at 1/MESH of its face size: its rays, read beside the authored panels
    const R = run.rays();
    if (R.error !== null)
      row(`thickness: the 1/${MESH} mesh's rays`, `EXCEPTION: ${R.error}`, '-', null);
    const rays = R.caster;
    row(
      `thickness: the 1/${MESH} mesh built, rays ready (ms)`,
      rays === null ? 'not built' : f(R.ms, 0),
      'reported',
      null,
    );
    const authored = (x: number, y: number): number =>
      sec.height('deck', x, Math.abs(y)) - sec.height('bottom', x, Math.abs(y));
    const ours = (x: number, y: number): { t: number | null; fills: boolean } => {
      const ay = Math.abs(y);
      const td = zDeck(x, ay);
      const tb = zBottom(x, ay);
      const top = td ?? zRingTop(x, ay);
      const bot = tb ?? zRingBottom(x, ay);
      return {
        t: top !== null && bot !== null ? top - bot : null,
        fills: td !== null && tb !== null,
      };
    };
    const d = rr.half.dense;
    let xTail = Infinity;
    for (const x of d.x) xTail = Math.min(xTail, x);
    const budgetT = CLEAN_BUDGET.endThickness;
    const readAt = (
      pts: [number, number][],
      ringOnly: boolean,
    ): { a: number; r: number; n: number } => {
      let [a, r, n] = [0, 0, 0];
      for (const [x, y] of pts) {
        const o = ours(x, y);
        if (o.t === null || o.fills === ringOnly) continue;
        n++;
        const dv = o.t - authored(x, y);
        if (Math.abs(dv) > Math.abs(a)) a = dv;
        const t = rays === null ? null : rays(x, y);
        if (t !== null && Math.abs(o.t - (t.top - t.bottom)) > Math.abs(r))
          r = o.t - (t.top - t.bottom);
      }
      return { a, r, n };
    };
    const text = (t: { a: number; r: number; n: number }): string =>
      t.n === 0
        ? 'no point'
        : `${e2(t.a)} (${t.n} points; ours less the rays ${rays === null ? 'n/a' : e2(t.r)})`;
    const judge = (t: { a: number; n: number }): boolean | null =>
      t.n === 0 ? null : Math.abs(t.a) <= budgetT;
    for (const dx of [0.1, 0.5, 1, 2, 3]) {
      const x = xTail + dx;
      const wd = widthAt(d, x);
      const pts = Array.from({ length: 61 }, (_, k): [number, number] => [
        x,
        ((wd - 0.1) * k) / 60,
      ]);
      const both = readAt(pts, false);
      row(
        `thickness less the authored panels, tail x ${dx}, inside both fills (cm)`,
        text(both),
        `${budgetT}`,
        judge(both),
      );
      const ring = readAt(pts, true);
      row(
        `thickness less the authored panels, tail x ${dx}, ring only (cm)`,
        text(ring),
        `${budgetT}`,
        judge(ring),
      );
    }
    const pts: [number, number][] = [];
    for (let j = 1; j < d.x.length - 1; j++) {
      if (d.x[j]! > xTail + 3) continue;
      const tx = d.x[j + 1]! - d.x[j - 1]!;
      const ty = d.y[j + 1]! - d.y[j - 1]!;
      const l = Math.hypot(tx, ty);
      pts.push([d.x[j]! - (0.1 * ty) / l, d.y[j]! + (0.1 * tx) / l]);
    }
    const both = readAt(pts, false);
    row(
      'thickness less the authored panels, 1 mm in along the tail, inside both fills (cm)',
      text(both),
      `${budgetT}`,
      judge(both),
    );
    const ring = readAt(pts, true);
    row(
      'thickness less the authored panels, 1 mm in along the tail, ring only (cm)',
      text(ring),
      `${budgetT}`,
      judge(ring),
    );
  });
}
