// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The store of the board of curves, the document of the new engine (docs/design/core-design.md, 2). It holds the board,
 * its undo history, and what the engine said of an edit it refused.
 *
 * The engine answers later than the edit, and from a worker. A board it refuses is taken back to the one before the
 * edit, and the edit leaves no step: `refuse` names the board it is about, so an answer that comes when another board
 * is already there changes nothing.
 */
import type { CurvePoint, CurvesBoard, HardEdge, Side } from '@openshaper/board2/core';
import type { OutlineSpot } from '@openshaper/board2/core/outline-reader';
import { createStore, type StoreApi } from 'zustand/vanilla';
import { createHistory, type HistoryFields } from '../history';
import { END_WIDTH, WIDTH_CHOICES, type WidthPresetId } from './outline-numbers';
import type { BoardEnd } from '../rocker-numbers';
import { BOTTOM_CHOICES, type BottomPresetId } from '../bottom-choices';
import { DECK_CHOICES, type DeckPresetId } from '../deck-choices';
import type { RailPresetId } from '../rail-choices';
import { TAIL_CHOICES, type TailPresetId } from './tail-choices';
import {
  addContour,
  contourName,
  contoursIn,
  moveContour,
  moveContourEnd,
  removeContour,
  setBottom,
  setContourDepth,
  setContourSize,
  setRunsOff,
  type ContourEnd,
  type ContourPlace,
  type ContourSize,
} from './bottom-edits';
import type { ContourKind } from './bottom-numbers';
import { setDeck } from './deck-edits';
import {
  joinFin,
  moveFin,
  setFinBlade,
  setFinNumber,
  setFins,
  setFinSystem,
  setLongBox,
  splitFin,
  type FinNumber,
  type FinSystem,
  type LongBox,
} from './fin-edits';
import { FIN_CHOICES, type FinPresetId } from './fin-numbers';
import {
  isCut,
  keepNotch,
  setNotch,
  setNotchShape,
  setNotchWidth,
  type NotchEnd,
  type NotchShape,
} from './notch-edits';
import { NOTCH_CHOICES, type NotchPresetId } from './notch-numbers';
import { addRailPoint, moveRailPoint, removeRailPoint } from './rail-curve-edits';
import {
  CHANNEL_CHOICES,
  followBoard,
  moveChannelPoint,
  setChannelCount,
  setChannelFlat,
  setChannelProfile,
  setChannels,
  setChannelWall,
  type ChannelEnd,
  type ChannelProfile,
  type ChannelSide,
} from './channel-edits';
import type { ChannelPresetId } from './bottom-numbers';
import { copyRail, pasteRailAt, pasteWholeRail, type CopiedRail } from './rail-copy';
import {
  addEdge,
  followFins,
  moveEdge,
  moveMoreEdge,
  pullMoreEdge,
  removeMoreEdge,
  roundEnd,
  setEdgeHard,
  setMoreEdgeHard,
  type EdgeEnd,
} from './edge-edits';
import type { PlaceName, PlacesEnd } from './places';
import { setRails } from './rail-edits';
import { RAIL_CHOICES } from './rail-numbers';
import {
  bothSides,
  copySide,
  makeSame,
  onSide,
  setContourSide,
  type Sided,
  type SidedPart,
} from './side-edits';
import {
  type RailNumber,
  addPlace,
  removePlace,
  setSectionValue,
  type SectionCurve,
  type SectionPart,
} from './section-edits';
import { setTail } from './tail-edits';
import { addWing, chooseWings, removeWing, setWing, type Wing } from './wing-edits';
import { WING_CHOICES, type WingPresetId } from './wing-numbers';
import { ROCKER_CHOICES, usualRocker, type RockerPresetId } from './rocker-list';
import {
  addPoint,
  moveDeckPoint,
  moveRockerPoint,
  removePoint,
  setEndRocker,
  setPointRise,
  setThickness,
  type CurveReader,
} from './edits';
import {
  addOutlinePoint,
  boardWidth,
  totalWidth,
  moveOutlinePoint,
  removeOutlinePoint,
  setCorner,
  setEndWidth,
  setLength,
  setWidth,
} from './outline-edits';
import { resizeBoard, type Resize } from './resize-edits';

export interface CurvesHistoryEntry {
  readonly board: CurvesBoard;
  readonly name: string;
  readonly label: string;
}

