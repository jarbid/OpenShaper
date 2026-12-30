/**
 * Reader for the Shape3d `.s3d` XML board format.
 *
 * Ported from `board.readers.S3dReader` (Java):
 *   - `loadFile(BezierBoard, String)`          lines 33–219
 *   - `readBezierAndGuidePoints(...)` lines 221–353
 *
 * The format is an XML document rooted at `<Shape3d_design>` containing a
 * `<Board>` child. The board geometry is stored as 3-D Bezier splines with
 * separate Control_points / Tangents_1 / Tangents_2 Polygone3d lists. Each
 * Point3d has `<x>`, `<y>`, `<z>` children. Index 0 in each list is a
 * "symmetry point" that the Java reader discards; real knots start at index 1.
 *
 * Plane projections (S3dReader.java lines 258–286):
 *   Outline  XY:  end=(cx,cy),  prev=(t1x,t1y),  next=(t2x,t2y)
 *   Bottom   XZ:  end=(cx,cz),  prev=(t1x,t1z),  next=(t2x,t2z)
 *   Deck     XZ:  same
 *   Sections YZ:  end=(cy,cz),  prev=(t1y,t1z),  next=(t2y,t2z)
 *
 * Cross-section position: `Control_points/Polygone3d/Point3d[1].x`
 * (S3dReader.java line 145–148 — Point3d at list-index 1, the first real
 * data point's x coordinate).
 *
 * After all sections are parsed (S3dReader.java lines 166–181):
 *   1. First section position → 0.2
 *   2. Last section position  → length − 0.2
 *   3. Dummy tail section (single zero-knot) prepended at position 0.0
 *   4. Dummy nose section (single zero-knot) appended at position = length
 *
 * Internal units are centimetres. Shape3d files store centimetres directly
 * (the Java reader applies no unit conversion).
 *
 * No DOM dependency: uses a minimal regex-based tolerant XML extractor so
 * this module remains pure (runs in Node tests without a browser).
 */

import {
  bestFit,
  board,
  crossSection,
  defaultFinConfig,
  knot,
  noFins,
  splineFromKnots,
  valueAt,
  type BezierBoard,
  type CrossSection,
  type FinConfig,
  type FinSetup,
  type FinSpec,
  type FinSystem,
  type Knot,
  type Spline,
  type Vec2,
} from '@openshaper/kernel';
import { vec2 } from '@openshaper/kernel';
import type { ImportWarning } from './import-warning';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface ParsedS3d {
  readonly board: BezierBoard;
  /** Selected scalar fields from the Board element. */
  readonly metadata?: {
    model?: string;
    designer?: string;
    comments?: string;
  };
  /** Non-fatal issues (e.g. missing Deck — synthetic curve generated). */
  readonly warnings: ImportWarning[];
}

/** `.s3dx` shares the parsed shape of `.s3d`. */
export type ParsedS3dx = ParsedS3d;

// ---------------------------------------------------------------------------
// Error
// ---------------------------------------------------------------------------

class S3dParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'S3dParseError';
  }
}

// ---------------------------------------------------------------------------
// Minimal tolerant XML parser
//
// We need to extract named child elements and their text content without a
// DOM. The strategy:
//   - Strip XML comments first.
//   - `getChildText(xml, tag)` — returns the trimmed text of the first
//     occurrence of <tag>…</tag>, or null.
//   - `getChildElement(xml, tag)` — returns the raw inner content of the
//     first <tag>…</tag> element.
//   - `getAllChildElements(xml, tag)` — returns all inner contents of every
//     <tag>…</tag> element in document order (handles nested elements).
// ---------------------------------------------------------------------------

const stripComments = (xml: string): string => xml.replace(/<!--[\s\S]*?-->/g, '');

/**
 * `<tag …>inner</tag>` with the inner content captured, non-greedy. Tag names are
 * escaped defensively (Shape3d tags are plain alphanumerics + underscore). A fresh
 * RegExp per call: the `g` variant is stateful (`lastIndex`), so it is not cached.
 */
const tagRe = (tag: string, flags: string): RegExp => {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // The name must end at whitespace or `>`: `<Otl>` must not match `<OtlExt>`.
  return new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, flags);
};

/**
 * Returns the trimmed inner text content of the FIRST occurrence of `<tag>`
 * in `xml`. Returns null if the tag is absent.
 *
 * The regex matches non-greedy content that does NOT itself contain the same
 * opening tag, so it handles sibling elements but not deeply nested same-name
 * elements. For the Shape3d format's simple structure this is sufficient.
 */
const getChildText = (xml: string, tag: string): string | null => {
  const inner = getChildElement(xml, tag);
  return inner === null ? null : xmlText(inner).trim();
};

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/**
 * Element text as the XML means it: CDATA sections unwrapped verbatim, and the
 * five named entities plus numeric references decoded everywhere else. Without
 * this a designer called "Smith & Sons" came through as "Smith &amp; Sons".
 */
export const xmlText = (raw: string): string =>
  raw
    .split(/(<!\[CDATA\[[\s\S]*?\]\]>)/)
    .map((part) =>
      part.startsWith('<![CDATA[')
        ? part.slice(9, -3)
        : part.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, ref: string) => {
            if (ref[0] === '#') {
              const code =
                ref[1] === 'x' || ref[1] === 'X'
                  ? parseInt(ref.slice(2), 16)
                  : Number(ref.slice(1));
              return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : m;
            }
            return ENTITIES[ref.toLowerCase()] ?? m;
          }),
    )
    .join('');

/**
 * Bytes of an XML document as text, in the encoding its declaration names
 * (`<?xml version="1.0" encoding="ISO-8859-1"?>`), UTF-8 when there is none or the
 * label is unknown. Shape3d files from Windows tools are often latin1.
 */
export const decodeXmlBytes = (bytes: Uint8Array): string => {
  let head = '';
  for (let i = 0; i < Math.min(bytes.length, 200); i++) head += String.fromCharCode(bytes[i]!);
  const label = /^\s*<\?xml[^>]*\bencoding\s*=\s*["']([^"']+)["']/i.exec(head)?.[1];
  if (label) {
    try {
      return new TextDecoder(label).decode(bytes);
    } catch {
      // Unknown label: fall through to UTF-8.
    }
  }
  return new TextDecoder('utf-8').decode(bytes);
};

/**
 * Returns the raw inner content (between open and close tags) of the FIRST
 * `<tag>` element found in `xml`, or null if absent. This is used when the
 * content is itself XML that we want to parse further.
 */
