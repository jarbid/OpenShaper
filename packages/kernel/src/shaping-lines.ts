// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The lines a shaper reads a board by, lying on the one surface definition: the rail
 * apex (widest point of each section), the deck edge and the tuck (where the profile
 * has turned 45° from flat on the deck / bottom side), and inset lines at a chosen
 * plan distance from the outline.
 *
 * Built from the same `loftRing` the mesh and the section guides use, so a line and the
 * hull agree to the micron. Each is returned per rail so a view can show one side.
 */
import { getLength, type BezierBoard } from './board';
import { loftRing, ringHalf } from './loft';
import { CUTOUT_EPS, cachedOutlineSegments, hasTailCutout, yInOut } from './outline-cutout';
import { classifyHalfRing } from './ring-classify';
import { bottomZAt, deckZAt, outlineInsetPointAt } from './surface';
import type { GuidePoint } from './guides';

export type ShapingLineKind = 'apex' | 'deckEdge' | 'tuck' | 'inset';
export type RailSide = 'left' | 'right';

export interface ShapingLine {
  kind: ShapingLineKind;
  side: RailSide;
  /** Plan inset (cm) of an `inset` line. */
  inset?: number;
  points: GuidePoint[];
}

export interface ShapingLineOptions {
  /** Stations along the length (default 120). */
  stations?: number;
  /** Points around each section ring (default 96: apex and tuck are read off it). */
  ringSteps?: number;
  /** Plan insets (cm) for the user-added lines. */
  insets?: readonly number[];
}

/** Apex, deck-edge and tuck points of one half section (bottom centre → deck centre). */
export function sectionLandmarks(
  ys: readonly number[],
  zs: readonly number[],
): { apex: [number, number]; tuck: [number, number]; deckEdge: [number, number] } {
  let ia = 0;
  for (let i = 1; i < ys.length; i++) if (ys[i]! > ys[ia]!) ia = i;
  const tuck = classifyHalfRing(ys, zs);
  // The deck side is the same walk from the deck centreline, flipped so "up" is "down".
  const ysR = [...ys].reverse();
  const zsR = zs.map((z) => -z).reverse();
  const deck = classifyHalfRing(ysR, zsR);
  return {
    apex: [ys[ia]!, zs[ia]!],
    tuck: [tuck.tuckY, tuck.tuckZ],
    deckEdge: [deck.tuckY, -deck.tuckZ],
  };
}

export function shapingLines(board: BezierBoard, opts: ShapingLineOptions = {}): ShapingLine[] {
  const length = getLength(board);
  if (!Number.isFinite(length) || length <= 0) return [];
  const stations = Math.max(8, Math.floor(opts.stations ?? 120));
  const ringSteps = Math.max(24, Math.floor(opts.ringSteps ?? 96));
  const half = ringHalf(ringSteps);
  const cutout = hasTailCutout(board.outline);
  const segments = cutout ? cachedOutlineSegments(board.outline) : null;

  const acc: Record<'apex' | 'deckEdge' | 'tuck', { left: GuidePoint[]; right: GuidePoint[] }> = {
    apex: { left: [], right: [] },
    deckEdge: { left: [], right: [] },
    tuck: { left: [], right: [] },
  };
  const eps = Math.min(0.5, length * 1e-3);
  for (let s = 0; s < stations; s++) {
    const x = eps + ((length - 2 * eps) * s) / (stations - 1);
    const ring = loftRing(board, x, ringSteps);
    if (!ring) continue;
    // Right half: bottom centreline → deck centreline.
    const ys = ring.slice(0, half).map((v) => Math.abs(v.y));
    const zs = ring.slice(0, half).map((v) => v.z);
    // A swallow/fish notch maps [0, yOut] onto [yIn, yOut], exactly as the mesh does.
    let map = (y: number): number => y;
    if (segments) {
      const { yIn, yOut } = yInOut(segments, x);
      if (yIn > CUTOUT_EPS && yOut > yIn) map = (y) => yIn + (y * (yOut - yIn)) / yOut;
    }
    const lm = sectionLandmarks(ys, zs);
    for (const kind of ['apex', 'deckEdge', 'tuck'] as const) {
      const [y, z] = lm[kind];
      if (!Number.isFinite(y) || !Number.isFinite(z)) continue;
      acc[kind].right.push({ x, y: map(y), z });
      acc[kind].left.push({ x, y: -map(y), z });
    }
  }

  const out: ShapingLine[] = [];
  for (const kind of ['apex', 'deckEdge', 'tuck'] as const) {
    for (const side of ['right', 'left'] as const) {
      if (acc[kind][side].length > 1) out.push({ kind, side, points: acc[kind][side] });
    }
  }

  // Inset lines: a plan-view parallel to the outline, lying on the deck (a rail line a
  // shaper pencils on the blank). Both rails, the same surface.
  for (const inset of opts.insets ?? []) {
    if (!(inset > 0)) continue;
    const right: GuidePoint[] = [];
    const left: GuidePoint[] = [];
    for (let s = 0; s < stations; s++) {
      const x = eps + ((length - 2 * eps) * s) / (stations - 1);
      const p = outlineInsetPointAt(board, x, inset);
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || p.y <= 0) continue;
      const zd = deckZAt(board, p.x, p.y);
      const zb = bottomZAt(board, p.x, p.y);
      if (!Number.isFinite(zd) || !Number.isFinite(zb)) continue;
      right.push({ x: p.x, y: p.y, z: zd });
      left.push({ x: p.x, y: -p.y, z: zd });
    }
    if (right.length > 1) {
      out.push({ kind: 'inset', side: 'right', inset, points: right });
      out.push({ kind: 'inset', side: 'left', inset, points: left });
    }
  }
  return out;
}