export interface CurvesState extends HistoryFields<CurvesHistoryEntry> {
  readonly board: CurvesBoard;
  /** What the board started from. */
  readonly name: string;
  /** Why the last edit was taken back, until the next one. */
  readonly refusal: string | null;
  /** The board as the last edit left it, or null where it came here by opening it, by undo or by redo. */
  readonly edited: CurvesBoard | null;
  /** Another board in place of this one: a step like any other, so what was drawn is an undo away. */
  open(name: string, board: CurvesBoard): void;
  /** Move a point, the first being 0 at the tail. In a drag every call starts from the board the drag began with. */
  moveRocker(i: number, to: CurvePoint): void;
  moveDeck(i: number, height: number): void;
  /** A rocker point's height over the board's lowest point, cm. */
  setPointRise(i: number, rise: number): void;
  /** An end's height over the lowest point, or its thickness at the middle, cm. */
  setRocker(end: BoardEnd, rise: number): void;
  setThickness(thickness: number): void;
  /** One of the usual rockers at an end. */
  chooseRocker(end: BoardEnd, id: RockerPresetId): void;
  /** One more point on the rocker and the deck at a place along the board, 0 to 1, or one less. */
  addPoint(at: number): void;
  removePoint(i: number): void;
  /** The same for the outline: a point's place along the board, 0 to 1, and how far out it is, cm. */
  moveOutline(i: number, to: CurvePoint): void;
  addOutlinePoint(spot: OutlineSpot): void;
  removeOutlinePoint(i: number): void;
  /** The radius of a corner, cm. */
  setCorner(i: number, radius: number): void;
  setLength(length: number): void;
  /** The whole board in another size (`resize-edits.ts`). */
  resize(by: Resize): void;
  /** The greatest width, cm, and the width a foot from an end as a share of it. */
  setWidth(width: number): void;
  setEndWidth(end: BoardEnd, share: number): void;
  chooseWidth(end: BoardEnd, id: WidthPresetId): void;
  /** One of the usual tails, decks, bottoms or rails. */
  chooseTail(id: TailPresetId): void;
  chooseWings(id: WingPresetId): void;
  /** Wing `i`'s place (cm from the tail), depth or roundness; the one nearest the tail is 0. */
  setWing(i: number, to: Partial<Wing>): void;
  /** One pair of wings more, ahead of the others. */
  addWing(): void;
  /** The foremost pair off. */
  removeWing(): void;
  chooseDeck(id: DeckPresetId): void;
  chooseBottom(id: BottomPresetId): void;
  chooseRails(id: RailPresetId): void;
  /** One of the usual edges of a cut tail, how far in from the cut it starts, cm, and one of its shares. */
  chooseNotch(id: NotchPresetId): void;
  setNotchWidth(end: NotchEnd, width: number): void;
  setNotchShape(name: NotchShape, value: number): void;
  /** What a line of the deck or the bottom, or a number of the rail, says at a place along the board, 0 to 1. */
  setSection(curve: SectionCurve, at: number, value: number): void;
  /** A place of its own there for all of a part's curves, so that it can be shaped by itself, or one less. */
  addPlace(part: SectionPart, at: number): void;
  removePlace(part: SectionPart, at: number): void;
  /** A contour of the bottom, by its number in the board's list: its depth where it is deepest, cm. */
  setContourDepth(i: number, depth: number): void;
  /** One of its four places, or an end of it with its fade, cm from the tail; and whether it runs off the tail. */
  moveContour(i: number, which: ContourPlace, x: number): void;
  moveContourEnd(i: number, which: ContourEnd, x: number): void;
  setRunsOff(i: number, off: boolean): void;
  /** How wide it is, as a share of the line width. */
  setContourSize(i: number, size: ContourSize, value: number): void;
  /** One more, the usual one of its kind, or one less. */
  addContour(kind: ContourKind): void;
  removeContour(i: number): void;
  /** How hard the edge under the tail is, 0 to 1, and where it begins to fade or is gone, cm from the tail. */
  setEdgeHard(hard: number): void;
  moveEdge(which: EdgeEnd, x: number): void;
  /** The more hard lines, each known by its number among them (`moreEdges`). Places are cm from the tail. */
  addEdge(seam: HardEdge['seam']): void;
  removeMoreEdge(i: number): void;
  setMoreEdgeHard(i: number, hard: number): void;
  moveMoreEdge(i: number, place: PlaceName, x: number): void;
  pullMoreEdge(i: number, end: PlacesEnd, x: number): void;
  roundEnd(i: number, end: PlacesEnd, on: boolean): void;
  /** One of the usual fin setups, and what holds the fins. */
  chooseFins(id: FinPresetId): void;
  chooseFinSystem(system: FinSystem): void;
  /** The long box of a single fin or a noserider; without one, the usual. */
  chooseLongBox(longBox?: LongBox): void;
  /** One number, or the blade and foil, of fin `i`; of both sides of a pair. */
  setFin(i: number, name: FinNumber, value: number): void;
  setFinBlade(i: number, to: Parameters<typeof setFinBlade>[2]): void;
  /** The back of fin `i`'s base, cm from the tail, and how far in from the rail it is. */
  moveFin(i: number, x: number, inset: number): void;
  /** The pair `i` as a left and a right fin, and a lone one as a pair again with the numbers of the side kept. */
  splitFin(i: number): void;
  joinFin(i: number, keep: Side): void;
  /** The side the next edits of the outline, the rail and its edges are for. It is no part of the board. */
  readonly side: Sided;
  setSide(side: Sided): void;
  /** One side's outline with its tail, or rail with its hard edges, on the other too; and all of one side on both. */
  copySide(part: SidedPart, from: Side): void;
  makeSame(keep: Side): void;
  /** A double concave or channels on one side only, or on both. */
  setContourSide(i: number, side: Side | undefined): void;
  /** The rail that was last copied; it is kept while other boards are opened. */
  readonly copied: CopiedRail | null;
  /** Takes the rail, with its numbers where the board is cut at `at`. */
  copyRail(at: number): void;
  pasteRail(at: number): void;
  pasteWholeRail(withEdges: boolean): void;
  /** One of the rail's numbers along the board, point by point. */
  moveRailPoint(name: RailNumber, i: number, to: CurvePoint): void;
  addRailPoint(name: RailNumber, at: number): void;
  removeRailPoint(name: RailNumber, i: number): void;
  /** A usual set of channels, or none. */
  chooseChannels(id: ChannelPresetId): void;
  /** The set that is contour `i`. */
  setChannelCount(i: number, each: number): void;
  moveChannelPoint(i: number, end: ChannelEnd, side: ChannelSide, out: number): void;
  setChannelProfile(i: number, profile: ChannelProfile): void;
  setChannelWall(i: number, wall: number): void;
  setChannelFlat(i: number, cm: number): void;
  beginEdit(): void;
  endEdit(): void;
  undo(): void;
  redo(): void;
  /** The engine refuses `board`. */
  refuse(board: CurvesBoard, why: string): void;
  /** The same for a board the engine can build and nobody could make: only what an edit just made is taken back. */
  takeBack(board: CurvesBoard, why: string): void;
}