const getChildElement = (xml: string, tag: string): string | null => {
  const m = xml.match(tagRe(tag, 'i'));
  return m ? m[1]! : null;
};

/**
 * Returns inner contents of ALL occurrences of `<tag>` in `xml`, in
 * document order. Non-greedy — suitable for flat lists like Point3d children.
 */
const getAllChildElements = (xml: string, tag: string): string[] => {
  const re = tagRe(tag, 'gi');
  const results: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    results.push(m[1]!);
  }
  return results;
};

// ---------------------------------------------------------------------------
// Point3d extraction
// ---------------------------------------------------------------------------

interface Point3d {
  x: number;
  y: number;
  z: number;
}

const parsePoint3d = (inner: string): Point3d => {
  const xStr = getChildText(inner, 'x');
  const yStr = getChildText(inner, 'y');
  const zStr = getChildText(inner, 'z');
  const x = xStr !== null ? Number(xStr) : NaN;
  const y = yStr !== null ? Number(yStr) : NaN;
  const z = zStr !== null ? Number(zStr) : NaN;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
    throw new S3dParseError(`Point3d has non-finite coordinates: x=${xStr} y=${yStr} z=${zStr}`);
  }
  return { x, y, z };
};

/**
 * Extract an ordered list of Point3d objects from a Polygone3d inner XML.
 * Returns them in document order (index 0 = symmetry dummy, 1..N = real data).
 */
const parsePolygone3d = (polygoneXml: string): Point3d[] => {
  const ptInners = getAllChildElements(polygoneXml, 'Point3d');
  return ptInners.map(parsePoint3d);
};

// ---------------------------------------------------------------------------
// Plane-projection constants (S3dReader.java lines 27–29)
// ---------------------------------------------------------------------------

const PLANE_XY = 0; // Outline
const PLANE_XZ = 1; // Bottom / Deck
const PLANE_YZ = 2; // Cross-sections

// ---------------------------------------------------------------------------
// readBezierAndGuidePoints (S3dReader.java lines 221–353)
// ---------------------------------------------------------------------------

/**
 * Parse a `<Bezier3d>` element, projecting 3-D points onto the chosen plane
 * and building kernel Knots. Guide points are parsed but discarded (not part
 * of the kernel board model). Returns knots in document order (symmetry dummy
 * at index 0 excluded — the Java loop runs `for (int i=1; i < nrOfPoints+1)`.
 */
const readBezierKnots = (bezierXml: string, plane: number): Knot[] => {
  const ctrlXml = getChildElement(bezierXml, 'Control_points');
  const tan1Xml = getChildElement(bezierXml, 'Tangents_1');
  const tan2Xml = getChildElement(bezierXml, 'Tangents_2');

  if (!ctrlXml || !tan1Xml || !tan2Xml) {
    throw new S3dParseError('Bezier3d is missing Control_points, Tangents_1, or Tangents_2');
  }

  const ctrlPoly = getChildElement(ctrlXml, 'Polygone3d');
  const tan1Poly = getChildElement(tan1Xml, 'Polygone3d');
  const tan2Poly = getChildElement(tan2Xml, 'Polygone3d');

  if (!ctrlPoly || !tan1Poly || !tan2Poly) {
    throw new S3dParseError('Bezier3d Polygone3d element missing');
  }

  const nbStr = getChildText(ctrlPoly, 'Nb_of_points');
  if (nbStr === null) {
    throw new S3dParseError('Nb_of_points missing from Polygone3d');
  }
  const nrOfPoints = parseInt(nbStr, 10);
  if (!Number.isFinite(nrOfPoints) || nrOfPoints < 0) {
    throw new S3dParseError(`Invalid Nb_of_points: ${nbStr}`);
  }

  const ctrlPts = parsePolygone3d(ctrlPoly);
  const tan1Pts = parsePolygone3d(tan1Poly);
  const tan2Pts = parsePolygone3d(tan2Poly);

  // Java: "Disregard first as it's the symmetry point" → loop starts at i=1.
  // Java: for (int i = 1; i < nrOfPoints + 1; i++)
  const knots: Knot[] = [];
  for (let i = 1; i <= nrOfPoints; i++) {
    const cp = ctrlPts[i];
    const t1 = tan1Pts[i];
    const t2 = tan2Pts[i];

    if (!cp || !t1 || !t2) {
      throw new S3dParseError(
        `Point3d index ${i} missing from Control_points/Tangents_1/Tangents_2`,
      );
    }

    // Plane projection (S3dReader.java lines 258–286)
    let p1x: number, p1y: number; // end
    let p2x: number, p2y: number; // tangentToPrev (Tangents_1)
    let p3x: number, p3y: number; // tangentToNext (Tangents_2)

    switch (plane) {
      case PLANE_XY:
        p1x = cp.x;
        p1y = cp.y;
        p2x = t1.x;
        p2y = t1.y;
        p3x = t2.x;
        p3y = t2.y;
        break;
      case PLANE_XZ:
        p1x = cp.x;
        p1y = cp.z;
        p2x = t1.x;
        p2y = t1.z;
        p3x = t2.x;
        p3y = t2.z;
        break;
      case PLANE_YZ:
      default:
        p1x = cp.y;
        p1y = cp.z;
        p2x = t1.y;
        p2y = t1.z;
        p3x = t2.y;
        p3y = t2.z;
        break;
    }

    // Tangent type: 0 → discontinuous, else → continuous
    // (S3dReader.java lines 293–303)
    const typeTag = `Tangent_type_point_${i - 1}`;
    const typeStr = getChildText(bezierXml, typeTag);
    const typeVal = typeStr !== null ? parseInt(typeStr.trim(), 10) : 1;
    const continuous = typeVal !== 0;

    knots.push(knot(vec2(p1x, p1y), vec2(p2x, p2y), vec2(p3x, p3y), continuous, false));
  }

  return knots;
};

// ---------------------------------------------------------------------------
// Outline post-processing (S3dReader.java lines 56–76)
//
// If the first or last outline control point's half-width (y) > 1.0, the Java
// inserts a sharpened end-cap knot to close the nose/tail to y=0. We replicate
// this so tails/noses with blunt outlines snap cleanly.
// ---------------------------------------------------------------------------

