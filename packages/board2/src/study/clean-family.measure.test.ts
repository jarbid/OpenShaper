// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The round-tail family (docs/design/clean-ends.md, sections 9 to 11): the ring and the heights-only
 * fills at the stage-1b defaults (the smooth stringer, the refined U, FILL_BLEND, the device ring),
 * run unchanged and untuned on boards other than the Shortboard, and the Shortboard's gate table
 * (clean-heights.measure.test.ts, part `vizfills`) read off each. A study, run on demand:
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> [CLEAN_FAMILY='["funboard","longboard","mirror"]'] \
 *     pnpm --filter @openshaper/board2 exec vitest run src/study/clean-family.measure.test.ts
 *
 * Per board: its facts first (length, width, tail and nose type, the ring's stretch kinds). A board
 * with a notch, or one that is not a mirror board, is skipped (notched tails have their own probe;
 * the ring joins mirrored halves). A ring or fill refusal (an exception) is recorded as data. Per fill
 * (deck, bottom) the rows are the Shortboard's judged rows against CLEAN_BUDGET, plus the reported
 * ones. An unmet row is reported, never failed: the test fails only if a board leaves no record.
 *
 * Output (in COMPILE_OUT): family.md (facts, a table per board, the judged rows by board), family.json,
 * family-facts.txt, family-lines.txt (the against-the-authored-panel reports per fill).
 * The gate helpers are shared with clean-heights.measure.test.ts: test-support/clean-gates.ts (the study's
 * output, the seams, the folds) and clean-gates-authored.ts (the fill against the authored panel).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { curveLength, curvePoint, surfacePoint } from '@openshaper/geom';

import { beforeAll, expect, it } from 'vitest';
import { studyBoard } from './test-support/boards';
import { kernelOf } from './test-support/strip';
import { RING_LINES, halfLoopOf, runRing, stretchesOf } from './test-support/clean-ends';
import { CLEAN_BUDGET } from './test-support/clean-budget';
import { containFace, planLoopOf } from './test-support/clean-contain';
import { fillCorners } from './test-support/clean-fills';
import { heightsOf } from './test-support/clean-heights';
import type { Heights, HeightsOptions } from './test-support/clean-heights';
import { sectionOf } from './test-support/clean-native';

import { TRIM } from '../params';
import { lawsFromKeys, railsAlong } from '../trim/keys';
import { buildLoop } from '../trim/loop';
import { loopDefOf } from '../trim/outline';
import { buildTrimMesh } from '../trim/solid';
import {
  study,
  OUT,
  emit,
  e2,
  f,
  DEG,
  uGrid,
  normalOf,
  angleOf,
  cornersOf,
  seamsOf,
  foldsOf,
  DEVICE,
} from './test-support/clean-gates';
import type { Seam, GateRow } from './test-support/clean-gates';
import {
  lawGradient,
  rayCaster,
  heightOver,
  againstAuthored,
  creaseAt,
} from './test-support/clean-gates-authored';
import type { Height } from './test-support/clean-gates-authored';

const NAMES = JSON.parse(
  process.env.CLEAN_FAMILY ?? '["funboard","longboard","mirror"]',
) as string[];

// ---------------------------------------------------------------------------------------------
// The round-tail family
// ---------------------------------------------------------------------------------------------

/** The finest of round 5's view meshes, whose rays read the thickness beside the authored panels. */
const MESH = 8;
const g1 = CLEAN_BUDGET.g1Degrees;
const msgOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

interface Facts {
  readonly name: string;
  readonly title: string;
  readonly symmetry: string;
  readonly features: number;
  readonly length: number;
  readonly width: number;
  readonly tail: string;
  readonly nose: string;
  readonly kinds: string;
  readonly keep: boolean;
  readonly why: string;
}

interface BoardRecord {
  readonly name: string;
  readonly facts: Facts | null;
  readonly status: 'measured' | 'skipped' | 'refused';
  /** Why skipped, or the refusal's message verbatim. */
  readonly message: string;
  readonly rows: GateRow[];
}

const RECORDS: BoardRecord[] = [];

/** What the board is: its size, ends and the ring's stretches, and whether this study keeps it. */
function factsOf(name: string): Facts {
  const board = studyBoard(name);
  const half = halfLoopOf(board);
  const d = half.dense;
  let length = 0;
  let width = 0;
  for (let j = 0; j < d.x.length; j++) {
    length = Math.max(length, d.x[j]!);
    width = Math.max(width, 2 * d.y[j]!);
  }
  const widthAt = (x0: number): number => {
    let w = 0;
    for (let j = 1; j < d.x.length; j++) {
      const [xa, xb] = [d.x[j - 1]!, d.x[j]!];
      if ((xa - x0) * (xb - x0) <= 0 && xa !== xb)
        w = Math.max(w, d.y[j - 1]! + ((x0 - xa) / (xb - xa)) * (d.y[j]! - d.y[j - 1]!));
    }
    return w;
  };
  const stretches = stretchesOf(half);
  const kinds = stretches.map((s) => s.kind);
  const knots = board.outline.plus.knots;
  const first = knots[0]!;
  const last = knots[knots.length - 1]!;
  const notched = first.p[0] > 0 || kinds.includes('wall') || kinds.includes('crotch');
  const tail = notched
    ? `notched (first knot at x ${f(first.p[0], 2)}; stretches ${kinds.join(', ')})`
    : first.smooth === false
      ? `corner tail (tail knot not smooth, corners.tail radius ${board.corners.tail} cm; half width ${f(widthAt(1), 2)} at 1 cm, ${f(widthAt(5), 2)} at 5 cm)`
      : `round tail (smooth tail knot; half width ${f(widthAt(1), 2)} at 1 cm, ${f(widthAt(5), 2)} at 5 cm)`;
  const nose =
    last.smooth === false
      ? `blunt nose (nose knot not smooth, corners.nose radius ${board.corners.nose} cm; half width ${f(widthAt(length - 1), 2)} at 1 cm, ${f(widthAt(length - 5), 2)} at 5 cm from the tip)`
      : `round nose (smooth nose knot; half width ${f(widthAt(length - 1), 2)} at 1 cm, ${f(widthAt(length - 5), 2)} at 5 cm from the tip)`;
  const mirror = board.symmetry === 'mirror';
  return {
    name,
    title: board.meta.name,
    symmetry: board.symmetry,
    features: board.features.length,
    length,
    width,
    tail,
    nose,
    kinds: stretches.map((s) => `${s.kind} [${f(s.s0, 3)}, ${f(s.s1, 3)}]`).join(', '),
    keep: !notched && mirror,
    why: notched
      ? 'notched tail'
      : mirror
        ? ''
        : 'not a mirror board (the ring joins mirrored halves)',
  };
}

const factsLine = (a: Facts): string =>
  `${a.name} ("${a.title}"): symmetry ${a.symmetry}, ${a.features} bottom features, length ${f(a.length, 2)} cm, width ${f(a.width, 2)} cm; tail: ${a.tail}; nose: ${a.nose}; ring stretches (nose to tail, in s of the half outline): ${a.kinds}; ${a.keep ? 'KEPT' : `SKIPPED (${a.why})`}`;

/** The ring and the heights-only fills on one board; `rows` fills as it goes, so an exception keeps what was read. */
function measure(name: string, rows: GateRow[]): void {
  const row = (n: string, value: string, budget: string, met: boolean | null): void => {
    rows.push({ name: n, value, budget, met });
  };
  // a measurement that throws is data: its row says so, the others go on
  const attempt = (label: string, fn: () => void): void => {
    try {
      fn();
    } catch (e) {
      row(label, `EXCEPTION: ${msgOf(e)}`, '-', null);
    }
  };
  const board = studyBoard(name);
  const rr = runRing({ board: name, ...RING_LINES, contours: 'lines', ...DEVICE });
  row(
    'ring build: native + ring (ms)',
    `${f(rr.ms.native, 0)} + ${f(rr.ms.ring, 0)}`,
    'reported',
    null,
  );
  const to = Math.max(...rr.half.dense.x);
  const sec = sectionOf(board, 0, to);
  const half = curveLength(rr.pb.O).value;
  const loop = planLoopOf(board);
  const band = rr.ring.band;
  row(
    'ring band controls u x v (the fills start from this u)',
    `${band.u.count} x ${band.v.count}`,
    'reported',
    null,
  );
  const heightOf =
    (which: 'deck' | 'bottom'): Height =>
    (x, y) =>
      sec.height(which, x, y);
  const base = (which: 'deck' | 'bottom'): HeightsOptions => ({
    which,
    gs: RING_LINES.gs,
    height: heightOf(which),
    halfLength: half,
    across: lawGradient(heightOf(which)),
  });
  attempt('fill corners', () => {
    const [sN, sT] = fillCorners(rr.pb.O);
    const pN = curvePoint(rr.pb.O, sN);
    const pT = curvePoint(rr.pb.O, sT);
    row(
      'fill corners (fillCorners): tail corner x, y; nose corner x, y (cm); the nose corner from the tip; s nose / s tail; half outline',
      `tail ${f(pT.x, 3)}, ${f(pT.y, 3)}; nose ${f(pN.x, 3)}, ${f(pN.y, 3)}; ${f(to - pN.x, 3)} cm from the tip; s ${f(sN, 4)} / ${f(sT, 4)}; ${f(half, 2)} cm`,
      'reported',
      null,
    );
  });
  const fills: Heights[] = [];
  for (const which of ['deck', 'bottom'] as const)
    attempt(`${which} fill`, () => {
      fills.push(heightsOf(band, rr.pb.O, base(which)));
    });
  const seamCache = new Map<Heights, Seam[]>();
  const seamsFor = (F: Heights): Seam[] => {
    let s = seamCache.get(F);
    if (s === undefined) seamCache.set(F, (s = seamsOf(F)));
    return s;
  };
  for (const F of fills) {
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
        const [u, v] = S.name.startsWith('w=')
          ? [t, 0]
          : [S.name.includes('nose') ? F.sN : F.sT, t];
        const q = surfacePoint(F.surface, u, v);
        const [nc, tc] = [0, 1].map((e) =>
          Math.min(
            ...cs.filter((_, j) => j % 2 === e).map(([x, y]) => Math.hypot(q.x - x, q.y - y)),
          ),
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
      for (const l of A.lines) emit('family-lines.txt', `${name} ${w}:${l}`);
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

  const deck = fills.find((F) => F.which === 'deck');
  const bottom = fills.find((F) => F.which === 'bottom');
  if (deck === undefined || bottom === undefined) {
    row('solid closure and thickness', 'not read: a fill was refused (above)', '-', null);
    return;
  }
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
    const zRingTop = heightOver(band, [0, 1, 1, 2], 2000, 40);
    const zRingBottom = heightOver(band, [0, 1, 2, 3], 2000, 40);
    // today's mesh at 1/MESH of its face size: its rays, read beside the authored panels
    const t0 = performance.now();
    const rays = (() => {
      try {
        const K = kernelOf(board, false);
        const plus = railsAlong(board.rails.plus);
        const minus = board.rails.minus !== undefined ? railsAlong(board.rails.minus) : plus;
        const l = buildLoop(loopDefOf(board.outline, board.corners), {
          spacingMax: TRIM.spacingMax / MESH,
        });
        const fine = buildTrimMesh(
          l,
          lawsFromKeys(l, plus, minus),
          K.built.panels,
          TRIM.viewGrid / MESH,
          { deckRows: TRIM.deckRows * MESH, tuckRows: TRIM.tuckRows * MESH },
        );
        return rayCaster(fine.positions, fine.indices);
      } catch (e) {
        row(`thickness: the 1/${MESH} mesh's rays`, `EXCEPTION: ${msgOf(e)}`, '-', null);
        return null;
      }
    })();
    row(
      `thickness: the 1/${MESH} mesh built, rays ready (ms)`,
      rays === null ? 'not built' : f(performance.now() - t0, 0),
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
    const widthAt = (x0: number): number => {
      let wd = 0;
      for (let j = 1; j < d.x.length; j++) {
        const [xa, xb] = [d.x[j - 1]!, d.x[j]!];
        if ((xa - x0) * (xb - x0) <= 0 && xa !== xb)
          wd = Math.max(wd, d.y[j - 1]! + ((x0 - xa) / (xb - xa)) * (d.y[j]! - d.y[j - 1]!));
      }
      return wd;
    };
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
      const wd = widthAt(x);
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

const cellOf = (r: GateRow | undefined): string =>
  r === undefined ? '-' : r.met === null ? r.value : `${r.value} ${r.met ? '(met)' : '(NOT met)'}`;

const tableOf = (rows: readonly GateRow[]): string[] => [
  '| Row | Value | Budget | Met |',
  '| --- | --- | --- | --- |',
  ...rows.map(
    (r) =>
      `| ${r.name} | ${r.value} | ${r.budget} | ${r.met === null ? 'reported' : r.met ? 'met' : '**NOT met**'} |`,
  ),
];

/**
 * The Shortboard's gate table (clean-heights.measure.test.ts, part `vizfills`) in its own grouping:
 * the combined rows count once (folds, containment, G0, the stringer), the side-seam G1 is the plus
 * side's four ends, the thickness is read inside both fills at x 0.1 to 3 and 1 mm in, and ring only
 * at x 0.1 and 1 mm in. This table's minus-side ends and its ring-only readings at x 0.5 to 3 are extras.
 */
function vizGroups(rows: readonly GateRow[]): { name: string; met: boolean | null }[] {
  const sides = ['deck', 'bottom'] as const;
  const groups: [string, RegExp][] = [
    ['folds', /folds/],
    ['containment', /containment/],
    ['G0', /G0 along the foot/],
    ['closure', /solid closure/],
    ...sides.flatMap((w): [string, RegExp][] => [
      [`${w} G1 nose +`, new RegExp(`^${w} side-seam G1 outside cornerZone, nose \\+`)],
      [`${w} G1 tail +`, new RegExp(`^${w} side-seam G1 outside cornerZone, tail \\+`)],
    ]),
    ['stringer', /stringer G1/],
    ['deck body', /^deck body/],
    ['bottom body', /^bottom body/],
    ...sides.flatMap((w): [string, RegExp][] => [
      [`${w} E6 tail`, new RegExp(`^${w} E6 tail`)],
      [`${w} E6 nose`, new RegExp(`^${w} E6 nose stations`)],
      [`${w} E6 nose tip`, new RegExp(`^${w} E6 nose tip`)],
    ]),
    ...[0.1, 0.5, 1, 2, 3].map((x): [string, RegExp] => [
      `thickness x ${x}`,
      new RegExp(`tail x ${x}, inside both fills`),
    ]),
    ['thickness 1 mm', /1 mm in along the tail, inside both fills/],
    ['ring only x 0.1', /tail x 0\.1, ring only/],
    ['ring only 1 mm', /1 mm in along the tail, ring only/],
  ];
  return groups.map(([name, re]) => {
    const judged = rows.filter((r) => re.test(r.name) && r.met !== null);
    return { name, met: judged.length === 0 ? null : judged.every((r) => r.met === true) };
  });
}

function render(): string {
  const out: string[] = ['# The round-tail family', ''];
  for (const r of RECORDS) {
    const judged = r.rows.filter((x) => x.met !== null);
    const unmet = judged.filter((x) => x.met === false).map((x) => x.name);
    out.push(`## ${r.name}: ${r.status}${r.message === '' ? '' : ` (${r.message})`}`, '');
    if (r.facts !== null) out.push(factsLine(r.facts), '');
    if (r.rows.length > 0) {
      const vg = vizGroups(r.rows).filter((g) => g.met !== null);
      const vgUnmet = vg.filter((g) => g.met === false).map((g) => g.name);
      out.push(
        `Judged rows met: ${judged.length - unmet.length} of ${judged.length}; not met: ${unmet.join('; ') || 'none'}`,
        `In the Shortboard table's own grouping (vizfills): met ${vg.length - vgUnmet.length} of ${vg.length}; not met: ${vgUnmet.join('; ') || 'none'}`,
        '',
        ...tableOf(r.rows),
        '',
      );
    }
  }
  const read = RECORDS.filter((r) => r.rows.length > 0);
  const names: string[] = [];
  for (const r of read)
    for (const x of r.rows) if (x.met !== null && !names.includes(x.name)) names.push(x.name);
  out.push(
    '## Judged rows by board',
    '',
    `| Row | ${read.map((r) => r.name).join(' | ')} |`,
    `| --- |${read.map(() => ' --- |').join('')}`,
    ...names.map(
      (n) => `| ${n} | ${read.map((r) => cellOf(r.rows.find((x) => x.name === n))).join(' | ')} |`,
    ),
    '',
  );
  return out.join('\n');
}

function writeOutputs(): void {
  if (OUT === undefined) {
    console.log(render());
    return;
  }
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'family.md'), render());
  writeFileSync(join(OUT, 'family.json'), JSON.stringify(RECORDS, null, 1));
}

study('the round-tail family: the ring and the heights-only fills at the defaults', () => {
  beforeAll(() => {
    if (OUT === undefined) return;
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, 'family-facts.txt'), '');
    writeFileSync(join(OUT, 'family-lines.txt'), '');
  });
  for (const name of NAMES)
    it(`${name}: facts, then the ring and both fills`, () => {
      const rows: GateRow[] = [];
      let facts: Facts | null = null;
      let rec: BoardRecord;
      try {
        facts = factsOf(name);
        emit('family-facts.txt', factsLine(facts));
        if (!facts.keep) rec = { name, facts, status: 'skipped', message: facts.why, rows };
        else {
          measure(name, rows);
          rec = { name, facts, status: 'measured', message: '', rows };
        }
      } catch (e) {
        // a refusal is data: its message, verbatim, and the rows read before it
        emit('family-facts.txt', `${name}: REFUSED: ${msgOf(e)}`);
        rec = { name, facts, status: 'refused', message: msgOf(e), rows };
      }
      RECORDS.push(rec);
      writeOutputs();
      expect(RECORDS.some((r) => r.name === name)).toBe(true);
    }, 3_600_000);
});
