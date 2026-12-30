/**
 * draw.ts exports two categories of symbols:
 *  - Pure data: `defaultStyle`, `DrawStyle` (testable without a canvas).
 *  - Canvas-bound functions: `drawSpline`, `drawControlPoints`, `clear`.
 *
 * The canvas-bound functions call CanvasRenderingContext2D methods; we test them
 * with a minimal stub that records calls, without needing a real canvas / jsdom.
 * `defaultStyle` is tested as a pure value.
 */
import {
  board,
  crossSection,
  defaultFinConfig,
  knot,
  resolveFins,
  splineFromKnots,
  vec2,
} from '@openshaper/kernel';
import { describe, expect, it, vi } from 'vitest';
import {
  clear,
  defaultStyle,
  drawApexHeight,
  drawFeatureDepth,
  drawControlPoints,
  COMB_STEP_COLOR,
  drawCurvatureComb,
  drawFinsPlan,
  drawGrid,
  drawGhostSpline,
  drawMeasureCursor,
  drawSectionMarkers,
  drawSpline,
  fillTextUpright,
  gridStep,
  hitFin,
  hitSectionMarker,
  SECTION_MARKER_HANDLE_OFFSET,
} from './draw';
import type { Vec2 } from '@openshaper/kernel';
import { worldToScreen, type Viewport } from './viewport';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build a minimal CanvasRenderingContext2D stub that records path/draw calls. */
function makeCtx() {
  const calls: string[] = [];
  const ctx = {
    strokeStyle: '',
    fillStyle: '',
    lineWidth: 0,
    lineCap: '',
    lineJoin: '',
    globalAlpha: 1,
    save: vi.fn(() => calls.push('save')),
    restore: vi.fn(() => calls.push('restore')),
    beginPath: vi.fn(() => calls.push('beginPath')),
    closePath: vi.fn(() => calls.push('closePath')),
    moveTo: vi.fn((_x: number, _y: number) => calls.push('moveTo')),
    lineTo: vi.fn((_x: number, _y: number) => calls.push('lineTo')),
    bezierCurveTo: vi.fn(() => calls.push('bezierCurveTo')),
    setLineDash: vi.fn(() => calls.push('setLineDash')),
    rect: vi.fn(() => calls.push('rect')),
    fillText: vi.fn((_t: string, _x: number, _y: number) => calls.push('fillText')),
    // Only `fillTextUpright` uses these, and only on a turned pane.
    translate: vi.fn((_x: number, _y: number) => calls.push('translate')),
    rotate: vi.fn((_a: number) => calls.push('rotate')),
    measureText: vi.fn((t: string) => ({ width: t.length * 6 })),
    canvas: { width: 600, height: 300 },
    stroke: vi.fn(() => calls.push('stroke')),
    arc: vi.fn(() => calls.push('arc')),
    fill: vi.fn(() => calls.push('fill')),
    fillRect: vi.fn(() => calls.push('fillRect')),
  } as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

const VP: Viewport = { scale: 2, originX: 100, originY: 200 };

const makeSpline = () =>
  splineFromKnots([
    knot(vec2(0, 0), vec2(0, 0), vec2(10, 0)),
    knot(vec2(50, 0), vec2(40, 0), vec2(60, 0)),
    knot(vec2(100, 0), vec2(90, 0), vec2(100, 0)),
  ]);

// ---------------------------------------------------------------------------
// cross-section markers
// ---------------------------------------------------------------------------

describe('cross-section markers', () => {
  const marker = { pos: 25, index: 2, active: false };
  const height = 240;
  const screenX = worldToScreen(VP, vec2(marker.pos, 0)).x;

  it('draws a diamond handle at the top and bottom of every marker', () => {
    const { ctx } = makeCtx();
    drawSectionMarkers(ctx, [marker], VP, height);

    expect(ctx.fill).toHaveBeenCalledTimes(2);
    expect(ctx.closePath).toHaveBeenCalledTimes(2);
  });

  it('hits either diamond without turning the whole vertical guide into a hit target', () => {
    expect(
      hitSectionMarker([marker], VP, { x: screenX, y: SECTION_MARKER_HANDLE_OFFSET }, height),
    ).toEqual(marker);
    expect(
      hitSectionMarker(
        [marker],
        VP,
        { x: screenX, y: height - SECTION_MARKER_HANDLE_OFFSET },
        height,
      ),
    ).toEqual(marker);
    expect(hitSectionMarker([marker], VP, { x: screenX, y: height / 2 }, height)).toBeNull();
  });

  it('promotes a hovered marker to the active cyan treatment without thickening it', () => {
    const { ctx } = makeCtx();
    drawSectionMarkers(ctx, [marker], VP, height, marker.index);

    expect(ctx.strokeStyle).toBe('#22D3EE');
    expect(ctx.lineWidth).toBe(1);
  });

  it('draws the position chip only for the marker being dragged', () => {
    const other = { pos: 60, index: 3, active: false };
    const { ctx } = makeCtx();
    drawSectionMarkers(ctx, [marker, other], VP, height, null, marker.index, {
      index: marker.index,
      handle: 'bottom',
      text: '25.0 cm',
    });

    expect(ctx.fillText).toHaveBeenCalledTimes(1);
    expect(ctx.fillText).toHaveBeenCalledWith('25.0 cm', expect.any(Number), expect.any(Number));
  });

  it('puts the chip beside whichever grip is being dragged', () => {
    const chipY = (handle: 'top' | 'bottom') => {
      const { ctx } = makeCtx();
      drawSectionMarkers(ctx, [marker], VP, height, null, marker.index, {
        index: marker.index,
        handle,
        text: '25.0 cm',
      });
      return vi.mocked(ctx.fillText).mock.calls[0]![2] as number;
    };

    // Each chip sits on its grip's row, not in a fixed corner.
    expect(chipY('top')).toBe(SECTION_MARKER_HANDLE_OFFSET);
    expect(chipY('bottom')).toBe(height - SECTION_MARKER_HANDLE_OFFSET);
  });

  it('flips the chip to the left of the line when it would overflow the canvas', () => {
    const nearRightEdge = { pos: 99, index: 4, active: false };
    const x = worldToScreen(VP, vec2(nearRightEdge.pos, 0)).x;
    const { ctx } = makeCtx();
    drawSectionMarkers(ctx, [nearRightEdge], VP, height, null, nearRightEdge.index, {
      index: nearRightEdge.index,
      handle: 'top',
      text: 'a label long enough to overhang the right-hand edge of the canvas',
    });

    const [, chipX] = vi.mocked(ctx.fillText).mock.calls[0]!;
    expect(chipX).toBeLessThan(x);
  });

  it('draws no chip when nothing is being dragged', () => {
    const { ctx } = makeCtx();
    drawSectionMarkers(ctx, [marker], VP, height, null, marker.index);
    expect(ctx.fillText).not.toHaveBeenCalled();
  });

  it('draws a focused marker with an orange diamond and 1px highlighted line', () => {
    const { ctx } = makeCtx();
    drawSectionMarkers(ctx, [marker], VP, height, null, marker.index);

    expect(ctx.fillStyle).toBe('#F97316');
    expect(ctx.strokeStyle).toBe('#22D3EE');
    expect(ctx.lineWidth).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// defaultStyle
// ---------------------------------------------------------------------------

describe('defaultStyle', () => {
  it('is a valid style object with all required fields', () => {
    expect(defaultStyle.curve).toBeTruthy();
    expect(defaultStyle.handleLine).toBeTruthy();
    expect(defaultStyle.point).toBeTruthy();
    expect(defaultStyle.pointCorner).toBeTruthy();
    expect(defaultStyle.pointSelected).toBeTruthy();
    expect(defaultStyle.tangent).toBeTruthy();
    expect(defaultStyle.tangentSelected).toBeTruthy();
    expect(defaultStyle.curveWidth).toBeGreaterThan(0);
  });

  it('uses marker orange for selections and green for persistent corners', () => {
    expect(defaultStyle.pointSelected).toBe('#F97316');
    expect(defaultStyle.tangentSelected).toBe('#F97316');
    expect(defaultStyle.pointCorner).toBe('#22C55E');
  });
});

// ---------------------------------------------------------------------------
// clear
// ---------------------------------------------------------------------------

describe('clear', () => {
  it('calls fillRect with the provided dimensions', () => {
    const { ctx, calls } = makeCtx();
    clear(ctx, 800, 600);
    expect(calls).toContain('fillRect');
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 800, 600);
  });

  it('sets fillStyle to the default background', () => {
    const { ctx } = makeCtx();
    clear(ctx, 100, 100);
    expect(ctx.fillStyle).toBe('#0A1424');
  });

  it('accepts a custom background color', () => {
    const { ctx } = makeCtx();
    clear(ctx, 100, 100, '#ff0000');
    expect(ctx.fillStyle).toBe('#ff0000');
  });
});

// ---------------------------------------------------------------------------
// drawSpline
// ---------------------------------------------------------------------------

describe('drawSpline', () => {
  it('traces one native cubic Bézier per spline segment', () => {
    const { ctx, calls } = makeCtx();
    drawSpline(ctx, makeSpline(), VP, defaultStyle);
    expect(calls).toContain('beginPath');
    expect(calls).toContain('moveTo');
    expect(ctx.bezierCurveTo).toHaveBeenCalledTimes(2);
    expect(ctx.bezierCurveTo).toHaveBeenNthCalledWith(1, 120, 200, 180, 200, 200, 200);
    expect(ctx.bezierCurveTo).toHaveBeenNthCalledWith(2, 220, 200, 280, 200, 300, 200);
    expect(ctx.lineTo).not.toHaveBeenCalled();
    expect(calls).toContain('stroke');
  });

  it.each(['live', 'reference'] as const)(
    'transforms curved control points for live and reference splines',
    (kind) => {
      const spline = splineFromKnots([
        knot(vec2(0, 1), vec2(0, 1), vec2(10, 20)),
        knot(vec2(50, 3), vec2(40, 30), vec2(50, 3)),
      ]);
      const { ctx } = makeCtx();
      if (kind === 'live')
        drawSpline(ctx, spline, VP, defaultStyle, { mirrorY: true, mirrorX: true });
      else drawGhostSpline(ctx, spline, VP, { mirrorY: true, mirrorX: true });
      expect(vi.mocked(ctx.moveTo).mock.calls).toEqual([
        [100, 198],
        [100, 202],
        [100, 198],
      ]);
      expect(vi.mocked(ctx.bezierCurveTo).mock.calls).toEqual([
        [120, 160, 180, 140, 200, 194],
        [120, 240, 180, 260, 200, 206],
        [80, 160, 20, 140, 0, 194],
      ]);
      expect(ctx.lineTo).not.toHaveBeenCalled();
      expect(ctx.stroke).toHaveBeenCalledTimes(3);
    },
  );

  it('draws two paths when mirrorY is true', () => {
    const { ctx } = makeCtx();
    drawSpline(ctx, makeSpline(), VP, defaultStyle, { mirrorY: true });
    // Two beginPath calls: one for the original, one for the mirror
    expect(ctx.beginPath).toHaveBeenCalledTimes(2);
    expect(ctx.stroke).toHaveBeenCalledTimes(2);
  });

  it('draws two paths when mirrorX is true', () => {
    const { ctx } = makeCtx();
    drawSpline(ctx, makeSpline(), VP, defaultStyle, { mirrorX: true });
    expect(ctx.beginPath).toHaveBeenCalledTimes(2);
  });

  it('draws three paths when both mirrorX and mirrorY are true (identity + one per axis)', () => {
    // reflections() = [identity, flipY?, flipX?] — there is no diagonal (-x,-y)
    // quadrant, so enabling both axes yields 3 strokes, not 4. (In the app a given
    // editor only ever enables one axis; both-true is just the documented edge case.)
    const { ctx } = makeCtx();
    drawSpline(ctx, makeSpline(), VP, defaultStyle, { mirrorX: true, mirrorY: true });
    expect(ctx.beginPath).toHaveBeenCalledTimes(3);
  });

  it('draws nothing for a zero-segment (single-knot) spline', () => {
    const { ctx, calls } = makeCtx();
    const s = splineFromKnots([knot(vec2(0, 0), vec2(0, 0), vec2(0, 0))]);
    drawSpline(ctx, s, VP, defaultStyle);
    expect(calls).not.toContain('stroke');
  });
});

// ---------------------------------------------------------------------------
// drawControlPoints
// ---------------------------------------------------------------------------

describe('drawControlPoints', () => {
  it('draws arcs for all knot endpoints and tangent handles', () => {
    const { ctx } = makeCtx();
    const s = makeSpline(); // 3 knots
    drawControlPoints(ctx, s, VP, defaultStyle, null);
    // Each knot: 2 tangent arcs + 1 endpoint arc = 3 arcs × 3 knots = 9
    expect(ctx.arc).toHaveBeenCalledTimes(9);
    expect(ctx.fill).toHaveBeenCalledTimes(9);
  });

  it('does not throw when selectedIndex is out of range', () => {
    const { ctx } = makeCtx();
    expect(() => drawControlPoints(ctx, makeSpline(), VP, defaultStyle, 99)).not.toThrow();
  });

  it('draws handle lines between tangent handles and endpoints', () => {
    const { ctx } = makeCtx();
    drawControlPoints(ctx, makeSpline(), VP, defaultStyle, null);
    // 3 knots × 1 line per knot (prev-end-next) → 3 stroke() calls
    expect(ctx.stroke).toHaveBeenCalledTimes(3);
  });

  it('enlarges only the hovered tangent handle', () => {
    const { ctx } = makeCtx();
    drawControlPoints(ctx, makeSpline(), VP, defaultStyle, null, undefined, 'end', {
      index: 1,
      kind: 'next',
    });

    const radii = vi.mocked(ctx.arc).mock.calls.map((call) => call[2]);
    expect(radii[4]).toBe(3); // middle knot's prev handle
    expect(radii[5]).toBeGreaterThan(3); // middle knot's hovered next handle
  });

  it('adds a bar across each locked handle, and nothing for a free knot', () => {
    const { ctx } = makeCtx();
    const s = splineFromKnots([
      knot(vec2(0, 0), vec2(0, 0), vec2(10, 0)),
      knot(vec2(50, 0), vec2(40, 0), vec2(60, 0), true, false, {
        prev: vec2(-1, 0),
        next: vec2(1, 0),
      }),
      knot(vec2(100, 0), vec2(90, 0), vec2(100, 0)),
    ]);
    drawControlPoints(ctx, s, VP, defaultStyle, null);
    // 3 handle lines (one per knot), plus one bar per locked handle of the middle knot.
    expect(ctx.stroke).toHaveBeenCalledTimes(5);
  });

  it("joins a collapsed locked handle's bar to its point, along the lock", () => {
    const { ctx } = makeCtx();
    const s = splineFromKnots([
      knot(vec2(0, 0), vec2(0, 0), vec2(10, 0)),
      // next collapsed onto the point, but locked pointing up and to the right
      knot(vec2(50, 0), vec2(40, 0), vec2(50, 0), false, false, {
        next: vec2(Math.SQRT1_2, Math.SQRT1_2),
      }),
    ]);
    drawControlPoints(ctx, s, VP, defaultStyle, null);
    const end = worldToScreen(VP, vec2(50, 0));
    // Screen y runs down, so "up and to the right" is +x, −y, 12 px out from the point.
    const guide = vi
      .mocked(ctx.lineTo)
      .mock.calls.find(
        ([x, y]) =>
          Math.abs(x - (end.x + 12 * Math.SQRT1_2)) < 1e-9 &&
          Math.abs(y - (end.y - 12 * Math.SQRT1_2)) < 1e-9,
      );
    expect(guide).toBeDefined();
  });

  describe('points the blank holds', () => {
    const FIXED = { x: true, y: true };
    const HEIGHT_ONLY = { x: true, y: false };
    const FREE = { x: false, y: false };

    it('rings a fixed point and draws nothing for a free one', () => {
      const { ctx } = makeCtx();
      drawControlPoints(ctx, makeSpline(), VP, defaultStyle, null, undefined, 'end', null, [
        FIXED,
        FREE,
        FREE,
      ]);
      // 9 filled dots, plus one ring round the first point …
      expect(ctx.arc).toHaveBeenCalledTimes(10);
      const end = worldToScreen(VP, vec2(0, 0));
      expect(vi.mocked(ctx.arc).mock.calls[0]!.slice(0, 3)).toEqual([end.x, end.y, 9]);
      // … stroked once, on top of the three handle lines.
      expect(ctx.stroke).toHaveBeenCalledTimes(4);
    });

    it('points chevrons along the axis a height-only point can still move on', () => {
      const { ctx } = makeCtx();
      drawControlPoints(ctx, makeSpline(), VP, defaultStyle, null, undefined, 'end', null, [
        FREE,
        HEIGHT_ONLY,
        FREE,
      ]);
      expect(ctx.arc).toHaveBeenCalledTimes(9); // no ring
      expect(ctx.stroke).toHaveBeenCalledTimes(4);
      // The two chevron tips sit 11 px straight above and below the point on screen.
      const end = worldToScreen(VP, vec2(50, 0));
      const tips = vi
        .mocked(ctx.lineTo)
        .mock.calls.filter(([x]) => Math.abs(x - end.x) < 1e-9)
        .map(([, y]) => y - end.y);
      expect(tips).toEqual(expect.arrayContaining([-11, 11]));
    });

    it('keeps the ring clear of a large or hovered point', () => {
      const { ctx } = makeCtx();
      // Size 10, hovered: the point is drawn 15.5 px across its radius.
      drawControlPoints(
        ctx,
        makeSpline(),
        VP,
        defaultStyle,
        null,
        10,
        'end',
        { index: 0, kind: 'end' },
        [FIXED, FREE, FREE],
      );
      const ring = vi.mocked(ctx.arc).mock.calls[0]![2];
      expect(ring).toBeGreaterThan(10 * 1.55);
    });

    it("puts the chevrons beyond a locked handle's bar on the same axis", () => {
      const { ctx } = makeCtx();
      const s = splineFromKnots([
        knot(vec2(0, 0), vec2(0, 0), vec2(10, 0)),
        // An upright apex with its handles locked upright: the bars sit on the chevrons' axis.
        knot(vec2(50, 0), vec2(50, -10), vec2(50, 10), true, false, {
          prev: vec2(0, -1),
          next: vec2(0, 1),
        }),
        knot(vec2(100, 0), vec2(90, 0), vec2(100, 0)),
      ]);
      drawControlPoints(ctx, s, VP, defaultStyle, null, undefined, 'end', null, [
        FREE,
        HEIGHT_ONLY,
        FREE,
      ]);
      const end = worldToScreen(VP, vec2(50, 0));
      // Chevron tips: the lineTo points on the axis other than the point and the handle tips.
      const out = vi
        .mocked(ctx.lineTo)
        .mock.calls.filter(([x]) => Math.abs(x - end.x) < 1e-9)
        .map(([, y]) => Math.abs(y - end.y))
        .filter((d) => d > 0 && d !== 20);
      expect(Math.min(...out)).toBeGreaterThan(12);
    });

    it('is drawn by nothing but the holds passed in', () => {
      const { ctx } = makeCtx();
      drawControlPoints(ctx, makeSpline(), VP, defaultStyle, null, undefined, 'end', null, null);
      expect(ctx.arc).toHaveBeenCalledTimes(9);
      expect(ctx.stroke).toHaveBeenCalledTimes(3);
    });
  });

  it('renders a corner endpoint as a square with its permanent corner style', () => {
    const { ctx } = makeCtx();
    const s = splineFromKnots([
      knot(vec2(0, 0), vec2(-5, 0), vec2(5, 0), false),
      knot(vec2(50, 0), vec2(45, 0), vec2(55, 0), true),
    ]);
    drawControlPoints(ctx, s, VP, defaultStyle, null);

    expect(ctx.fillRect).toHaveBeenCalled();
    expect(defaultStyle.pointCorner).not.toBe(defaultStyle.point);
  });
});

// ---------------------------------------------------------------------------
// drawCurvatureComb
// ---------------------------------------------------------------------------

/** Records the (x,y) of every moveTo/lineTo so quill geometry can be inspected. */
function makeRecordingCtx() {
  const moves: { x: number; y: number }[] = [];
  const lines: { x: number; y: number }[] = [];
  const rings: { x: number; y: number }[] = [];
  const ops: { op: 'M' | 'L'; x: number; y: number; style: string }[] = [];
  /** Each path as stroked or filled: its points and the style it was drawn with. */
  const paths: { kind: 'stroke' | 'fill'; style: string; pts: { x: number; y: number }[] }[] = [];
  let current: { x: number; y: number }[] = [];
  const ctx = {
    strokeStyle: '',
    fillStyle: '',
    lineWidth: 0,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(() => {
      current = [];
    }),
    closePath: vi.fn(),
    moveTo: vi.fn((x: number, y: number) => {
      moves.push({ x, y });
      ops.push({ op: 'M', x, y, style: String(ctx.strokeStyle) });
      current.push({ x, y });
    }),
    lineTo: vi.fn((x: number, y: number) => {
      lines.push({ x, y });
      ops.push({ op: 'L', x, y, style: String(ctx.strokeStyle) });
      current.push({ x, y });
    }),
    arc: vi.fn((x: number, y: number) => rings.push({ x, y })),
    stroke: vi.fn(() =>
      paths.push({ kind: 'stroke', style: String(ctx.strokeStyle), pts: current }),
    ),
    fill: vi.fn(() => paths.push({ kind: 'fill', style: String(ctx.fillStyle), pts: current })),
  } as unknown as CanvasRenderingContext2D & { strokeStyle: string; fillStyle: string };
  /**
   * Quills in draw order: a moveTo followed by exactly one lineTo (envelopes and the
   * comb's filled area run on), in the comb's colour (step marks are amber).
   */
  const quills = () =>
    ops.flatMap((o, i) =>
      o.op === 'M' &&
      o.style !== COMB_STEP_COLOR &&
      ops[i + 1]?.op === 'L' &&
      ops[i + 2]?.op !== 'L'
        ? [{ base: o, tip: ops[i + 1]! }]
        : [],
    );
  /** Amber step marks, each as its two ends. */
  const steps = () =>
    paths
      .filter((p) => p.kind === 'stroke' && p.style === COMB_STEP_COLOR)
      .map((p) => ({ a: p.pts[0]!, z: p.pts[1]! }));
  const fills = () => paths.filter((p) => p.kind === 'fill');
  return { ctx, moves, lines, rings, quills, steps, fills };
}

/** Quill lengths in px: the first `count` moveTo/lineTo pairs are the quills. */
const quillLengths = (r: ReturnType<typeof makeRecordingCtx>, count: number) =>
  r.moves.slice(0, count).map((m, i) => Math.hypot(r.lines[i]!.x - m.x, r.lines[i]!.y - m.y));

describe('drawCurvatureComb', () => {
  // An arc-like outline half (half-width vs length): convex everywhere, bulging up, so
  // quill tips sit ABOVE the curve.
  const arc = () =>
    splineFromKnots([
      knot(vec2(0, 0), vec2(0, 0), vec2(10, 8)),
      knot(vec2(50, 20), vec2(35, 20), vec2(65, 20)),
      knot(vec2(100, 0), vec2(90, 8), vec2(100, 0)),
    ]);
  // Point-symmetric S-bend: one inflection at (50, 0).
  const sCurve = () =>
    splineFromKnots([
      knot(vec2(0, 0), vec2(-20, -20), vec2(20, 20)),
      knot(vec2(100, 0), vec2(80, -20), vec2(120, 20)),
    ]);

  it('runs without throwing and emits quill segments', () => {
    const { ctx, moves } = makeRecordingCtx();
    expect(() => drawCurvatureComb(ctx, [arc()], VP)).not.toThrow();
    expect(ctx.stroke).toHaveBeenCalled();
    expect(moves.length).toBeGreaterThan(0);
  });

  it('blooms outward on a convex curve: tips sit on its convex side', () => {
    // VP has y-down screen mapping, so "above the curve in world" => smaller screen y.
    const r = makeRecordingCtx();
    drawCurvatureComb(r.ctx, [arc()], VP, '#38BDF8', 14);
    const n = 2 * 15; // two segments, 15 samples each (the first has a collapsed start)
    let outward = 0;
    let counted = 0;
    for (let i = 0; i < Math.min(n, r.moves.length); i++) {
      const dy = r.lines[i]!.y - r.moves[i]!.y;
      if (Math.abs(dy) < 1e-6) continue; // flat sample, no quill
      counted++;
      if (dy <= 0) outward++;
    }
    expect(counted).toBeGreaterThan(0);
    expect(outward).toBe(counted);
    expect(r.rings).toHaveLength(0);
  });

  it('keeps an S-curve comb on one side and rings the inflection', () => {
    const r = makeRecordingCtx();
    drawCurvatureComb(r.ctx, [sCurve()], VP, '#38BDF8', 20);
    // Samples 0..20 straddle the inflection at 10; the quills do not swap sides.
    const side = (i: number) => Math.sign(r.lines[i]!.y - r.moves[i]!.y);
    expect(side(2)).toBe(side(18));
    expect(r.rings).toHaveLength(1);
    const centre = worldToScreen(VP, vec2(50, 0));
    expect(r.rings[0]!.x).toBeCloseTo(centre.x, 6);
    expect(r.rings[0]!.y).toBeCloseTo(centre.y, 6);
  });

  it('puts rocker deck quills above the deck and bottom quills below, nose included', () => {
    // Side view as real boards are (cf. the bundled shortboard): the deck follows the
    // rocker, lowest mid-board, so it sits below the centre of the pane's bounds there.
    const deck = splineFromKnots([
      knot(vec2(0, 7), vec2(0, 7), vec2(30, 6.2)),
      knot(vec2(94, 6), vec2(60, 6), vec2(140, 6)),
      knot(vec2(188, 14), vec2(170, 8), vec2(188, 14)),
    ]);
    const bottom = splineFromKnots([
      knot(vec2(0, 6.4), vec2(0, 6.4), vec2(30, 1)),
      knot(vec2(94, 0), vec2(60, 0), vec2(140, 0)),
      knot(vec2(188, 11), vec2(175, 3), vec2(188, 11)),
    ]);
    const r = makeRecordingCtx();
    drawCurvatureComb(r.ctx, [deck, bottom], VP, '#38BDF8', 12);
    // Draw order: deck quills (2 segments × 13 samples), then the bottom's.
    const q = r.quills();
    expect(q).toHaveLength(2 * 26);
    let up = 0;
    let down = 0;
    q.forEach(({ base, tip }, i) => {
      const dy = tip.y - base.y; // screen y grows downward
      if (Math.abs(dy) < 1e-6) return;
      if (i < 26) {
        expect(dy, `deck quill ${i}`).toBeLessThan(0);
        up++;
      } else {
        expect(dy, `bottom quill ${i}`).toBeGreaterThan(0);
        down++;
      }
    });
    expect(up).toBeGreaterThan(20);
    expect(down).toBeGreaterThan(20);
  });

  it('draws real quills on a spline with a zero-length dummy (every bundled deck)', () => {
    // Before: the dummy's NaN curvature poisoned the scale and no tip was finite.
    const deck = splineFromKnots([...arc().knots, knot(vec2(100, 0), vec2(100, 0), vec2(100, 0))]);
    const r = makeRecordingCtx();
    drawCurvatureComb(r.ctx, [deck], VP, '#38BDF8', 10);
    const coords = [...r.moves, ...r.lines].flatMap((p) => [p.x, p.y]);
    expect(coords.every(Number.isFinite)).toBe(true);
    expect(Math.max(...quillLengths(r, 22))).toBeGreaterThan(1);
  });

  it('caps a curvature spike instead of letting it flatten every other quill', () => {
    // A nearly collapsed handle at the start puts a huge κ in the first sample.
    const spiky = splineFromKnots([
      knot(vec2(0, 0), vec2(0, 0), vec2(0.001, 0.02)),
      knot(vec2(50, 20), vec2(35, 20), vec2(65, 20)),
      knot(vec2(100, 0), vec2(90, 8), vec2(100, 0)),
    ]);
    const r = makeRecordingCtx();
    drawCurvatureComb(r.ctx, [spiky], VP, '#38BDF8', 14);
    const lengths = quillLengths(r, 30);
    const max = Math.max(...lengths);
    const sorted = [...lengths].sort((a, b) => a - b);
    // The median quill is still a visible fraction of the longest (capped) one.
    expect(sorted[15]! / max).toBeGreaterThan(0.05);
  });

  it('shares one scale across the splines of a pane', () => {
    const flatter = splineFromKnots([
      knot(vec2(0, 0), vec2(0, 0), vec2(10, 2)),
      knot(vec2(50, 5), vec2(35, 5), vec2(65, 5)),
      knot(vec2(100, 0), vec2(90, 2), vec2(100, 0)),
    ]);
    const alone = makeRecordingCtx();
    drawCurvatureComb(alone.ctx, [flatter], VP, '#38BDF8', 10);
    const paired = makeRecordingCtx();
    drawCurvatureComb(paired.ctx, [flatter, arc()], VP, '#38BDF8', 10);
    // Drawn beside the curvier arc, the flatter curve's quills are shorter than alone.
    const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
    expect(sum(quillLengths(paired, 22))).toBeLessThan(sum(quillLengths(alone, 22)) * 0.8);
  });

  it('fills the area between each curve and its envelope', () => {
    const r = makeRecordingCtx();
    drawCurvatureComb(r.ctx, [arc()], VP, '#38BDF8', 10);
    const fills = r.fills();
    // One closed shape per run: out along the curve, back along the tips.
    expect(fills).toHaveLength(1);
    expect(fills[0]!.pts).toHaveLength(2 * 22);
    const first = worldToScreen(VP, vec2(0, 0));
    expect(fills[0]!.pts[0]!.x).toBeCloseTo(first.x, 6);
    expect(fills[0]!.pts[0]!.y).toBeCloseTo(first.y, 6);
  });

  // Tangent-continuous at (30, 10); the leaving handle's length sets whether the
  // curvature steps there (see the kernel's curvatureSteps tests for the closed form).
  const bump = (nextLen: number, nextAngleDeg = 0) => {
    const a = (nextAngleDeg * Math.PI) / 180;
    return splineFromKnots([
      knot(vec2(0, 0), vec2(0, 0), vec2(10, 0)),
      knot(
        vec2(30, 10),
        vec2(20, 10),
        vec2(30 + nextLen * Math.cos(a), 10 + nextLen * Math.sin(a)),
      ),
      knot(vec2(60, 0), vec2(50, 0), vec2(60, 0)),
    ]);
  };

  it('marks a curvature step at a smooth point with a bar across the envelope', () => {
    const r = makeRecordingCtx();
    drawCurvatureComb(r.ctx, [bump(20)], VP, '#38BDF8', 12);
    const steps = r.steps();
    expect(steps).toHaveLength(1);
    const knotAt = worldToScreen(VP, vec2(30, 10));
    // The bar stands on the knot's normal (screen-vertical here), off the curve.
    expect(steps[0]!.a.x).toBeCloseTo(knotAt.x, 6);
    expect(steps[0]!.z.x).toBeCloseTo(knotAt.x, 6);
    // It reaches out to the farther tip, starts at the nearer one (or clear of the
    // control point drawn there), and is never shorter than 7 px.
    const tipsAtKnot = r
      .quills()
      .filter((q) => Math.abs(q.base.x - knotAt.x) < 1e-6 && Math.abs(q.base.y - knotAt.y) < 1e-6)
      .map((q) => Math.abs(q.tip.y - knotAt.y))
      .sort((a, b) => a - b);
    expect(tipsAtKnot).toHaveLength(2);
    const ends = [steps[0]!.a.y, steps[0]!.z.y]
      .map((y) => Math.abs(y - knotAt.y))
      .sort((a, b) => a - b);
    expect(ends[0]).toBeCloseTo(Math.max(tipsAtKnot[0]!, 6), 6);
    expect(ends[1]).toBeCloseTo(Math.max(tipsAtKnot[1]!, ends[0]! + 7), 6);
    // Outside the curve, on the comb's side (the arc bulges up: smaller screen y).
    expect(steps[0]!.a.y).toBeLessThan(knotAt.y);
  });

  it('leaves curvature-continuous points and real corners unmarked', () => {
    const g2 = makeRecordingCtx();
    drawCurvatureComb(g2.ctx, [bump(10)], VP, '#38BDF8', 12);
    expect(g2.steps()).toHaveLength(0);
    const corner = makeRecordingCtx();
    drawCurvatureComb(corner.ctx, [bump(20, -15)], VP, '#38BDF8', 12);
    expect(corner.steps()).toHaveLength(0);
  });

  it('scales every quill with the comb size control, within its range', () => {
    const at = (scale: number) => {
      const r = makeRecordingCtx();
      drawCurvatureComb(r.ctx, [arc()], VP, '#38BDF8', 10, scale);
      return r.quills().map((q) => Math.hypot(q.tip.x - q.base.x, q.tip.y - q.base.y));
    };
    const one = at(1);
    const two = at(2);
    one.forEach((l, i) => expect(two[i]!).toBeCloseTo(2 * l, 6));
    // Clamped to the control's range.
    at(100).forEach((l, i) => expect(l).toBeCloseTo(4 * one[i]!, 6));
  });

  it("spaces quills by each segment's on-screen length", () => {
    // A long gentle segment then a short tight one: the long one gets more quills.
    const s = splineFromKnots([
      knot(vec2(0, 0), vec2(0, 0), vec2(40, 4)),
      knot(vec2(120, 6), vec2(90, 6), vec2(125, 6)),
      knot(vec2(130, 2), vec2(130, 5), vec2(130, 2)),
    ]);
    const r = makeRecordingCtx();
    drawCurvatureComb(r.ctx, [s], { scale: 4, originX: 0, originY: 0 });
    const q = r.quills();
    const longSeg = q.filter((x) => x.base.x < 120 * 4 - 1e-6).length;
    const shortSeg = q.length - longSeg;
    expect(longSeg).toBeGreaterThan(3 * shortSeg);
  });

  it('adapts sample count to on-screen length (more quills when zoomed in)', () => {
    const zoomedOut = makeRecordingCtx();
    drawCurvatureComb(zoomedOut.ctx, [arc()], { scale: 0.5, originX: 0, originY: 0 });
    const zoomedIn = makeRecordingCtx();
    drawCurvatureComb(zoomedIn.ctx, [arc()], { scale: 8, originX: 0, originY: 0 });
    expect(zoomedIn.moves.length).toBeGreaterThan(zoomedOut.moves.length);
  });
});

// ---------------------------------------------------------------------------
// gridStep / drawGrid
// ---------------------------------------------------------------------------

describe('gridStep', () => {
  it('rounds up to a nice 1 / 2 / 5 × 10ᵏ value', () => {
    expect(gridStep(1)).toBe(1);
    expect(gridStep(1.5)).toBe(2);
    expect(gridStep(3)).toBe(5);
    expect(gridStep(7)).toBe(10);
    expect(gridStep(0.4)).toBeCloseTo(0.5, 9);
    expect(gridStep(40)).toBe(50);
  });

  it('returns 0 for non-finite or non-positive input', () => {
    expect(gridStep(0)).toBe(0);
    expect(gridStep(-5)).toBe(0);
    expect(gridStep(Number.NaN)).toBe(0);
    expect(gridStep(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('drawGrid', () => {
  /** Grid needs save/restore in addition to the path methods. */
  function makeGridCtx() {
    const moves: { x: number; y: number }[] = [];
    const ctx = {
      strokeStyle: '',
      lineWidth: 0,
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn((x: number, y: number) => moves.push({ x, y })),
      lineTo: vi.fn(),
      stroke: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    return { ctx, moves };
  }

  it('emits grid lines spanning the canvas and balances save/restore', () => {
    const { ctx, moves } = makeGridCtx();
    drawGrid(ctx, VP, 800, 600);
    expect(ctx.save).toHaveBeenCalledTimes(1);
    expect(ctx.restore).toHaveBeenCalledTimes(1);
    expect(moves.length).toBeGreaterThan(0);
  });

  it('draws more lines when zoomed in (nice-stepped, not unbounded)', () => {
    const zoomedOut = makeGridCtx();
    drawGrid(zoomedOut.ctx, { scale: 1, originX: 400, originY: 300 }, 800, 600);
    const zoomedIn = makeGridCtx();
    drawGrid(zoomedIn.ctx, { scale: 10, originX: 400, originY: 300 }, 800, 600);
    expect(zoomedIn.moves.length).toBeGreaterThanOrEqual(zoomedOut.moves.length);
    // Bounded: a 64px target cell over an 800×600 canvas can't produce hundreds of lines.
    expect(zoomedIn.moves.length).toBeLessThan(200);
  });
});

// ---------------------------------------------------------------------------
// drawMeasureCursor
// ---------------------------------------------------------------------------

describe('drawMeasureCursor', () => {
  function makeCursorCtx() {
    const moves: { x: number; y: number }[] = [];
    const dashes: number[][] = [];
    const lineWidths: number[] = [];
    const ctx = {
      strokeStyle: '',
      set lineWidth(value: number) {
        lineWidths.push(value);
      },
      get lineWidth() {
        return lineWidths.at(-1) ?? 0;
      },
      globalAlpha: 1,
      save: vi.fn(),
      restore: vi.fn(),
      setLineDash: vi.fn((d: number[]) => dashes.push([...d])),
      beginPath: vi.fn(),
      moveTo: vi.fn((x: number, y: number) => moves.push({ x, y })),
      lineTo: vi.fn(),
      stroke: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    return { ctx, moves, dashes, lineWidths };
  }

  // A 4×4 square centred on the origin (a stand-in closed cross-section outline).
  const square: Vec2[] = [
    { x: -2, y: -2 },
    { x: 2, y: -2 },
    { x: 2, y: 2 },
    { x: -2, y: 2 },
  ];

  it('emits a dashed full-extent line + a solid inside segment for each axis', () => {
    const { ctx, moves, dashes, lineWidths } = makeCursorCtx();
    // Cursor at the centre is inside the square, so each probe has one inside span.
    drawMeasureCursor(ctx, square, { scale: 10, originX: 100, originY: 100 }, 200, 200, {
      x: 0,
      y: 0,
    });
    // 2 dashed full lines (V + H) + 2 solid inside segments (V + H) = 4 moveTo.
    expect(moves.length).toBe(4);
    // Both a dashed pass ([4,4]) and a solid pass ([]) happened.
    expect(dashes.some((d) => d.length === 2)).toBe(true);
    expect(dashes.some((d) => d.length === 0)).toBe(true);
    expect(lineWidths).toEqual([1, 1, 1, 1]);
    // Composed of a vertical + horizontal probe, each balancing its own save/restore.
    expect(ctx.save).toHaveBeenCalledTimes(2);
    expect(ctx.restore).toHaveBeenCalledTimes(2);
  });

  it('draws only the dashed guides (no inside segment) when the cursor is outside', () => {
    const { ctx, moves } = makeCursorCtx();
    // x=10 is right of the square → the vertical probe has no crossings, so no solid
    // vertical segment; the horizontal probe at y=10 is also fully outside.
    drawMeasureCursor(ctx, square, { scale: 10, originX: 100, originY: 100 }, 200, 200, {
      x: 10,
      y: 10,
    });
    // Just the 2 dashed full-extent guides.
    expect(moves.length).toBe(2);
  });

  it('does nothing for a degenerate profile', () => {
    const { ctx, moves } = makeCursorCtx();
    drawMeasureCursor(ctx, [{ x: 0, y: 0 }], { scale: 1, originX: 0, originY: 0 }, 100, 100, {
      x: 0,
      y: 0,
    });
    expect(moves.length).toBe(0);
    expect(ctx.save).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// fins
// ---------------------------------------------------------------------------

describe('drawFinsPlan + hitFin', () => {
  const makeFinnedBoard = () => {
    const k = (ex: number, ey: number) => knot(vec2(ex, ey), vec2(ex - 5, ey), vec2(ex + 5, ey));
    const outline = splineFromKnots([k(0, 14), k(50, 16), k(100, 0)]); // tail wide at x=0
    const bottom = splineFromKnots([k(0, 4), k(100, 6)]);
    const deck = splineFromKnots([k(0, 8), k(100, 9)]);
    const cs = [crossSection(0, makeSpline()), crossSection(100, makeSpline())];
    return board(
      outline,
      bottom,
      deck,
      cs,
      'controlPoint',
      defaultFinConfig('thruster', 'futures'),
    );
  };

  it('strokes a footprint per fin in plan view', () => {
    const fins = resolveFins(makeFinnedBoard());
    const { ctx, calls } = makeCtx();
    drawFinsPlan(ctx, fins, VP, null);
    expect(fins.length).toBe(3);
    expect(calls.filter((c) => c === 'stroke').length).toBeGreaterThanOrEqual(3);
  });

  it('hitFin picks the fin under a point on its base line, and null when far', () => {
    const fins = resolveFins(makeFinnedBoard());
    const target = 0;
    const center = {
      x: (fins[target]!.baseLine.fore.x + fins[target]!.baseLine.aft.x) / 2,
      y: (fins[target]!.baseLine.fore.y + fins[target]!.baseLine.aft.y) / 2,
    };
    const screen = worldToScreen(VP, center);
    expect(hitFin(fins, VP, screen, 8)).toBe(target);
    expect(hitFin(fins, VP, { x: screen.x + 9999, y: screen.y + 9999 }, 8)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// text on a turned pane
// ---------------------------------------------------------------------------

describe('fillTextUpright', () => {
  /**
   * The board turn rotates the canvas ELEMENT, which is what leaves every geometry
   * routine in this file working in an ordinary unrotated space. Text is the one
   * thing that does not survive it: a station label would read sideways. These two
   * calls are the entire cost of that, which is the reason the element approach is
   * cheap where rotating the transform would not have been.
   */
  it('draws text directly when the pane is upright', () => {
    const { ctx, calls } = makeCtx();
    fillTextUpright(ctx, '1173 mm', 10, 20, false);

    expect(ctx.fillText).toHaveBeenCalledWith('1173 mm', 10, 20);
    expect(calls).toEqual(['fillText']);
  });

  it('counter-rotates about the anchor when the pane is turned', () => {
    const { ctx, calls } = makeCtx();
    fillTextUpright(ctx, '1173 mm', 10, 20, true);

    // Anchored by translate, so the +90° does not swing the label away from the
    // thing it labels; save/restore so it cannot leak into the next draw.
    expect(calls).toEqual(['save', 'translate', 'rotate', 'fillText', 'restore']);
    expect(ctx.translate).toHaveBeenCalledWith(10, 20);
    expect(ctx.fillText).toHaveBeenCalledWith('1173 mm', 0, 0);
  });

  it('turns by exactly the quarter the element turned, the other way', () => {
    // The element is rotated -90°; `ctx.rotate` is clockwise-positive because canvas
    // y grows downward, so +90° here is the inverse and the label ends up level.
    const { ctx } = makeCtx();
    fillTextUpright(ctx, 'x', 0, 0, true);
    expect(ctx.rotate).toHaveBeenCalledWith(Math.PI / 2);
  });
});

// ---------------------------------------------------------------------------
// rail apex height (rocker view)
// ---------------------------------------------------------------------------

describe('drawApexHeight', () => {
  const pts = [
    { x: 0, z: 1 },
    { x: 50, z: 2.5 },
    { x: 100, z: 1.5 },
  ];

  it('strokes one dashed polyline through (x, apex height), then clears the dash', () => {
    const { ctx, calls } = makeCtx();
    drawApexHeight(ctx, pts, VP);

    expect(ctx.setLineDash).toHaveBeenCalledWith([6, 4]);
    expect(ctx.moveTo).toHaveBeenCalledTimes(1);
    expect(ctx.lineTo).toHaveBeenCalledTimes(2);
    expect(ctx.stroke).toHaveBeenCalledTimes(1);
    // The height is the side view's vertical axis, through the same viewport as the curves.
    const second = worldToScreen(VP, vec2(50, 2.5));
    expect(ctx.lineTo).toHaveBeenNthCalledWith(1, second.x, second.y);
    // Wrapped in save/restore so the dash cannot leak into the curves drawn after it.
    expect(calls[0]).toBe('save');
    expect(calls.at(-1)).toBe('restore');
  });

  it('draws nothing for fewer than two points', () => {
    const { ctx, calls } = makeCtx();
    drawApexHeight(ctx, pts.slice(0, 1), VP);
    expect(calls).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// bottom-feature depth strip (rocker view, NURBS engine)
// ---------------------------------------------------------------------------

describe('drawFeatureDepth', () => {
  const series = (depth: number, label?: string) => ({
    color: '#fff',
    ...(label ? { label } : {}),
    points: [
      { x: 20, depth: 0 },
      { x: 60, depth },
      { x: 100, depth: 0 },
    ],
  });

  it('draws one filled line per feature on the scale of the deepest, and labels the deepest point', () => {
    const { ctx, calls } = makeCtx();
    (ctx as unknown as { fillText: unknown }).fillText = vi.fn();
    drawFeatureDepth(ctx, [series(0.3, '3 mm'), series(0.15)], VP, 400);
    expect(ctx.stroke).toHaveBeenCalledTimes(2);
    expect(ctx.fill).toHaveBeenCalledTimes(2);
    expect(
      (ctx as unknown as { fillText: ReturnType<typeof vi.fn> }).fillText,
    ).toHaveBeenCalledTimes(1);
    expect(calls[0]).toBe('save');
    expect(calls.at(-1)).toBe('restore');
  });

  it('stacks the labels of features that overlap instead of printing them on top of each other', () => {
    const { ctx } = makeCtx();
    const fill = vi.fn();
    (ctx as unknown as { fillText: unknown }).fillText = fill;
    // two features whose deepest points are 10 px apart, with labels wider than that
    drawFeatureDepth(
      ctx,
      [series(0.25, 'Channels 2.5 mm'), series(0.3, 'Double concave 3 mm')],
      VP,
      400,
    );
    const [a, b] = fill.mock.calls as [string, number, number][];
    expect(a![0]).toBe('Channels 2.5 mm');
    expect(b![0]).toBe('Double concave 3 mm');
    // same deepest x here, so the second label is one row (12 px) above the first
    expect(a![2] - b![2]).toBe(12);
    // far apart along the board, they share a row
    fill.mockClear();
    const far = {
      ...series(0.3, 'B'),
      points: series(0.3).points.map((p) => ({ ...p, x: p.x + 400 })),
    };
    drawFeatureDepth(ctx, [series(0.25, 'A'), far], VP, 400);
    const [c, d] = fill.mock.calls as [string, number, number][];
    expect(c![2]).toBe(d![2]);
  });

  it('draws nothing for no depth', () => {
    const { ctx } = makeCtx();
    drawFeatureDepth(ctx, [series(0)], VP, 400);
    drawFeatureDepth(ctx, [], VP, 400);
    expect(ctx.stroke).not.toHaveBeenCalled();
  });
});