const postProcessOutlineKnots = (knots: Knot[]): Knot[] => {
  let result = [...knots];

  // First knot: if end.y > 1.0, set tangent and prepend a zero-y knot.
  // Java lines 56–63:
  //   controlPoint(0).setContinous(false)
  //   controlPoint(0).getPoints()[1].y = controlPoint(0).getPoints()[0].y * 2/3   (tangentToPrev)
  //   prepend a new BezierKnot with points[2].y = controlPoint(0).getPoints()[0].y / 3
  if (result.length > 0 && result[0]!.end.y > 1.0) {
    const first = result[0]!;
    // Java sets getPoints()[1].y = end.y * 2/3 — getPoints()[1] is tangentToPrev
    const newFirst = knot(
      first.end,
      vec2(first.tangentToPrev.x, first.end.y * (2 / 3)), // tangentToPrev.y = end.y * 2/3
      first.tangentToNext,
      false,
      first.other,
    );
    const prepended = knot(vec2(0, 0), vec2(0, 0), vec2(0, first.end.y / 3), true, false);
    result = [prepended, newFirst, ...result.slice(1)];
  }

  // Last knot: if end.y > 1.0, set tangent and append a zero-y knot.
  // Java lines 65–76:
  //   last.setContinous(false)
  //   last.getPoints()[2].x = last.getPoints()[0].x                         (tangentToNext.x)
  //   last.getPoints()[2].y = last.getPoints()[0].y * 2/3                   (tangentToNext.y)
  //   append new BezierKnot with points[0].x = last.end.x,
  //     points[1].x = same x, points[1].y = last.end.y / 3, points[2].x = same x
  const lastIdx = result.length - 1;
  if (lastIdx >= 0 && result[lastIdx]!.end.y > 1.0) {
    const last = result[lastIdx]!;
    const newLast = knot(
      last.end,
      last.tangentToPrev,
      vec2(last.end.x, last.end.y * (2 / 3)),
      false,
      last.other,
    );
    const appended = knot(
      vec2(last.end.x, 0),
      vec2(last.end.x, last.end.y / 3),
      vec2(last.end.x, 0),
      true,
      false,
    );
    result = [...result.slice(0, lastIdx), newLast, appended];
  }

  return result;
};

// ---------------------------------------------------------------------------
// Deck fallback (S3dReader.java lines 79–125)
//
// When the `<Deck>` element is absent, the Java builds a synthetic 3-knot deck
// from the bottom endpoints and a computed maximum thickness. We replicate the
// same formula (S3dReader.java lines 89–126) so import succeeds with a warning.
// ---------------------------------------------------------------------------

const INCH_CM = 2.54; // UnitUtils.INCH

const buildSyntheticDeck = (bottomKnots: Knot[], length: number): Knot[] => {
  // Java lines 89–125 (simplified):
  // clone bottom[0], shift y up 1.5, set tangentToNext.x=20, tangentToNext.y -= 0.5
  // middle knot at length/2 with y = thickness formula
  // clone bottom[last], shift y up 1.5, adjust tangents
  // Then at lines 117–125 prepend/append bottom endpoints to the deck too.

  const b0 = bottomKnots[0]!;
  const bLast = bottomKnots[bottomKnots.length - 1]!;

  // Synthetic thickness: ((length/(12*INCH_CM) - 5) / 4 * 1) + 2.125*INCH_CM
  const thickness = ((length / (12 * INCH_CM) - 5) / 4) * 1 + 2.125 * INCH_CM;

  const kFirst = knot(
    vec2(b0.end.x, b0.end.y + 1.5),
    vec2(b0.tangentToPrev.x, b0.tangentToPrev.y),
    vec2(20, b0.end.y + 1.5 - 0.5),
    false,
    false,
  );
  const kMid = knot(
    vec2(length / 2, thickness),
    vec2(length / 2 - 50, thickness),
    vec2(length / 2 + 50, thickness),
    true,
    false,
  );
  // Java: clone bottom[last], then:
  //   getPoints()[0].y += 1.5                                     (end.y)
  //   getPoints()[1].y += getPoints()[0].y / 2                    (tangentToPrev.y += newEnd.y / 2)
  //   getPoints()[2].x = getPoints()[0].x                         (tangentToNext.x = end.x)
  //   getPoints()[2].y += 0.8                                     (tangentToNext.y += 0.8)
  const kLast = knot(
    vec2(bLast.end.x, bLast.end.y + 1.5),
    vec2(bLast.tangentToPrev.x, bLast.tangentToPrev.y + (bLast.end.y + 1.5) / 2),
    vec2(bLast.end.x, bLast.tangentToNext.y + 0.8),
    false,
    false,
  );

  // Add bottom endpoints (lines 117–125)
  const deckFirst = knot(
    vec2(b0.end.x, b0.end.y),
    vec2(b0.end.x, b0.end.y),
    vec2(0, (kFirst.end.y - b0.end.y) / 2 + b0.end.y),
    b0.continuous,
    b0.other,
  );
  const deckLast = knot(
    vec2(bLast.end.x, bLast.end.y),
    vec2(bLast.end.x, (kLast.end.y - bLast.end.y) / 2 + bLast.end.y),
    vec2(bLast.end.x, bLast.end.y),
    bLast.continuous,
    bLast.other,
  );

  return [deckFirst, kFirst, kMid, kLast, deckLast];
};

// ---------------------------------------------------------------------------
// Deck endpoint injection (S3dReader.java lines 117–125)
//
// After reading the real deck (or building the synthetic one), the Java prepends
// and appends bottom endpoint clones with adjusted tangentToNext/tangentToPrev:
//   prepend: clone of bottom[0] with tangentToNext.x=0,
//            tangentToNext.y = (deck[0].end.y - bottom[0].end.y)/2 + bottom[0].end.y
//   append:  clone of bottom[last] with tangentToPrev.x = bottom[last].end.x,
//            tangentToPrev.y = (deck[last].end.y - bottom[last].end.y)/2 + bottom[last].end.y
// ---------------------------------------------------------------------------

const injectDeckEndpoints = (deckKnots: Knot[], bottomKnots: Knot[]): Knot[] => {
  const b0 = bottomKnots[0]!;
  const bLast = bottomKnots[bottomKnots.length - 1]!;
  const d0 = deckKnots[0]!;
  const dLast = deckKnots[deckKnots.length - 1]!;

  const prepended = knot(
    b0.end,
    b0.tangentToPrev,
    vec2(0, (d0.end.y - b0.end.y) / 2 + b0.end.y),
    b0.continuous,
    b0.other,
  );
  const appended = knot(
    bLast.end,
    vec2(bLast.end.x, (dLast.end.y - bLast.end.y) / 2 + bLast.end.y),
    bLast.tangentToNext,
    bLast.continuous,
    bLast.other,
  );

  return [prepended, ...deckKnots, appended];
};