export type CurvesStore = StoreApi<CurvesState>;

const NAMES: Readonly<Record<BoardEnd, string>> = { nose: 'Nose rocker', tail: 'Tail rocker' };
const WIDTHS: Readonly<Record<BoardEnd, string>> = { nose: 'Nose width', tail: 'Tail width' };
const PARTS: Readonly<Record<SectionPart, string>> = {
  deck: 'Deck',
  bottom: 'Bottom',
  rail: 'Rails',
};

export function createCurvesStore(
  first: { readonly name: string; readonly board: CurvesBoard },
  reader: CurveReader,
): CurvesStore {
  return createStore<CurvesState>((set, get) => {
    const history = createHistory<CurvesState, CurvesHistoryEntry>(get, (patch) => set(patch), {
      snapshot: ({ board, name }, label) => ({ board, name, label }),
      restore: (_, { board, name }) => ({ board, name, refusal: null, edited: null }),
    });
    let origin: CurvesBoard | null = null;
    const edit = (change: (from: CurvesBoard) => CurvesBoard, label: string): void => {
      const { board, editing } = get();
      let next: CurvesBoard;
      try {
        next = keepNotch(change((editing ? origin : null) ?? board));
      } catch (e) {
        // what follows the outline, a usual set of channels, cannot be laid on one that the engine refuses
        if (!(e instanceof Error && e.name === 'Refused')) throw e;
        set({ refusal: e.message });
        return;
      }
      if (next !== board) history.commit({ board: next, refusal: null, edited: next }, label);
    };
    /** `change`, with a usual set of channels kept the usual one for the board that comes of it. */
    const follow =
      (change: (from: CurvesBoard) => CurvesBoard) =>
      (from: CurvesBoard): CurvesBoard =>
        followBoard(from, change(from), reader);
    /** An edit of the outline, the rail or the edges, for the side in hand. */
    const sided = (change: (from: CurvesBoard) => CurvesBoard, label: string): void => {
      let differ = false;
      edit((from) => {
        const next = onSide(from, get().side, change, reader);
        differ = next === null;
        return next ?? from;
      }, label);
      if (differ) set({ refusal: 'The two sides differ here: choose Left or Right.' });
    };
    /** An edit of the whole board that the two sides go through each by itself. */
    const whole = (change: (from: CurvesBoard) => CurvesBoard, label: string): void =>
      edit((from) => bothSides(from, change, reader), label);
    /** The part of the board a line of a cut through it belongs to. */
    const inPart = (part: SectionPart): typeof edit => (part === 'rail' ? sided : edit);
    /** The edge of a cut is one for both: where only the right side is cut, it is that side's. */
    const notched = (change: (from: CurvesBoard) => CurvesBoard, label: string): void => {
      if (get().side === 'both' && get().board.right?.outline && !isCut(get().board))
        edit((from) => onSide(from, 'right', change, reader)!, label);
      else sided(change, label);
    };
    /** An edit of contour `i`, by the name a shaper gives it. */
    const contour = (i: number, what: string, change: (b: CurvesBoard) => CurvesBoard): void => {
      const c = contoursIn(get().board)[i];
      if (c) edit(change, `${contourName(c)}: ${what}`);
    };
    return {
      ...first,
      refusal: null,
      edited: null,
      past: [],
      future: [],
      editing: false,
      copied: null,
      side: 'both',
      setSide: (side) => set({ side }),
      copySide: (part, from) =>
        edit(
          (b) => copySide(b, part, from, reader),
          `${part === 'outline' ? 'Outline' : 'Rails'}: the ${from} on both sides`,
        ),
      makeSame: (keep) => edit((b) => makeSame(b, keep, reader), `Both sides as the ${keep}`),
      setContourSide: (i, side) =>
        contour(i, side ? `${side} side` : 'both sides', (b) => setContourSide(b, i, side)),
      open: (name, board) => {
        set({ side: 'both' });
        history.commit({ name, board, refusal: null, edited: null }, `Open ${name}`);
      },
      moveRocker: (i, to) =>
        edit((b) => moveRockerPoint(b, i, to, reader.read), 'Move rocker point'),
      moveDeck: (i, height) => edit((b) => moveDeckPoint(b, i, height), 'Move deck point'),
      setPointRise: (i, rise) => edit((b) => setPointRise(b, i, rise, reader), 'Move rocker point'),
      setRocker: (end, rise) => edit((b) => setEndRocker(b, end, rise, reader), NAMES[end]),
      setThickness: (t) => edit((b) => setThickness(b, t, reader), 'Thickness'),
      chooseRocker: (end, id) => {
        const { label } = ROCKER_CHOICES[end].find((c) => c.id === id)!;
        edit(
          (b) => setEndRocker(b, end, usualRocker(end, id, b.length), reader),
          `${NAMES[end]}: ${label}`,
        );
      },
      addPoint: (at) => edit((b) => addPoint(b, at, reader), 'Add point'),
      removePoint: (i) => edit((b) => removePoint(b, i), 'Delete point'),
      moveOutline: (i, to) =>
        sided((b) => moveOutlinePoint(b, i, to, reader), 'Move outline point'),
      addOutlinePoint: (spot) => sided((b) => addOutlinePoint(b, spot), 'Add outline point'),
      removeOutlinePoint: (i) => sided((b) => removeOutlinePoint(b, i), 'Delete outline point'),
      setCorner: (i, radius) => sided((b) => setCorner(b, i, radius), 'Corner radius'),
      setLength: (length) =>
        whole((b) => {
          const next = setLength(b, length, reader);
          // the fins keep their shares along the board, and an edge that follows them goes too
          return next === b ? b : followFins(next);
        }, 'Length'),
      resize: (by) =>
        edit(
          follow((b) => bothSides(b, (side) => resizeBoard(side, by, reader), reader)),
          'Resize',
        ),
      setWidth: (width) => {
        const { board } = get();
        // two outlines are each made as much wider as the number that is shown
        const by = board.right?.outline && width / totalWidth(board, reader).width;
        const to = (b: CurvesBoard): number => (by ? boardWidth(b, reader) * by : width);
        edit(
          follow((b) => bothSides(b, (side) => setWidth(side, to(side), reader), reader)),
          'Width',
        );
      },
      setEndWidth: (end, share) =>
        sided(
          follow((b) => setEndWidth(b, end, share, reader)),
          WIDTHS[end],
        ),
      chooseWidth: (end, id) => {
        const { label } = WIDTH_CHOICES[end].find((c) => c.id === id)!;
        sided(
          follow((b) => setEndWidth(b, end, END_WIDTH[id], reader)),
          `${WIDTHS[end]}: ${label}`,
        );
      },
      chooseTail: (id) => {
        const { label } = TAIL_CHOICES.find((c) => c.id === id)!;
        sided(
          follow((b) => setTail(b, id, reader)),
          `Tail: ${label}`,
        );
      },
      chooseWings: (id) => {
        const { label } = WING_CHOICES.find((c) => c.id === id)!;
        sided((b) => chooseWings(b, id, reader), `Wings: ${label}`);
      },
      setWing: (i, to) => sided((b) => setWing(b, i, to, reader), 'Change wing'),
      addWing: () => sided((b) => addWing(b, reader), 'Add wings'),
      removeWing: () => sided((b) => removeWing(b, reader), 'Take wings off'),
      chooseDeck: (id) => {
        const { label } = DECK_CHOICES.find((c) => c.id === id)!;
        edit((b) => setDeck(b, id), `Deck: ${label}`);
      },
      chooseBottom: (id) => {
        const { label } = BOTTOM_CHOICES.find((c) => c.id === id)!;
        edit((b) => setBottom(b, id), `Bottom: ${label}`);
      },
      chooseRails: (id) => {
        const { label } = RAIL_CHOICES.find((c) => c.id === id)!;
        sided((b) => setRails(b, id), `Rails: ${label}`);
      },
      chooseNotch: (id) => {
        const { label } = NOTCH_CHOICES.find((c) => c.id === id)!;
        notched((b) => setNotch(b, id, reader), `Notch: ${label}`);
      },
      setNotchWidth: (end, width) => notched((b) => setNotchWidth(b, end, width), 'Notch width'),
      setNotchShape: (name, value) => notched((b) => setNotchShape(b, name, value), 'Notch shape'),
      setSection: (curve, at, value) =>
        inPart(curve.part)(
          (b) => setSectionValue(b, curve, at, value, reader),
          `${PARTS[curve.part]} shape`,
        ),
      addPlace: (part, at) =>
        inPart(part)((b) => addPlace(b, part, at, reader), `${PARTS[part]}: add a place`),
      removePlace: (part, at) =>
        inPart(part)((b) => removePlace(b, part, at), `${PARTS[part]}: delete a place`),
      setContourDepth: (i, depth) =>
        contour(i, 'depth', (b) => setContourDepth(b, i, depth, reader)),
      moveContour: (i, which, x) => contour(i, 'length', (b) => moveContour(b, i, which, x)),
      moveContourEnd: (i, which, x) => contour(i, 'length', (b) => moveContourEnd(b, i, which, x)),
      setRunsOff: (i, off) =>
        contour(i, off ? 'runs off the tail' : 'fades out', (b) => setRunsOff(b, i, off)),
      setContourSize: (i, size, value) =>
        contour(i, 'width', (b) => setContourSize(b, i, size, value)),
      addContour: (kind) => edit((b) => addContour(b, kind), 'Bottom: add a contour'),
      removeContour: (i) => contour(i, 'delete', (b) => removeContour(b, i)),
      setEdgeHard: (hard) => sided((b) => setEdgeHard(b, hard), 'Hard edge'),
      moveEdge: (which, x) => sided((b) => moveEdge(b, which, x), 'Hard edge length'),
      // for both, it is a new line of both, whatever the lines beside it
      addEdge: (seam) =>
        (get().side === 'both' ? edit : sided)((b) => addEdge(b, seam), 'Add a hard line'),
      removeMoreEdge: (i) => edit((b) => removeMoreEdge(b, i), 'Delete a hard line'),
      setMoreEdgeHard: (i, hard) => edit((b) => setMoreEdgeHard(b, i, hard), 'Hard line'),
      moveMoreEdge: (i, place, x) => edit((b) => moveMoreEdge(b, i, place, x), 'Hard line length'),
      pullMoreEdge: (i, end, x) => edit((b) => pullMoreEdge(b, i, end, x), 'Hard line length'),
      roundEnd: (i, end, on) => edit((b) => roundEnd(b, i, end, on), 'Hard line length'),
      chooseFins: (id) => {
        const { label } = FIN_CHOICES.find((c) => c.id === id)!;
        edit(
          follow((b) => setFins(b, id)),
          `Fins: ${label}`,
        );
      },
      chooseFinSystem: (system) =>
        edit(
          follow((b) => setFinSystem(b, system)),
          'Fin system',
        ),
      chooseLongBox: (longBox) =>
        edit(
          follow((b) => setLongBox(b, longBox)),
          'Long box',
        ),
      setFin: (i, name, value) =>
        edit(
          follow((b) => setFinNumber(b, i, name, value, reader)),
          'Fin',
        ),
      setFinBlade: (i, to) =>
        edit(
          follow((b) => setFinBlade(b, i, to, reader)),
          'Fin blade',
        ),
      moveFin: (i, x, inset) =>
        edit(
          follow((b) => moveFin(b, i, x, inset, reader)),
          'Move fin',
        ),
      splitFin: (i) =>
        edit(
          follow((b) => splitFin(b, i)),
          'Fins: one on each side',
        ),
      joinFin: (i, keep) =>
        edit(
          follow((b) => joinFin(b, i, keep)),
          `Fins: a pair, as on the ${keep}`,
        ),
      copyRail: (at) => {
        const { name, board } = get();
        const from = reader.sideOf(board, get().side === 'right' ? 'right' : 'left');
        set({ copied: copyRail(name, from, at, reader) });
      },
      pasteRail: (at) => {
        const { copied } = get();
        if (copied) sided((b) => pasteRailAt(b, copied, at, reader), 'Paste rail');
      },
      pasteWholeRail: (withEdges) => {
        const { copied } = get();
        if (copied) sided((b) => pasteWholeRail(b, copied, withEdges), 'Paste the whole rail');
      },
      moveRailPoint: (name, i, to) =>
        sided((b) => moveRailPoint(b, name, i, to), 'Move rail point'),
      addRailPoint: (name, at) => sided((b) => addRailPoint(b, name, at, reader), 'Add rail point'),
      removeRailPoint: (name, i) => sided((b) => removeRailPoint(b, name, i), 'Delete rail point'),
      chooseChannels: (id) => {
        const { label } = CHANNEL_CHOICES.find((c) => c.id === id)!;
        edit((b) => setChannels(b, id, reader), `Channels: ${label}`);
      },
      setChannelCount: (i, each) =>
        edit((b) => setChannelCount(b, i, each, reader), 'Channels: how many'),
      moveChannelPoint: (i, end, side, out) =>
        edit((b) => moveChannelPoint(b, i, end, side, out, reader), 'Move channel line'),
      setChannelProfile: (i, profile) =>
        edit((b) => setChannelProfile(b, i, profile, reader), 'Channels: shape'),
      setChannelWall: (i, wall) =>
        edit((b) => setChannelWall(b, i, wall, reader), 'Channels: wall'),
      setChannelFlat: (i, cm) =>
        edit((b) => setChannelFlat(b, i, cm, reader), 'Channels: flat between'),
      beginEdit: () => {
        if (!get().editing) origin = get().board;
        history.beginEdit();
      },
      endEdit: () => {
        origin = null;
        history.endEdit();
      },
      undo: () => history.undo(),
      redo: () => history.redo(),
      refuse: (board, why) => {
        const { board: now, past, editing } = get();
        // a drag that goes on is judged when it ends
        if (now !== board || editing) return;
        const before = past.at(-1);
        set({
          refusal: why,
          ...(before && {
            board: before.board,
            name: before.name,
            past: past.slice(0, -1),
            future: [],
          }),
        });
      },
      takeBack: (board, why) => {
        if (get().edited === board) get().refuse(board, why);
      },
    };
  });
}
