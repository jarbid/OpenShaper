# Channels (formulation, 2026-12-24)

Status: a design, nothing is built. First version: the numbers marked "to measure" are not in yet. Tags as in `core-design.md`: **M** measured, **S** from a source, **A** argued, **O** our own choice of number, **P** proposal. Lengths in cm unless stated.

## 1. In plain words

- **Channels are straight grooves in the back of the bottom**, two, three or four on each side of the stringer. Each has two **lips**: real edges, where the flat bottom breaks into the groove.
- **They run straight out of the board.** Where a groove reaches the tail's edge, the rail or the wall of a notch, it goes on as if the board were longer, and cuts its own outline out of the lower half of the rail. Look at the tail from behind and you see the grooves, crisp, with the rail standing untouched above them.
- **At the front they come out of nothing.** The groove gets deeper from zero, and its lips grow from no edge at all to a sharp one.
- **One tap puts in a set.** Then pull four points on the bottom: where the set's inner and outer line start, and where they go at the tail. The channels share the room between them evenly.
- **Nothing else moves.** Rocker, deck, outline and rail stay where they are. Foam is taken away, and the app says how much is left.

## 2. Which channels are only a hollow, and which need faces of their own

| What the shaper wants                                                | How it is made                                         |
| -------------------------------------------------------------------- | ------------------------------------------------------ |
| A soft hollow with no edge, a quarter of the line width across or more | A contour as today (rule 9): one more term of the bottom |
| Anything with a lip, however soft it looks                           | Faces of its own, this note                            |
| A soft groove narrower than that                                     | Refused as a contour today; here with a small lip angle  |

A lip is a jump in slope. A smooth surface cannot have one, and a surface that is asked for it ripples beside it by about a third of the jump (`convert-channel-patch.md`, M). A narrow smooth hollow does not work either: one a tenth of the line width across, 5 mm deep and run off the tail, asks for 16,000 to 25,000 controls, folds corners on three of the six starting boards and is refused on a fourth (M). So a channel is never built as a narrow hollow.

The **record** is still a contour's: a `kind`, a `depth` that is a curve along the board, and the four `places`. The height of a channel's floor is still "the bottom plus depth times profile". What differs is which faces carry it.

## 3. What is stored

One set of channels, the same on both sides of the stringer, as one more kind of `Contour` in `core/types.ts`:

```ts
  | {
      /** A set of straight channels each side of the stringer, with lips. */
      readonly kind: 'channels';
      /** How many on each side, 1 to 4. */
      readonly each: number;
      /** Where the set's inner and outer line are where it starts, out from the stringer, */
      readonly front: readonly [inner: number, outer: number];
      /** and where they are at its other end, or at the tail. Both as shares of the line width where it starts. */
      readonly back: readonly [inner: number, outer: number];
      /** The flat between two channels, as a share of a channel's width. 0: they share a lip. */
      readonly land: number;
      /** Its cross-section: a wedge, an arc, or a flat floor between two walls. */
      readonly profile: 'wedge' | 'round' | 'flat';
      /** How wide a wall is, as a share of the channel's width. An arc has none. */
      readonly wall: number;
    }
```

with `depth` (cm, at its deepest line) and `places` from the shared part of the type. `places` that begin `[0, 0, ...]` run the set off the tail at its full depth; that is also what dragging a channel's end past the end of the board stores.

**In a file.** `contours` holds it, so nothing is added to the board itself. `core/board-file.ts` gets one more line in the table `contour`, which does not compile without it:

```ts
  channels: object<Kind<'channels'>>({
    kind: word({ channels: true }),
    each: number,
    front: numbers<Kind<'channels'>['front']>(2),
    back: numbers<Kind<'channels'>['back']>(2),
    land: number,
    profile: word({ wedge: true, round: true, flat: true }),
    wall: number,
    depth: curve,
    places,
  }),
```

`BOARD_FILE_VERSION` stays 1: an older app meets a `kind` it has no table for and refuses the file with "This board was made with a newer OpenShaper. Reload the page to get it." Old files read as before.