// ---------------------------------------------------------------------------
// Cross-section height normalisation (S3dReader.java lines 155–163)
//
// The Java subtracts `spline.getControlPoint(0).getPoints()[0].y` (the first
// knot's end.y) from every knot's y-coordinates. This shifts the section
// so the bottom centerline is at y=0.
// ---------------------------------------------------------------------------

const normaliseSectionHeight = (knots: Knot[]): Knot[] => {
  if (knots.length === 0) return knots;
  const height = knots[0]!.end.y;
  if (height === 0) return knots;
  return knots.map((k) =>
    knot(
      vec2(k.end.x, k.end.y - height),
      vec2(k.tangentToPrev.x, k.tangentToPrev.y - height),
      vec2(k.tangentToNext.x, k.tangentToNext.y - height),
      k.continuous,
      k.other,
    ),
  );
};

// ---------------------------------------------------------------------------
// Zero dummy knot (used for tail/nose dummies matching legacy BezierKnot())
// ---------------------------------------------------------------------------

const zeroDummyKnot = (): Knot => knot(vec2(0, 0), vec2(0, 0), vec2(0, 0), true, false);

// ---------------------------------------------------------------------------
// Single-valued-in-x clamp for the primary curves (outline / bottom / deck)
//
// These curves are functions of x and must have non-decreasing knot x. Some
// real-world Shape3d exports let the deck run a centimetre past the board nose
// while the bottom ends short; injecting the bottom's endpoint (S3dReader.java
// 117–125) then yields a knot whose x steps BACKWARD, a fold the spline renders
// inverted (manifests as a "flipped" rocker profile). Clamp each knot's end.x
// into [0, length] and force it non-decreasing. Tangent handles are left to the
// store's junction layer (clampMonotonicX) on load. No-op for well-formed files.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Deck coordinate representation: absolute z vs thickness-above-bottom
//
// Shape3d stores the deck curve (curveDefSide4) in one of two representations,
// and which one it used depends on the WRITER VERSION, not on any flag in the
// file:
//
//   9.1.1.0  + <StringerMeasurement>1  -> curve holds THICKNESS above the bottom
//   9.1.1.2 and later                  -> curve always holds ABSOLUTE deck z
//
// <StringerMeasurement> looks like the discriminator but is not: it is the
// dimension-measurement setting, and 9.1.1.2+ files ship it set while still
// writing an absolute deck. Keying off it mis-reads one group or the other
// (verified across eight producer files; see docs/specs/divergences.md).
//
// So detect the representation GEOMETRICALLY instead, which is self-validating
// and needs no version table to maintain as Shape3d keeps shipping: read the
// curve as absolute and measure deck(x) - bottom(x). A board whose deck passes
// BELOW its own bottom is not a board — the only reading under which such a
// file is a solid is thickness-above-bottom, so that is what it must hold.
//
// The two groups separate by a wide margin, so the threshold is not delicate:
// genuinely-absolute files bottom out at +0.41 cm (thinnest measured tip) while
// thickness-holding files read as absolute reach -8.74 cm. Anything in between
// classifies both groups correctly.
// ---------------------------------------------------------------------------

/**
 * How far (cm) the deck may dip below the bottom before the curve is taken to
 * hold thickness rather than absolute z. Small and negative: a legitimately
 * absolute deck meets the bottom at a knife-thin tip and may cross zero by a
 * hair through end-cap interpolation, which must NOT trigger the conversion.
 */
const DECK_ABSOLUTE_MIN_THICKNESS = -0.2;

/** Stations sampled along the board when classifying the deck representation. */
const DECK_PROBE_SAMPLES = 64;

/**
 * True when `deckKnots` holds thickness-above-bottom rather than absolute deck
 * z — i.e. reading it as absolute would put the deck under the bottom.
 */
const deckHoldsThickness = (
  deckKnots: Knot[],
  bottom: ReturnType<typeof splineFromKnots>,
  length: number,
): boolean => {
  if (deckKnots.length < 2 || length <= 0) return false;

  const deck = splineFromKnots(deckKnots);
  const deckMinX = deckKnots[0]!.end.x;
  const deckMaxX = deckKnots[deckKnots.length - 1]!.end.x;
  const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);

  for (let i = 0; i <= DECK_PROBE_SAMPLES; i++) {
    const x = (length * i) / DECK_PROBE_SAMPLES;
    const deckZ = valueAt(deck, clamp(x, deckMinX, deckMaxX));
    const bottomZ = valueAt(bottom, clamp(x, 0, length));
    if (deckZ - bottomZ < DECK_ABSOLUTE_MIN_THICKNESS) return true;
  }
  return false;
};

// ---------------------------------------------------------------------------
// Thickness -> absolute deck conversion
//
// The absolute deck is the function  deck(x) = bottom(x) + thickness(x). Adding
// the bottom-rocker VALUE to each Bézier tangent handle independently (the naive
// transform) is wrong: a handle is a control point, not a point on the curve, so
// inflating its y by the rocker height swings the handle and makes the deck
// bulge between knots (a visible double-hump in the rocker profile). Instead we
// sample the true deck(x) within each source segment and re-fit a cubic with the
// kernel's least-squares `bestFit`, keeping the file's knot stations but deriving
// handles from the real curve. The two outer handles are reflected to give a
// smooth tip cap.
// ---------------------------------------------------------------------------

/** Samples per source deck segment when re-fitting the absolute deck curve. */
const DECK_REFIT_SAMPLES = 16;

const reflectHandle = (end: Vec2, opposite: Vec2): Vec2 =>
  vec2(2 * end.x - opposite.x, 2 * end.y - opposite.y);

