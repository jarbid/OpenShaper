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

Today the skin is one ring (the rail) and two panels (deck, bottom), and the bottom meets the ring along one seam, the foot of the tuck. A channel has to cross that seam, the tuck, and the hard edge. The idea is to **cut both along the channel's own lines, and to give every piece four sides**:

- the bottom behind the front of the set becomes **strips**, each between two neighbouring straight lines;
- the ring over a channel becomes a **shorter rectangle**: the same rail, from the deck's edge down to where the channel's floor comes out through it. That curve is the channel's **mouth**.

```
seen from below, one half, tail at the left

  rail   ───────────────┬───────────────────────────
  outer band            │
  lip  ─────────────────┤
  channel  ▒▒▒▒▒▒▒▒▒▒▒▒▒│      the bottom as today
  lip  ─────────────────┤      (one face, both halves)
  flat                  │
  lip  ─────────────────┤
  channel  ▒▒▒▒▒▒▒▒▒▒▒▒▒│
  lip  ─────────────────┤
  centre strip          │
  ── stringer ──────────┴───────────────────────────
  mouths               cut
```

1. **The bottom without channels** is built as today, `panelOn` in `core/panel.ts`. It is cut along one of its own cross lines (a line of constant u) that lies wholly in front of where the set starts. Knot insertion splits it there exactly, `splitSurface` in `packages/geom`. The front part stays; the back part is replaced.
2. **The strips.** Between two neighbouring lines, from the cut to the end of the board, runs one strip. In plan it is ruled by straight lanes: with F(τ) its piece of the cut and E(τ) its piece of the board's edge,

   ```
   P(σ, τ) = (1 - σ) F(τ) + σ E(τ)
   ```

   F and E are cubic splines, so the plan is a spline as it stands, with nothing solved. Its height is a cubic spline in both directions through the exact heights of 3.1 at the Greville crossings, as the panels' is. A line between two strips is **one curve, worked out once** from the exact heights along it, and both strips have it as their edge, number for number.
3. **Across the front cut** the strips have the cut's own curve as their edge, each its piece of it, and their second row lies in the front part's tangent plane. The channel's depth is zero there with its slope and curvature, so the lips begin as nothing.
4. **At a flat's end** the strip ends on the ring's foot and its second row lies in the smooth ring's tangent plane, as the bottom does today. The ring there keeps its hard edge.
5. **At a channel's end** the strip ends on the mouth, and nothing is asked of its slope: that corner is meant to be sharp.
6. **The rail over a channel.** At each station s of the ring between the channel's two lines, the floor is carried straight on under the rail until it meets the rail's surface. Going up the section from its foot, that is one crossing, found as the root of "floor less rail" (6 says when there is only one). The piece of the ring from the deck's edge to the mouth is laid out again as a rectangle: its columns are the ring's own at the two lines, its top row is the ring's own, its bottom row is the mouth, and between them the rows share out the length along the section evenly. It is interpolated through the finished ring at its Greville crossings, so it is the same surface with other coordinates, and never a new one.
7. **The outer band** is the strip between the outermost line and the rail. Its fourth corner is today's corner of the panel where the line leaves behind it, and a new one on the ring's foot where the line leaves through the rail in front of it.

A wall's foot, where a wedge or a flat floor turns, is a straight line like a lip, so walls and floors are strips of their own, and their mouths too.

**Why the plan cannot fold.** Along a lane the plan's Jacobian is a straight line in σ, because P is a straight line in σ. So it has one sign everywhere if it has that sign at both ends: every lane must cross the cut and the board's edge from the same side. Both are known before anything is built.