### 3.1 What the numbers mean (rule 10 of `core-design.md` 2.1, when built)

With `x1 = end · length` where the set starts, `x0 = start · length` its other end, and `Wf = W(x1)` the line width at its start:

1. **The set's two lines are straight in plan.** The inner one goes through `(x1, Wf · front[0])` and `(x0, Wf · back[0])`, the outer one through the second numbers. Past `x0` they go straight on, to wherever the board ends.
2. **The room between them is shared out evenly.** With n channels, a channel takes `1 / (n + (n - 1) land)` of it and a flat `land` times that. So every lip is a straight line too, and lines that are in order at both ends never cross.
3. **Across one channel**, t runs from 0 at its inner lip to 1 at its outer lip, along a line square to the stringer:

   ```
   round   p = 4t(1 - t)
   wedge   p = t / (1 - wall) up to t = 1 - wall,  (1 - t) / wall from there: the steep wall is on the rail's side
   flat    p = t / wall up to t = wall,  1,  (1 - t) / wall from t = 1 - wall
   ```

4. **The floor** is `z = B(x, y) + depth(x) · h(x) · p(t)`, where B is the bottom without channels, contours included, and h is rule 8's strength with `hard` = 1.

The rail, the deck and the panel in front of the set read B and never the floor. So the rail above a channel is the rail the board has without it.

## 4. How the surface is made

Today the skin is one ring (the rail) and two panels (deck, bottom), and the bottom meets the ring along one seam, the foot of the tuck. A channel has to cross that seam, the tuck and the hard edge. The idea is to **cut both along the channel's own lines, so that every piece has four sides**:

- the bottom behind the front of the set becomes **strips**, each between two neighbouring lines;
- the ring over a channel becomes a **shorter rectangle**: the same rail, from the deck's edge down to where the channel's floor comes out through it. That curve is the channel's **mouth**.

```
seen from below, one half, tail at the left

  ═══ rail ═══════════════╤══════════════════════════
  outer band              │
  lip  ───────────────────┤
  channel  ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒│      the bottom as today
  lip  ───────────────────┤      (one face, both halves)
  flat                    │
  lip  ───────────────────┤
  channel  ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒│
  lip  ───────────────────┤
  centre strip            │
  ─ ─ stringer ─ ─ ─ ─ ─ ─┴─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─
  mouths                 cut
```

### 4.1 The bottom in front

The bottom without channels is built as today (`panelOn`, `core/panel.ts`). It is split along one of its own cross lines, a line of constant u that lies wholly in front of where the set starts (`splitSurface` in `packages/geom`, exact). The front part stays as it is and the back part is replaced.

### 4.2 The strips

Between two neighbouring straight lines, from the cut to the end of the board, runs one strip. With F(τ) its piece of the cut and E(τ) its piece of the board's edge, its plan is ruled by straight lanes:

```
P(σ, τ) = (1 - σ) F(τ) + σ E(τ),      σ 0 at the cut and 1 at the board's edge, τ across
```

F and E are cubic splines, so the plan is one as it stands and nothing is solved for it. Its height is a cubic spline in both directions through the exact heights of 3.1 where the two directions' Greville points cross, as a panel's is.

- **A line between two strips is one curve**, worked out once from the exact heights along it. Both strips have it as their edge, number for number.
- **At the cut** a strip has its piece of the cut's own curve as its edge, and its second row lies in the front part's tangent plane.
- **At the end of a flat** it ends on the ring's foot, and its second row lies in the smooth ring's tangent plane, as the bottom does today.
- **At the end of a channel** it ends on the mouth, and nothing is asked of its slope: that corner is meant to be sharp.
- **The foot of a wall**, where a wedge or a flat floor turns, is a straight line as a lip is. So a wall and a floor are strips of their own.
- **The centre strip** goes across the stringer, from the first lip on one side to the first on the other.