const thicknessToAbsoluteDeck = (
  deckKnots: Knot[],
  bottom: ReturnType<typeof splineFromKnots>,
  length: number,
): Knot[] => {
  const clampBottom = (x: number) => Math.min(Math.max(x, 0), length);
  const rockerAt = (x: number) => valueAt(bottom, clampBottom(x));

  // Degenerate (<2 knots): no segment to fit — shift the lone endpoint only.
  if (deckKnots.length < 2) {
    return deckKnots.map((k) => {
      const dy = rockerAt(k.end.x);
      return knot(
        vec2(k.end.x, k.end.y + dy),
        vec2(k.tangentToPrev.x, k.tangentToPrev.y + dy),
        vec2(k.tangentToNext.x, k.tangentToNext.y + dy),
        k.continuous,
        k.other,
      );
    });
  }

  const thickness = splineFromKnots(deckKnots);
  const thickMinX = deckKnots[0]!.end.x;
  const thickMaxX = deckKnots[deckKnots.length - 1]!.end.x;
  const clampThick = (x: number) => Math.min(Math.max(x, thickMinX), thickMaxX);
  const deckAbsAt = (x: number) => valueAt(thickness, clampThick(x)) + rockerAt(x);

  // Per-segment cubic fit → handles that follow the true bottom+thickness curve.
  const startHandle: Vec2[] = []; // outgoing handle of knot i (segment i)
  const endHandle: Vec2[] = []; //   incoming handle of knot i+1 (segment i)
  for (let i = 0; i < deckKnots.length - 1; i++) {
    const x0 = deckKnots[i]!.end.x;
    const x1 = deckKnots[i + 1]!.end.x;
    if (Math.abs(x1 - x0) < 1e-6) {
      // Coincident-x knots (e.g. a tip cap): no width to fit — collapse handles
      // onto the endpoints so the near-vertical segment is preserved.
      startHandle[i] = vec2(x0, deckAbsAt(x0));
      endHandle[i] = vec2(x1, deckAbsAt(x1));
      continue;
    }
    const pts: Vec2[] = [];
    for (let s = 0; s <= DECK_REFIT_SAMPLES; s++) {
      const x = x0 + ((x1 - x0) * s) / DECK_REFIT_SAMPLES;
      pts.push(vec2(x, deckAbsAt(x)));
    }
    const [, c1, c2] = bestFit(pts);
    startHandle[i] = c1;
    endHandle[i] = c2;
  }

  return deckKnots.map((k, i) => {
    const end = vec2(k.end.x, deckAbsAt(k.end.x));
    const tn = i === deckKnots.length - 1 ? null : startHandle[i]!;
    const tp = i === 0 ? null : endHandle[i - 1]!;
    return knot(
      end,
      tp ?? reflectHandle(end, tn!),
      tn ?? reflectHandle(end, tp!),
      k.continuous,
      k.other,
    );
  });
};

const clampCurveMonotonicX = (knots: Knot[], length: number): Knot[] => {
  const clampX = (v: number) => Math.min(Math.max(v, 0), length);
  let prevX = 0;
  return knots.map((k) => {
    const x = Math.min(Math.max(k.end.x, prevX), length);
    prevX = x;
    const prevHx = clampX(k.tangentToPrev.x);
    const nextHx = clampX(k.tangentToNext.x);
    if (x === k.end.x && prevHx === k.tangentToPrev.x && nextHx === k.tangentToNext.x) return k;
    return knot(
      vec2(x, k.end.y),
      vec2(prevHx, k.tangentToPrev.y),
      vec2(nextHx, k.tangentToNext.y),
      k.continuous,
      k.other,
    );
  });
};

// ---------------------------------------------------------------------------
// Fin boxes (`.s3dx` <Nb_Boxes> / <Box_N><Box>)
//
// Shape3d stores the HARDWARE (a box or plug routed into the blank), not a fin. A
// <Box> is placed by `Ref.point` (the tail end of the box), `PointCenter` (its centre,
// half a `Length` further toward the nose along the toed axis) and `AngleOz` (toe, in
// radians, positive = toe-in toward the nose for the +y fin). `Even` = a mirrored pair,
// `Central` = on the stringer, `Face` 1 = bottom. Leash plugs are the same record with
// Style 4 and a Diameter on the deck face; they are not fins.
// ---------------------------------------------------------------------------

/** Longboard-size boxes (cm): beyond this the fin is drawn as a noserider-type single. */
const LONG_BOX = 20;
/** Blade depth (cm) for a long box, whose hardware says nothing about the blade. */
const LONG_BOX_DEPTH = 22;
/** Box style ids whose fin system is known from the file (the rest keep the default). */
const BOX_STYLE_SYSTEM: Readonly<Record<number, FinSystem>> = { 5: 'futures', 6: 'fcs-ii' };

const num = (xml: string, tag: string): number => {
  const v = getChildText(xml, tag);
  return v === null || v === '' ? NaN : Number(v);
};

const point = (xml: string, tag: string): Point3d | null => {
  const inner = getChildElement(xml, tag);
  const pt = inner === null ? null : getChildElement(inner, 'Point3d');
  return pt === null ? null : parsePoint3d(pt);
};

interface FinBox {
  readonly name: string;
  readonly style: number;
  readonly specs: FinSpec[];
}

const readFinBoxes = (
  boardXml: string,
  outline: ReturnType<typeof splineFromKnots>,
  warnings: ImportWarning[],
): FinConfig => {
  const count = Math.max(0, Math.trunc(num(boardXml, 'Nb_Boxes')) || 0);
  const boxes: FinBox[] = [];
  for (let i = 0; i < count; i++) {
    const record = getChildElement(boardXml, `Box_${i}`);
    const xml = record === null ? null : getChildElement(record, 'Box');
    if (xml === null) continue;
    const name = getChildText(xml, 'Name') ?? `Box ${i}`;
    const style = num(xml, 'Style');
    const length = num(xml, 'Length');
    const center = point(xml, 'PointCenter');
    // Not a fin: a leash plug / plug (style 4, a diameter, or the deck face).
    if (
      style === 4 ||
      num(xml, 'Face') === 0 ||
      /leash|plug/i.test(name) ||
      !center ||
      !(length > 0)
    ) {
      warnings.push({
        severity: 'dropped',
        message:
          `Box '${name}' (style ${style}) is a plug or leash box, not a fin — not imported ` +
          '(box hardware is not modelled)',
      });
      continue;
    }
    const width = num(xml, 'Width');
    const toe = Number.isFinite(num(xml, 'AngleOz')) ? (num(xml, 'AngleOz') * 180) / Math.PI : 0;
    const trailingFromTail = Math.max(0, center.x - length / 2);
    const railHalf = valueAt(outline, center.x);
    const inset = Math.max(0, railHalf - Math.abs(center.y));
    if (railHalf - Math.abs(center.y) < -width / 2) {
      warnings.push({
        severity: 'info',
        message:
          `Fin box '${name}' sits ${(Math.abs(center.y) - railHalf).toFixed(1)} cm outside the rail ` +
          'in the file — placed on the rail',
      });
    }
    const onStringer = num(xml, 'Central') === 1 || Math.abs(center.y) < width / 2;
    const template = (side: -1 | 0 | 1): FinSpec => ({
      side,
      trailingFromTail,
      insetFromRail: side === 0 ? 0 : inset,
      base: length,
      depth: 0, // set from the setup's defaults below
      sweep: 0,
      toe: side === 0 ? 0 : toe,
      cant: 0,
      foil: '80/20',
      profile: 'thruster',
    });
    const specs =
      num(xml, 'Even') === 1
        ? [template(-1), template(1)]
        : [template(onStringer ? 0 : center.y < 0 ? -1 : 1)];
    boxes.push({
      name,
      style,
      specs,
    });
  }
  if (boxes.length === 0) return noFins();

  const fins = boxes.flatMap((b) => b.specs);
  const centres = fins.filter((f) => f.side === 0).length;
  const sides = fins.length - centres;
  const longCentre = fins.some((f) => f.side === 0 && f.base > LONG_BOX);
  const setup: FinSetup =
    fins.length === 1
      ? 'single'
      : sides === 2 && centres === 0
        ? 'twin'
        : sides === 2 && centres === 1
          ? longCentre
            ? '2+1'
            : 'thruster'
          : sides === 4
            ? centres === 0
              ? 'quad'
              : '5-fin'
            : fins.length === 2
              ? 'twin'
              : fins.length === 3
                ? 'thruster'
                : fins.length === 4
                  ? 'quad'
                  : '5-fin';
  const system = BOX_STYLE_SYSTEM[boxes[0]!.style] ?? 'fcs-ii';

  // Blade shape: Shape3d knows nothing of the blade, so take each role's from the setup's defaults
  // (the pair nearest the tail first by position), keeping the box's own position, size and toe.
  const defaults = defaultFinConfig(setup, system).fins;
  const defCentre = defaults.find((f) => f.side === 0) ?? defaults[0];
  const defSides = defaults
    .filter((f) => f.side === 1)
    .sort((a, b) => a.trailingFromTail - b.trailingFromTail);
  const sideRank = [
    ...new Set(fins.filter((f) => f.side !== 0).map((f) => f.trailingFromTail)),
  ].sort((a, b) => a - b);
  const merged = fins.map((f): FinSpec => {
    const def =
      f.side === 0
        ? defCentre
        : (defSides[Math.min(sideRank.indexOf(f.trailingFromTail), defSides.length - 1)] ??
          defSides[0]);
    if (!def) return { ...f, depth: 11.5 };
    return f.base > LONG_BOX
      ? { ...f, depth: LONG_BOX_DEPTH, profile: 'noserider', foil: '50/50' }
      : {
          ...f,
          depth: def.depth,
          profile: def.profile,
          foil: def.foil,
          cant: def.cant,
          sweep: def.sweep,
        };
  });
  return { setup, system, symmetrical: true, fins: merged };
};

// ---------------------------------------------------------------------------
// Main parser (shared core)
//
// The `.s3d` and `.s3dx` formats are structurally identical (same Bezier3d /
// Couples_N geometry). They differ only in which element names hold the three
// main curves, plus the `.s3dx`-only `<Protection>` flag and a `"Ref. point"`
// text fix-up. The core below is parameterized over those differences so both
// readers share the golden-tested geometry code.
// ---------------------------------------------------------------------------

interface Shape3dOptions {
  /** Human-readable format name for error messages, e.g. ".s3d" / ".s3dx". */
  readonly formatName: string;
  /** Element name holding the outline curve (XY). */
  readonly outlineTag: string;
  /**
   * Fallback outline elements tried in order when `outlineTag` is absent. A
   * Shape3d `.s3dx` always carries the outline as the top-level `<Otl>`
   * (identical to `curveDefTop2`, the apex curve); older exports may only have
   * `curveDefTop2`, and a few only `curveDefTop1`, which is the narrower RAIL
   * (tuck) line, not the outline. `rail` names the one that is that rail line:
   * reading it is allowed (those files would otherwise fail) but warned about.
   */
  readonly outlineFallbackTags?: readonly string[];
  readonly railLineTag?: string;
  /** Element name holding the bottom curve (XZ). */
  readonly bottomTag: string;
  /** Element name holding the deck curve (XZ); may be absent in the file. */
  readonly deckTag: string;
  /**
   * Element tried before `deckTag`. In `.s3dx` the top-level `<StrDeck>` is always the
   * ABSOLUTE deck, while `curveDefSide4` is a bundle of curves whose first one is, in
   * Shape3d 9.1.1.0 files, the thickness above the bottom (the absolute deck is its
   * `Stringer Top` curve further down). Reading `<StrDeck>` needs no conversion.
   */
  readonly deckPreferredTag?: string;
  /** When true, apply the `"Ref. point"` → `"Ref.point"` text fix-up (`.s3dx`). */
  readonly refPointFix?: boolean;
  /** When true, read the `<Nb_Boxes>` fin boxes into the board's fin config (`.s3dx`). */
  readonly readFins?: boolean;
  /** When true, honour a `<Protection>` flag and reject protected boards (`.s3dx`). */
  readonly checkProtection?: boolean;
}