**Its plan cannot fold.** Along a lane P is a straight line in σ, so the plan's Jacobian is one too. It has one sign everywhere if it has that sign at both ends, and that says: every lane crosses the cut, and the board's edge, from the same side. Both are known before anything is built.

### 4.3 The outer band

The bottom between the outermost line and the rail is not such a strip: its outer side is the ring's foot, which is curved. It is **today's panel with the outermost line in the place of the other rail**: points spread evenly between the line and the ring's foot, and the bow of its two end edges eased out over the same `blend` and `ease` as a panel's.

Its fourth corner is today's, where the ring's foot heads at 45 degrees, if the line leaves the board behind that. If the line leaves through the rail in front of it, the band is a wedge that comes to a point there. Then the corner is a new one on the ring's foot, a little in front of the exit: a corner of 180 degrees on a smooth curve, like today's four.

**Why it should not fold (A).** Without the bow, P = (1 - τ) line(σ) + τ foot(σ), so across the band the Jacobian is a straight line in τ. On the line it is positive because the foot lies outside the line. On the foot it is the distance from a point of the line to the foot's tangent, positive wherever the outline is rounded outward. It comes to nothing only at the new corner. What the bow does to that is the first thing to test (12).

### 4.4 The rail over a channel

**The mouth.** At a station s of the ring between a channel's two lips, the floor is carried straight on under the rail. Going up the rail's exact section from its foot, the mouth is where "floor less rail" comes down to nothing. 6 says when that happens once and only once. At the two lips the channel has no depth, so there the mouth is the ring's own foot.

**The piece.** The same exact section, `section(s)` with its hard edge, from the deck's edge to the mouth, is laid out on the ring's own knots across (v from 1 to 3, the triple knot at 2). Let `len(s, v)` be the length along the section from the deck's edge to v, and s0 and s1 the stations of the two lips. Row v stands at the share

```
a(s, v) = (1 - c) len(s0, v) / len(s0, 3) + c len(s1, v) / len(s1, 3),      c = (s - s0) / (s1 - s0)
```

of the length to the mouth. So at both lips the rows are the ring's own rows, and the piece's sides are **the ring's own columns, number for number**. Between them the rows close up toward the deck's edge as the mouth rises.

Everything else is as `panelOn` does it: a square system through exact values, the column beside each side in the ring's tangent plane, the row beside the deck's edge along the section's own slope there, both sides of the row v = 2 along one tangent, and spans halved until the piece is within the ring's limit. It reads the exact section and not the finished ring, so the board still has one definition.

**Over a flat, and everywhere else,** the rail is the finished ring itself, split exactly at the lips' stations. Its hard edge ends at one lip and goes on at the next.

## 5. Continuity, and the special places

| Place            | What holds                                                                                                                                                                                                                                                        |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inside each face | Continuous curvature                                                                                                                                                                                                                                              |
| The front cut    | One curve. Tangent planes within 0.05 degrees. The exact shape has continuous curvature across it, since the depth starts from zero with its slope and its curvature                                                                                              |
| Lips             | A designed crease. Its angle square to the lip is that of `depth · h · p' / width`: 40 degrees for an arc 2.4 wide and 0.5 deep. It grows from nothing at the front with h. Along itself a lip is as smooth as the bottom under it                                |
| Stringer         | The centre strip is even and level across it, as the bottom is today. No lip may lie on it                                                                                                                                                                        |
| Tuck             | Over a flat it is the ring's own. Over a channel its lower part is gone, up to the mouth                                                                                                                                                                          |
| Hard edge        | Ends where a lip leaves and starts again at the next. Between them the mouth is the edge: a true corner between the floor and the rail, as sharp as the two make it                                                                                               |
| Widest line      | Stays where it is, upright. A deep channel's mouth passes above it: then it ends at the mouth and goes on past the channel. Half an inch does that on every tail (M, 7)                                                                                           |
| Tail             | On a square or a squash the grooves leave straight back. On a round tail, a pin, a wing or the walls of a notch they leave at a slant, still straight: nothing bends toward the edge. On the stringer the centre strip ends on the foot round the tip, as today    |
| A lip's end      | Four faces meet there: the flat, the channel, and the rail over each. The point lies on the ring's foot                                                                                                                                                           |
| Nose             | Nothing happens there: a set runs off the tail or ends before it                                                                                                                                                                                                  |
| Set that ends    | With `start` above 0 the set closes at the back as it does in front, with a second cut. Then there is no mouth, no slant and no outer band with a new corner: the simplest case                                                                                   |