const parseShape3d = (text: string, opts: Shape3dOptions): ParsedS3d => {
  if (typeof text !== 'string' || text.trim().length === 0) {
    throw new S3dParseError(`parse${opts.formatName} expects a non-empty string`);
  }

  // S3dxReader.java line 44: normalise the "Ref. point" tag spelling.
  const fixed = opts.refPointFix ? text.replace(/Ref\. point/g, 'Ref.point') : text;
  const xml = stripComments(fixed);

  // --- Root element: <Shape3d_design> ---
  const shape3dXml = getChildElement(xml, 'Shape3d_design');
  if (!shape3dXml) {
    throw new S3dParseError(
      `No <Shape3d_design> root element found — not a valid ${opts.formatName} file`,
    );
  }

  // --- <Board> child ---
  const boardWithLayers = getChildElement(shape3dXml, 'Board');
  // A 3D layer (`<Calque3D>`) carries its own `Couples_N` slices, outline and
  // curves. They are not the board's: drop the layers before reading anything.
  const boardXml =
    boardWithLayers === null
      ? null
      : boardWithLayers.replace(/<Calque3D\b[^>]*>[\s\S]*?<\/Calque3D>/gi, '');
  if (!boardXml) {
    throw new S3dParseError('No <Board> element found inside <Shape3d_design>');
  }

  // --- Protection flag (S3dxReader.java lines 50–54) ---
  if (opts.checkProtection) {
    const protStr = getChildText(boardXml, 'Protection');
    if (protStr !== null && Number(protStr) > 0) {
      throw new S3dParseError(
        'This board is password-protected in Shape3d and cannot be imported.',
      );
    }
  }

  const warnings: ImportWarning[] = [];

  // --- Outline (XY plane) ---
  let outlineTagUsed = opts.outlineTag;
  let outlineXml = getChildElement(boardXml, opts.outlineTag);
  for (const tag of opts.outlineFallbackTags ?? []) {
    if (outlineXml) break;
    outlineXml = getChildElement(boardXml, tag);
    if (!outlineXml) continue;
    outlineTagUsed = tag;
    if (tag === opts.railLineTag) {
      warnings.push({
        severity: 'info',
        message:
          `No <${opts.outlineTag}> (outline) element — falling back to ` +
          `<${tag}>, the rail line; the outline may be narrower than nominal`,
      });
    }
  }
  if (!outlineXml) {
    throw new S3dParseError(`Missing <${opts.outlineTag}> (outline) element in <Board>`);
  }
  const outlineBezierXml = getChildElement(outlineXml, 'Bezier3d');
  if (!outlineBezierXml) {
    throw new S3dParseError(`<${outlineTagUsed}> (outline) has no <Bezier3d> child`);
  }
  let outlineKnots = readBezierKnots(outlineBezierXml, PLANE_XY);
  if (outlineKnots.length < 2) {
    throw new S3dParseError(
      `Outline Bezier3d has ${outlineKnots.length} knot(s); at least 2 required`,
    );
  }
  // Post-process end-cap zeroing (S3dReader.java lines 56–76)
  outlineKnots = postProcessOutlineKnots(outlineKnots);

  // --- Bottom (XZ plane) ---
  const bottomXml = getChildElement(boardXml, opts.bottomTag);
  if (!bottomXml) {
    throw new S3dParseError(`Missing <${opts.bottomTag}> (bottom) element in <Board>`);
  }
  const bottomBezierXml = getChildElement(bottomXml, 'Bezier3d');
  if (!bottomBezierXml) {
    throw new S3dParseError(`<${opts.bottomTag}> (bottom) has no <Bezier3d> child`);
  }
  const bottomKnots = readBezierKnots(bottomBezierXml, PLANE_XZ);
  if (bottomKnots.length < 2) {
    throw new S3dParseError(
      `Bottom Bezier3d has ${bottomKnots.length} knot(s); at least 2 required`,
    );
  }

  // --- Board length: max end.x from outline knots ---
  let length = 0;
  for (const k of outlineKnots) {
    if (k.end.x > length) length = k.end.x;
  }

  // --- Deck (XZ plane, S3dReader.java lines 79–125) ---
  let deckKnots: Knot[];
  const deckXml =
    (opts.deckPreferredTag ? getChildElement(boardXml, opts.deckPreferredTag) : null) ??
    getChildElement(boardXml, opts.deckTag);
  if (deckXml) {
    const deckBezierXml = getChildElement(deckXml, 'Bezier3d');
    if (!deckBezierXml) {
      throw new S3dParseError(`<${opts.deckTag}> (deck) has no <Bezier3d> child`);
    }
    let rawDeckKnots = readBezierKnots(deckBezierXml, PLANE_XZ);
    if (rawDeckKnots.length < 1) {
      throw new S3dParseError('Deck Bezier3d has no knots');
    }
    // Older writers store thickness-above-bottom here; detect and convert.
    const bottomSpline = splineFromKnots(bottomKnots);
    if (deckHoldsThickness(rawDeckKnots, bottomSpline, length)) {
      rawDeckKnots = thicknessToAbsoluteDeck(rawDeckKnots, bottomSpline, length);
      warnings.push({
        severity: 'info',
        message:
          'The deck curve holds thickness above the bottom, not absolute height ' +
          '(older Shape3d writer) — converted to an absolute deck so the board is ' +
          'not self-intersecting at the nose and tail',
      });
    }
    // Inject bottom endpoints (S3dReader.java lines 117–125)
    deckKnots = injectDeckEndpoints(rawDeckKnots, bottomKnots);
  } else {
    // No deck element → generate synthetic deck (S3dReader.java lines 86–113)
    warnings.push({
      severity: 'info',
      message:
        `No <${opts.deckTag}> (deck) element found — generating a synthetic deck curve from ` +
        'thickness formula (S3dReader.java lines 86–113); deck shape may not be accurate',
    });
    deckKnots = buildSyntheticDeck(bottomKnots, length);
  }

  // --- Cross-sections (S3dReader.java lines 128–163) ---
  const rawSections: { position: number; knots: Knot[] }[] = [];
  for (let i = 0; ; i++) {
    const tag = `Couples_${i}`;
    const sliceXml = getChildElement(boardXml, tag);
    if (!sliceXml) break;

    // Position: Control_points/Polygone3d/Point3d[1].x
    // (S3dReader.java lines 140–148: item(1) is index 1 in the NodeList)
    const sectionBezierXml = getChildElement(sliceXml, 'Bezier3d');
    if (!sectionBezierXml) {
      warnings.push({ severity: 'info', message: `<${tag}> has no <Bezier3d> — skipped` });
      continue;
    }
    const sectionCtrlXml = getChildElement(sectionBezierXml, 'Control_points');
    const sectionPolyXml = sectionCtrlXml ? getChildElement(sectionCtrlXml, 'Polygone3d') : null;
    if (!sectionPolyXml) {
      warnings.push({
        severity: 'info',
        message: `<${tag}> Bezier3d missing Control_points/Polygone3d — skipped`,
      });
      continue;
    }
    const allPts = getAllChildElements(sectionPolyXml, 'Point3d');
    // index 1 = first real data point (after symmetry dummy at index 0)
    if (allPts.length < 2) {
      warnings.push({
        severity: 'info',
        message: `<${tag}> has fewer than 2 Point3d entries in Control_points — skipped`,
      });
      continue;
    }
    const posXStr = getChildText(allPts[1]!, 'x');
    const pos = posXStr !== null ? Number(posXStr) : NaN;
    if (!Number.isFinite(pos)) {
      warnings.push({
        severity: 'info',
        message: `<${tag}> position x is non-finite (${posXStr}) — skipped`,
      });
      continue;
    }

    let sectionKnots = readBezierKnots(sectionBezierXml, PLANE_YZ);
    // A real cross-section needs ≥3 control points to describe a curved
    // deck→rail→bottom half-profile. Some exports carry a degenerate 1–2 point
    // "couple" (e.g. a flat z≈0 guide line) mid-board; lofting through it pinches
    // the 3D mesh to a sliver and makes the thickness-slaving pass non-idempotent
    // (it blows the section up on a later edit). Drop these with a warning.
    if (sectionKnots.length < 3) {
      warnings.push({
        severity: 'dropped',
        message:
          `Cross-section at ${pos.toFixed(1)} cm has only ${sectionKnots.length} control point(s) — ` +
          'too few to form a valid profile, so it was removed.',
      });
      continue;
    }

    // Normalise height (S3dReader.java lines 155–163)
    sectionKnots = normaliseSectionHeight(sectionKnots);

    rawSections.push({ position: pos, knots: sectionKnots });
  }

  // --- Post-process sections (S3dReader.java lines 166–181) ---
  // Move first and last section positions to 0.2 and length-0.2
  if (rawSections.length >= 1) {
    rawSections[0]!.position = 0.2;
    rawSections[rawSections.length - 1]!.position = length - 0.2;
  }

  // Build kernel CrossSection objects sorted by position
  const interiorSections: CrossSection[] = rawSections
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((s) => crossSection(s.position, splineFromKnots(s.knots)));

  // Prepend dummy tail (position 0.0) and append dummy nose (position = length)
  // matching legacy `new BezierKnot(0,0,0,0,0,0)` (S3dReader.java lines 171–181)
  const tailDummy = crossSection(0, splineFromKnots([zeroDummyKnot()]));
  const noseDummy = crossSection(length, splineFromKnots([zeroDummyKnot()]));
  const allSections: CrossSection[] = [tailDummy, ...interiorSections, noseDummy];

  // --- Scalar metadata (S3dReader.java lines 183–187) ---
  const model = getChildText(boardXml, 'Name') ?? undefined;
  const designer = getChildText(boardXml, 'Author') ?? undefined;
  const comments = getChildText(boardXml, 'Comment') ?? undefined;

  // --- Build board ---
  // Keep the primary curves single-valued in x (guards against folded deck/
  // bottom noses in real-world exports — see clampCurveMonotonicX).
  const outlineSpline = splineFromKnots(clampCurveMonotonicX(outlineKnots, length));
  const builtBoard = board(
    outlineSpline,
    splineFromKnots(clampCurveMonotonicX(bottomKnots, length)),
    splineFromKnots(clampCurveMonotonicX(deckKnots, length)),
    allSections,
    'controlPoint',
    opts.readFins ? readFinBoxes(boardXml, outlineSpline, warnings) : noFins(),
  );

  return {
    board: builtBoard,
    metadata: { model, designer, comments },
    warnings,
  };
};

// ---------------------------------------------------------------------------
// 3D layers
// ---------------------------------------------------------------------------

/** What `DeckBot` says of a layer on the deck. One on the bottom has 256. */
const DECK_FACE = 512;

/**
 * A 3D layer: a stretch of the deck or of the bottom with a surface of its own, cut into the board or raised on it (the
 * maker's manual, "The 3D Layers"). A Shape3d board has its swallow tail and its channels as such layers.
 */
export interface S3dLayer {
  readonly face: 'deck' | 'bottom';
  readonly sides: 'both' | 'left' | 'right';
  /** Its outer edge from above: x along the board, y out from the stringer. */
  readonly outer?: Spline;
  /** Its inner edge, if it does not go in to the stringer. */
  readonly inner?: Spline;
  /** Its height on the stringer, if it goes in to it. */
  readonly middle?: Spline;
  /** Its own surface across the board, heights over the rocker: from its inner edge or the stringer to its outer edge. */
  readonly slices: readonly CrossSection[];
}

/**
 * The layers of a `.s3d` or `.s3dx` file that are switched on. `parseS3d` and `parseS3dx` give the board without them. What of
 * a layer cannot be read is left out of it: that is no reason to refuse its board.
 */
export const readS3dLayers = (text: string): S3dLayer[] =>
  getAllChildElements(stripComments(text), 'Calque3D')
    .filter((xml) => num(xml, 'Actif') === 1)
    .map((xml) => {
      const curve = (tag: string, plane: number): Spline | undefined => {
        const bezier = getChildElement(getChildElement(xml, tag) ?? '', 'Bezier3d');
        try {
          const knots = bezier === null ? [] : readBezierKnots(bezier, plane);
          return knots.length < 2 ? undefined : splineFromKnots(knots);
        } catch {
          return undefined;
        }
      };
      const [outer, inner] = [curve('OtlExt', PLANE_XY), curve('OtlInt', PLANE_XY)];
      const middle = curve('Side', PLANE_XZ);
      const slices: CrossSection[] = [];
      for (let i = 0; getChildElement(xml, `Couples_${i}`) !== null; i++) {
        const [across, along] = [PLANE_YZ, PLANE_XY].map((plane) => curve(`Couples_${i}`, plane));
        if (across && along) slices.push(crossSection(along.knots[0]!.end.x, across));
      }
      const [left, right] = ['LeftSide', 'RightSide'].map((tag) => num(xml, tag) !== 0);
      return {
        face: num(xml, 'DeckBot') === DECK_FACE ? 'deck' : 'bottom',
        sides: left === right ? 'both' : left ? 'left' : 'right',
        ...(outer && { outer }),
        ...(inner && { inner }),
        ...(middle && { middle }),
        slices,
      };
    });

// ---------------------------------------------------------------------------
// Public readers
// ---------------------------------------------------------------------------

/**
 * Parse a Shape3d `.s3d` XML string into a kernel `BezierBoard`.
 *
 * TypeScript port of `S3dReader.loadFile(BezierBoard, String)`. Accepts the
 * full text content of a `.s3d` file and returns the parsed board plus any
 * non-fatal warnings.
 *
 * @throws {S3dParseError} on malformed or structurally invalid input.
 */
export const parseS3d = (text: string): ParsedS3d =>
  parseShape3d(text, {
    formatName: '.s3d',
    outlineTag: 'Outline',
    bottomTag: 'Bottom',
    deckTag: 'Deck',
  });

/**
 * Parse a Shape3d `.s3dx` XML string into a kernel `BezierBoard`.
 *
 * TypeScript port of `S3dxReader.loadFile(BezierBoard, String)`. The `.s3dx`
 * format is identical to `.s3d` except the three main curves live in
 * `<Otl>` (outline, = `<curveDefTop2>`), `<curveDefSide0>` (bottom) and `<curveDefSide4>`
 * (deck); it applies a `"Ref. point"` text fix-up; and a `<Protection>` flag
 * `> 0` marks a password-protected board, which we reject with a clear error.
 *
 * @throws {S3dParseError} on malformed input or a password-protected board.
 */
export const parseS3dx = (text: string): ParsedS3dx =>
  parseShape3d(text, {
    formatName: '.s3dx',
    outlineTag: 'Otl',
    outlineFallbackTags: ['curveDefTop2', 'curveDefTop1'],
    railLineTag: 'curveDefTop1',
    bottomTag: 'curveDefSide0',
    deckTag: 'curveDefSide4',
    deckPreferredTag: 'StrDeck',
    refPointFix: true,
    readFins: true,
    checkProtection: true,
  });