## 6. Assumptions

1. The lines are straight in plan, in order, and each leaves the board once.
2. Depths are straight up, as every height is.
3. **The rail's edge is hard where a channel leaves**, and steeper there than the channel's side. With α the angle at which the rail leaves the bottom, and θ the angle between the channel's line and the outline, the mouth is one curve where

   ```
   (depth / width) · p' · cos θ  <  tan α
   ```

   on the side of the channel that climbs toward the edge it leaves through: the inner side at the rail, the outer side at the wall of a notch. Straight out of a square tail θ is 90 degrees, and any wall does. On a soft rail α is 0, so nothing leaves at a slant: there the mouth would run out along the lip in a corner of no angle.
4. One set of channels to a board, the same on both sides until two sides are built (`core-two-sides.md`).
5. The bottom's formula is read out to the mouth, less than a tuck's width past the ring's foot. It is defined that far (rule 5: 1.4 of the line width).

What assumption 3 allows, from the rails measured at the six starting boards' tails (M for α, the rest by the formula):

| The channel leaves through         | α       | θ      | Steepest side allowed |
| ---------------------------------- | ------- | ------ | --------------------- |
| A square or squash tail's block    | 67 to 71 | 90    | any                   |
| The rail in front of a squash's corner | 52 to 58 | about 15 | 53                |
| The side of a round tail           | 64 to 71 | about 45 | 71                  |
| The wall of a fish's notch         | 68 to 75 | about 45 | 74                  |

| Side of the channel, 2.4 wide          | 5 mm deep | Half an inch deep |
| -------------------------------------- | --------- | ----------------- |
| Arc, at its lip                        | 40        | 65                |
| Wedge, the side toward the stringer    | 14        | 33                |
| Wall of 0.2 of the width               | 46        | 69                |

(All angles in degrees.) So a set 5 mm deep passes everywhere with a wall of 0.2, which is the default (O). Half an inch passes everywhere as a wedge, and as an arc or a flat floor through the tail's block but not through the rail in front of a squash's corner.

## 7. Known failure modes

- **Too thin.** The rail's widest line at the starting boards' tails lies 3.4 to 12 mm over the bottom's edge, and the deck's edge 9.6 to 34 (M). A 5 mm channel stays under the widest line in the middle of every tail and passes it at a squash's corners and a fish's tips. Half an inch passes it everywhere, and leaves about 5.6 mm under the deck's edge in the middle of the Shortboard's tail but only 1 to 2 at its corners, which is refused.
- **A slanting exit in front of the corner.** A set of six, 2 wide and 0.8 apart, is 8 out from the stringer, and the Shortboard's tail block is 5.4. If its lines run parallel, the outer channel leaves through the rail at about 15 degrees, over 8 of its length. It can be cut, and it is not what boards look like: shapers turn the lines in, or end each channel at a wing (13). So the pick list turns the set in to pass inside the tail's corners (O).
- **Thin slivers.** Lines that come together at a pin make strips of a few millimetres. A channel has a least width at both ends.
- **Knots.** Every mouth asks for its own stations. The front of a set with a short fade asks for more.
- **A fin over a lip.** The surface does not know of the fins. A fin box across a lip does not lie flat, and the app has to say so.
- **What is drawn for paper and for a cutter** (`clean/drawing.ts`) reads the board cut across and its outline. The cut now has corners at the lips, and the lips belong on the paper too.
