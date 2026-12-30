# Channels (formulation, 2026-12-24)

Status: **built** (2026-12-30), from the record to the screen and the files; 9 says what is not. The shapes that could have proved it wrong were tried in throwaway scripts first and hold (12). Tags as in `core-design.md`: **M** measured, **S** from a source, **A** argued, **O** our own choice of number, **P** proposal. Lengths in cm unless stated.

## 1. In plain words

- **Channels are straight grooves in the back of the bottom**, two, three or four on each side of the stringer. Each has two **lips**: real edges, where the flat bottom breaks into the groove.
- **They run straight out of the board.** Where a groove reaches the tail's edge, the rail or the wall of a notch, it goes on as if the board were longer, and cuts its own outline out of the lower half of the rail. Look at the tail from behind and you see the grooves, crisp, with the rail standing untouched above them.
- **At the front they come out of nothing.** The groove gets deeper from zero, and its lips grow from no edge at all to a sharp one.
- **One tap puts in a set.** Then pull four points on the bottom: where the set's inner and outer line start, and where they go at the tail. The channels share the room between them evenly.
- **Nothing else moves.** Rocker, deck, outline and rail stay where they are. Foam is taken away, and the app says how much is left.

## 2. Which channels are only a hollow, and which need faces of their own

| What the shaper wants                                                  | How it is made                                           |
| ---------------------------------------------------------------------- | -------------------------------------------------------- |
| A soft hollow with no edge, a quarter of the line width across or more | A contour as today (rule 9): one more term of the bottom |
| Anything with a lip, however soft it looks                             | Faces of its own, this note                              |
| A soft groove narrower than that                                       | Refused as a contour today; here with a small lip angle  |

A lip is a jump in slope. A smooth surface cannot have one, and a surface that is asked for it ripples beside it by about a third of the jump (`convert-channel-patch.md`, M). A narrow smooth hollow does not work either: one a tenth of the line width across, 5 mm deep and run off the tail, asks for 16,000 to 25,000 controls, folds corners on three of the six starting boards and is refused on a fourth (M). So a channel is never built as a narrow hollow.

The **record** is still a contour's: a `kind`, a `depth` that is a curve along the board, and the four `places`. The height of a channel's floor is still "the bottom plus depth times profile". What differs is which faces carry it.

## 3. What is stored

One set of channels, on both sides of the stringer or on one (`core-two-sides.md` 2), as one more kind of `Contour` in `core/types.ts`:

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
      /** The channels of one side alone. Without it both sides have them. */
      readonly side?: Side;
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
    side: { optional: side },
  }),
```

`BOARD_FILE_VERSION` stays 1: an older app meets a `kind` it has no table for and refuses the file with "This board was made with a newer OpenShaper. Reload the page to get it." Old files read as before.

### 3.1 What the numbers mean (rule 11 of `core-design.md` 2.1)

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

The bottom without channels is built as today (`panelOn`, `core/panel.ts`). It is split along one of its own cross lines, a line of constant u that lies in front of where the set starts as far across as the set reaches (`splitSurface` in `packages/geom`, exact). The front part stays as it is and the back part is replaced. A set that ends before the tail has a second such line behind it, and past that the bottom goes on as it was.

### 4.2 The strips

Between two neighbouring straight lines, from the cut to the end of the board, runs one strip. With F(τ) its piece of the cut and E(τ) its piece of the board's edge, its plan is ruled by straight lanes:

```
P(σ, τ) = (1 - σ) F(τ) + σ E(τ),      σ 0 at the cut and 1 at the board's edge, τ across
```

F and E are cubic splines, so the plan is one as it stands and nothing is solved for it. Its height is a cubic spline in both directions through the exact heights of 3.1 where the two directions' Greville points cross, as a panel's is.

- **A line between two strips is one curve**, worked out once from the exact heights along it. Both strips have it as their edge, number for number.
- **At the cut** a strip has its piece of the cut's own curve as its edge, and its second row lies in the front part's tangent plane.
- **At the end of a flat** it ends on the ring's foot, and its second row lies in the smooth ring's tangent plane, as the bottom does today.
- **At the end of a channel** it ends on the mouth, with the floor's own slope: that corner is meant to be sharp.
- **A set that ends before the tail** has the second cut there, for every strip as at the first.
- **The foot of a wall**, where a wedge or a flat floor turns, is a straight line as a lip is. So a wall and a floor are strips of their own.
- **The centre strip** goes across the stringer, from the first lip on one side to the first on the other.

**Its plan cannot fold.** Along a lane P is a straight line in σ, so the plan's Jacobian is one too. It has one sign everywhere if it has that sign at both ends, and that says: every lane crosses the cut, and the board's edge, from the same side. Both are known before anything is built.

### 4.3 The outer band

The bottom between the outermost line and the rail is not such a strip: its outer side is the ring's foot, which is curved. It is **today's panel with the outermost line in the place of the other rail**: points spread evenly between the line and the ring's foot, and the bow of its two end edges eased out over the same `blend` and `ease` as a panel's.

Its fourth corner is today's, where the ring's foot heads at 45 degrees, or a new one on the ring's foot 1 in front of where the line leaves the board, if that is further forward (O; of 0.5, 1, 2 and 4 it leaves the most room). Taking the one that is further forward leaves no sliver where the line leaves just behind today's corner, and no jump when it is dragged past it. A line that leaves through the rail makes the band a wedge that comes to a point there. Either corner is one of 180 degrees on a smooth curve, like today's four.

**Why it does not fold.** Without the bow, P = (1 - τ) line(σ) + τ foot(σ), so across the band the Jacobian is a straight line in τ. On the line it is positive because the foot lies outside the line. On the foot it is the distance from a point of the line to the foot's tangent, positive wherever the outline is rounded outward. It comes to nothing only at the new corner. The bow does not spoil that: of 366 bands none folds (M, 12).

### 4.4 The rail over a channel

**The mouth.** At a station s of the ring between a channel's two lips, the floor is carried straight on under the rail. Going up the rail's exact section from its foot, the mouth is where "floor less rail" comes down to nothing. 6 says when that happens once and only once. At the two lips the channel has no depth, so there the mouth is the ring's own foot.

**The piece.** The same exact section, `section(s)` with its hard edge, from the deck's edge to the mouth, is laid out on the ring's own knots across (v from 1 to 3, the triple knot at 2). Its rows are the ring's, drawn together toward the deck's edge by the share of the rail that is left there. Below the widest line the ring runs `r` times as fast as above it (0.07 to 0.25 on the starting boards), so the share is taken in an even parameter that runs through both quarters at one speed:

```
μ(v) = v  above the widest line,   2 + r (v - 2)  below it
e(s) = (μ(mouth) - 1) / (1 + r)                         the share that is left: 1 at both lips
row v stands on the ring where  μ = 1 + e (μ(v) - 1)
```

So at both lips the rows are the ring's own rows, and the piece's sides are **the ring's own columns, number for number**. Between them the rows close up toward the deck's edge as the mouth rises.

**Beside a lip** the piece has to lie in the ring's tangent plane, or the rail would have a crease there. How fast the rows close up is a straight line in v, so the slope of the piece along the board is

```
S_s + e' (v - 1) S_v   above the widest line,      S_s + e' (v - 2 + 1/r) S_v   below it
```

where S is the ring and e' follows from how fast the mouth climbs, in the ring's plane and the floor's. Both are cubics in v between two of the ring's knots, and their own slope is continuous there. A cubic spline on **double** knots holds such a slope exactly. So the plane is the ring's all along the side, to rounding, and not only as near as there are rows.

**Between two faces of a channel** the mouth turns a corner, on the line where the wall meets the floor. The rows close up at one speed on the one side and at another on the other. What they have in common is one field of slopes, and what differs lies along the column itself: `S_s + e' · pull · S_v` again, with the same S_s for both. So the two pieces have one column and one plane there too.

**At the deck's edge** (v = 1) the piece goes on from the finished ring S, and takes two things from it:

```
place   P(s, 1)   = S(s, 1)            the ring's own edge, number for number
slope   P_v(s, 1) = e(s) · S_v(s, 1)   e: the share that is left, for the rows are drawn together by it
```

- **Why the ring's slope and not the exact section's.** The ring is a fit. It goes through the exact sections at its stations, and between them its plane at the deck's edge leans up to 0.16 degrees away from the section's own slope (M, 122 boards). The deck is joined to the ring's plane. A piece that starts along the exact section keeps that angle however many knots it gets, and the limit is 0.05. It was built so at first, and refused sets for no reason that a shaper could mend.
- **How smooth that seam is.** At every station, and at both ends of a piece with its change along the board too, the plane is the ring's to rounding. Between stations e · S_v is no cubic, so a spline through it leaves an angle that goes down with the fourth power of the span: 0.02 degrees at most (M). It is measured, and spans are halved, as before.
- **Not the curvature.** The deck and the rail share a plane there and not their curvature (5), so there is none to hand on. From its next row on the piece has the exact section's.
- **The two sides of a piece stay as they are.** At a lip the column was the ring's already, slope and all. Between two faces both pieces have the one column, now with the ring's slope at its top, and the one field of slopes `S_s + e' · pull · S_v`. At the deck's edge that field turns by `(e S_v)_s`, which is what the first slopes do along the board, so the corners fit.
- **What stays exact:** every row from the next one down, the tangent at the widest line, and the mouth.
- **How far off that puts the piece.** Beside the deck's edge it is off the exact section by what the ring is off there, and by its slope: over a first span h at most `4/27 · h` times the angle, 0.0006 for h = 1.5 and 0.16 degrees. Together they have to be within the ring's 0.001 at the places where that is checked, which are the knots and half way between them, and rows are added where they are not. Between those places a piece is up to 0.0015 off, as it was before, and 0.002 in one place beside a bevelled notch (M). The finished rail it starts on is up to 0.004 off there (8 says why).

Everything else is as `panelOn` does it: a square system through exact values, both sides of the row v = 2 along one tangent, and spans halved until the piece is within the ring's limit. But for that one edge it reads the exact section and not the finished ring, so the board still has one definition.

**Over a flat, and everywhere else,** the rail is the finished ring itself, split exactly at the lips' stations. Its hard edge ends at one lip and goes on at the next.

## 5. Continuity, and the special places

| Place            | What holds                                                                                                                                                                                                                                                      |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inside each face | Continuous curvature. A piece of rail over a channel has double knots across: beside its ends its tangent plane alone is continuous there, and it lies within 0.001 of a rail whose curvature is                                                                |
| The front cut    | One curve. Tangent planes within 0.05 degrees. The exact shape has continuous curvature across it, since the depth starts from zero with its slope and its curvature                                                                                            |
| Lips             | A designed crease. Its angle square to the lip is that of `depth · h · p' / width`: 40 degrees for an arc 2.4 wide and 0.5 deep. It grows from nothing at the front with h. Along itself a lip is as smooth as the bottom under it                              |
| Stringer         | The centre strip is even and level across it, as the bottom is today. No lip may lie on it                                                                                                                                                                      |
| Tuck             | Over a flat it is the ring's own. Over a channel its lower part is gone, up to the mouth                                                                                                                                                                        |
| Hard edge        | Ends where a lip leaves and starts again at the next. Between them the mouth is the edge: a true corner between the floor and the rail, as sharp as the two make it                                                                                             |
| Deck's edge      | Over a channel as beside it: the ring's place, and its plane within 0.05 degrees (4.4)                                                                                                                                                                          |
| Widest line      | Stays where it is, upright. A deep channel's mouth passes above it: then it ends at the mouth and goes on past the channel. Half an inch does that on every tail (M, 7)                                                                                         |
| Tail             | On a square or a squash the grooves leave straight back. On a round tail, a pin, a wing or the walls of a notch they leave at a slant, still straight: nothing bends toward the edge. On the stringer the centre strip ends on the foot round the tip, as today |
| A lip's end      | Four faces meet there: the flat, the channel, and the rail over each. The point lies on the ring's foot                                                                                                                                                         |
| Nose             | Nothing happens there: a set runs off the tail or ends before it                                                                                                                                                                                                |
| Set that ends    | With `start` above 0 the set closes at the back as it does in front, with a second cut. Then there is no mouth, no slant and no outer band with a new corner: the simplest case                                                                                 |

## 6. Assumptions

1. The lines are straight in plan, in order, and each leaves the board once.
2. Depths are straight up, as every height is.
3. **The rail's edge is hard where a channel leaves**, and steeper there than the channel's side. With α the angle at which the rail leaves the bottom, and θ the angle between the channel's line and the outline, the mouth is one curve where

   ```
   (depth / width) · p' · cos θ  <  tan α
   ```

   on the side of the channel that climbs toward the edge it leaves through: the inner side at the rail, the outer side at the wall of a notch. Straight out of a square tail θ is 90 degrees, and any wall does. On a soft rail α is 0, so nothing leaves at a slant: there the mouth would run out along the lip in a corner of no angle. It is checked beside every line, as the angle at which the rail goes up from the face there: at least 5 degrees. The pieces could be built down to half a degree (M), but less than 5 is no edge.

4. One set of channels to a board, the same on both sides until two sides are built (`core-two-sides.md`).
5. The bottom's formula is read out to the mouth, less than a tuck's width past the ring's foot. It is defined that far (rule 5: 1.4 of the line width).

What assumption 3 allows, from the rails measured at the six starting boards' tails (M for α, the rest by the formula):

| The channel leaves through                               | α        | θ        | Steepest side allowed |
| -------------------------------------------------------- | -------- | -------- | --------------------- |
| A square or squash tail's block                          | 67 to 71 | 90       | any                   |
| The rail in front of a squash's corner                   | 52 to 58 | 12 to 35 | 53 to 57              |
| The side of a round tail                                 | 64 to 71 | about 45 | 71                    |
| The wall of a fish's notch                               | 68 to 75 | about 45 | 74                    |
| The same with an edge of its own (`core-notch-edges.md`) | 74 to 83 | about 45 | 78                    |

| Side of the channel, 2.4 wide       | 5 mm deep | Half an inch deep |
| ----------------------------------- | --------- | ----------------- |
| Arc, at its lip                     | 40        | 65                |
| Wedge, the side toward the stringer | 15        | 33                |
| Wall of 0.2 of the width            | 46        | 69                |

(All angles in degrees.) So a set 5 mm deep passes everywhere with a wall of 0.2, which is the default (O). Half an inch passes everywhere as a wedge, and as an arc or a flat floor through the tail's block but not through the rail in front of a squash's corner.

## 7. Known failure modes

- **Too thin.** The rail's widest line at the starting boards' tails lies 3.4 to 12 mm over the bottom's edge, and the deck's edge 9.6 to 34 (M). A 5 mm channel stays under the widest line in the middle of every tail and passes it at a squash's corners and a fish's tips. Half an inch passes it everywhere, and leaves about 5.6 mm under the deck's edge in the middle of the Shortboard's tail but only 1 to 2 at its corners, which is refused.
- **A slanting exit in front of the corner.** Six channels, 2 wide and 0.8 apart, reach 8 out from the stringer, and the Shortboard's tail block 5.4. Run straight back, the outermost leaves through the rail half a centimetre in front of the corner, at 35 degrees. Of eight, which reach 10.8 out, it leaves 8 in front of the corner, at 21 (M). That can be cut, and it is not what boards look like: shapers turn the lines in, or end each channel at a wing (13). So the pick list turns the set in to pass inside the tail's corners (O).
- **Thin slivers.** Lines that come together at a pin make strips of a few millimetres. A channel has a least width at both ends.
- **Knots.** Every mouth asks for its own stations, a deep arc for the most (12). The front of a set with a short fade asks for more.
- **A fin over a lip.** A fin stands on what is under it: the floor of a channel, a flat, a wall, or the bottom in front of the set (`core/fins.ts`). Its box goes in from there, and the foam for it counts from there. A box across a lip or the foot of a wall has nothing flat to lie on, and gets a warning: "The side fins: their boxes lie across the edge of a channel." A fin whose base only crosses an edge gets none. The blade stands on the straight line between the two ends of its base, so over a deep channel the middle of its root can hang free or sink in.
- **What is drawn for paper and for a cutter** (`clean/drawing.ts`). A cut across has a corner at each lip. On the outline each lip is a line, from where the set starts to where the lip ends at the board's edge: dashed on the paper templates, and on a layer `CHANNELS` in the DXF. A board without channels has the files it had, without that layer.

## 8. What is refused, and in which words

Nothing is moved, shrunk or left out to make a set fit. As everywhere, the last good board stays on screen with one sentence.

| When                                                                                                                   | Words                                                                                                                                                                                                                      |
| ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The outer line lies outside the bottom where the set starts                                                            | "The channels are wider than the bottom where they start. Bring their outer line in, or start them nearer the middle."                                                                                                     |
| Lines out of order, or the first nearer the stringer than 3 mm                                                         | "The channels' lines are out of order at the tail. The inner one lies between the stringer and the outer one, at least 3 mm out."                                                                                          |
| A channel narrower than 8 mm anywhere                                                                                  | "The channels are only 5 mm wide at the tail. They need at least 8 mm. Take fewer of them, or spread their lines."                                                                                                         |
| A flat between two of them narrower than 2 mm, and not none                                                            | "The flats between the channels are only 1 mm wide at the tail. They need at least 2 mm, or none at all."                                                                                                                  |
| Comes in or closes over less than 5                                                                                    | "The channels come in too suddenly 40.0 cm from the tail. Give them at least 50 mm."                                                                                                                                       |
| No count from 1 to 4, a flat under 0, a wall or a floor under 0.1 of its channel, places out of order, a depth under 0 | One sentence each, as for the other contours (`checkChannels`)                                                                                                                                                             |
| Less foam over a floor than the least, on the deck or at its edge                                                      | Today's words, from the app and not from the engine: "It would leave 0.20 cm of foam 1.4 cm from the tail, and the least is 0.3 cm."                                                                                       |
| Assumption 3 broken, the edge being soft                                                                               | "The rail is soft where a channel leaves the board, 6.0 cm from the tail. Make its bottom edge hard there."                                                                                                                |
| Assumption 3 broken, the edge being hard                                                                               | "The side of a channel is as steep as the rail's edge where it leaves the board, 6.0 cm from the tail. Make the wall wider, the channels shallower, or turn them in."                                                      |
| A steep and deep wall leaves nothing of the rail over it                                                               | "A channel takes all of the rail away 3.3 cm from the tail. Make the channels shallower there, or the board thicker."                                                                                                      |
| A line leaves the board and comes back in                                                                              | "A channel leaves the board 12.0 cm from the tail and comes back in. Move its line in there."                                                                                                                              |
| `fade` and `end` at the nose                                                                                           | "Channels can run off the tail, not the nose."                                                                                                                                                                             |
| Two sets on one side                                                                                                   | "A side has one set of channels. Change the one it has."                                                                                                                                                                   |
| No room for the cut in front of the set, or behind it                                                                  | "The channels start too near the end of the board. Start them nearer the middle." "The channels end too near the tail. Let them run off it, or end them further from it."                                                  |
| A set that ends before the tail goes over the rail                                                                     | "The channels leave the board 67.9 cm from the tail, in front of where they end. Let them run off the tail, or bring their outer line in."                                                                                 |
| The knots cannot follow it                                                                                             | "The channels change too suddenly 40.0 cm from the tail. Spread the change over a longer stretch." "The rail changes too suddenly over a channel 4.0 cm from the tail. Turn the channel's lines in, or make it shallower." |

The least foam of 3 mm and the warning from 12 mm down are the owner's numbers for every contour (`core-design.md` 8), and a shaper can change both. The warning leaves out the rails and the last 3 at both ends, and over a channel the last 3 before it runs off the board (O): a tail is 14 to 18 mm thick there, so it would show on every board. The 8, 3 and 2 mm are ours (O).

**Tried by hand** (2026-12-30), with the tails, wings, notch edges and sets of the app's own lists:

- **The usual four, six and eight** on all six starting boards, each with the eleven tails, one and two wings, and a rolled, a wide and a bevelled notch edge: 331 of 342 build. Six and eight straight back build on the Shortboard and the Fish too, the outermost out through the rail in front of a squash's corner.
- **Two straight back on boards with wings**, further out from board to board: 41 of 48 build, among them some whose outer line leaves on the curve of the wing itself.
- **Refused, and a shaper would expect it to work:**

  | What                                                                                                                                         | Words                                                                         | What helps                                                                                     |
  | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
  | Beside a bevelled notch edge: six on the Shortboard's fish, all three on the Mid length's swallow and fish, six and eight on the Longboard's | "The rail changes too suddenly over a channel 0.4 cm from the tail. ..."      | Another notch edge                                                                             |
  | A channel out just behind a wing                                                                                                             | "The bottom beside the channels folds over itself 26.4 cm from the tail. ..." | The line a centimetre further out or in                                                        |
  | Half an inch deep off the tail, on some tails                                                                                                | "A channel takes all of the rail away 0.7 cm from the tail. ..."              | Less depth at the tail. It goes on a wide tail; else four go to 10 or 11 mm and six to 8 to 10 |
  | Flat floors 5 mm deep on a pin, with the usual wall                                                                                          | "The side of a channel is as steep as the rail's edge where it leaves ..."    | A wall of 0.25 of the channel in place of 0.2                                                  |

- **Why beside a bevelled notch:** the finished rail itself is up to 0.004 off its exact section there, and the rail over a channel starts on it (4.4), so it cannot be within 0.001. The smooth rail is checked square to itself, so a step sideways along its own surface counts for nothing. A bevel then turns the rail by up to 67 degrees, and that step is a real distance. The edge's own check does not see it either: it looks only at what the edge adds. In a trial that measured the step square to the rail as the edge turns it across, at the same places, every one of these sets built (M). With the turn along the board counted too, the trial refused the bevelled notch of a fish itself on all six boards; why is open. It would move boards without channels as well, so it is not done here.
- **Why behind a wing:** the band between the last line and the rail (4.3) begins in front of the wing and has to go round its corner.

## 9. What is built, and where

All of the table is built. **Not built:**

- **Channels on a board whose two sides differ**, or a set on one side alone. The record holds them, and the engine refuses: "This version cannot build channels on a board whose two sides differ yet."
- **What 8 lists as refused, and a shaper would expect:** some sets beside a bevelled notch, a channel out just behind a wing, and half an inch of depth on narrow tails.
- The small outline on the spec sheet does not draw the channels. Its words name them.

| File                                  | What it does                                                                                                                                                                                                         |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/types.ts`, `core/board-file.ts` | The record of 3 and its line in the table                                                                                                                                                                            |
| `core/validate.ts`                    | `checkContours`: the lines, the widths and the count of 8. `CURVES_LIMITS.channels` in `clean/budget.ts` holds the numbers                                                                                           |
| `core/channels.ts`                    | Rule 11, 3.1: the lines of a set as straight lines in plan, and the floor over one channel with its two slopes. A pure closed form, like `contoursOf`                                                                |
| `core/heights.ts`                     | `contoursOf` leaves the channels out, so `heights.bottom` stays the bottom the rail stands on                                                                                                                        |
| `core/strips.ts`                      | 4.2 and 4.3: the cut, the lines as shared curves, the strips, the outer band                                                                                                                                         |
| `core/mouth.ts`                       | 4.4: the root at a station, the piece of the rail over a channel, its knots                                                                                                                                          |
| `core/panel.ts`                       | `panelOn`'s two halves, "a plan between two sides" and "heights through the crossings with given edges", are functions of their own, used by the panel, the strips and the band. Its numbers did not change by a bit |
| `core/channel-parts.ts`               | Puts the strips and the rail over the channels together, on held knots or on their own                                                                                                                               |
| `core/build.ts`                       | `chosen` and `solved` make them after the ring and its hard edges. Dragging a channel leaves the ring, the deck and the bottom alone                                                                                 |
| `core/foam.ts`                        | Reads the floor, and the rail over the mouths                                                                                                                                                                        |
| `clean/finish.ts`                     | `RingAndPanels` keeps the whole bottom, and has the cut one beside it (`ChannelledBottom`); the ring has the rail over the channels (`over`). `facesOf`, `readSeams` and `checkParts` go through them                |
| `clean/faces.ts`                      | `ringFaces` cuts the ring at the lips' stations too, and leaves out what lies over a mouth                                                                                                                           |
| `clean/mesh.ts`                       | The rail over a channel takes the ring's place in its columns, and every strip is a panel. Where two parts meet, the later one has the earlier one's points, and says which (`Panel.shares`)                         |
| `clean/section.ts`                    | A cut across walks over those shared points from part to part. Its widest place, over a channel, is where the rail is furthest out                                                                                   |
| `clean/drawing.ts`                    | The edges of the channels on the outline, for the paper templates and the DXF (`export/sheets`)                                                                                                                      |
| `clean/measure.ts`, `clean/folds.ts`  | Go through the list of faces                                                                                                                                                                                         |
| `clean/solid.ts`, `clean/places.ts`   | The solid for STEP has the strips and the rail over the channels as faces of their own, and a twisting wall gets enough rows of triangles                                                                            |
| `core/fins.ts`                        | Finds the bottom under a fin through the strips, and warns of a box across an edge of a channel (7)                                                                                                                  |
| `store/curves/channel-edits.ts`       | Put in a set, take it out, move one of the four points, the count. The depth, the two ends and "runs off the tail" are there for any contour (`bottom-edits.ts`)                                                     |
| `apps/web/src/curves/`                | In the Bottom step: the pick list, the four points on the small outline beside the cut, the dots on the section                                                                                                      |

**On screen.** Three steps, over the one record. First a list: _none, four, six, eight_. Then the set on the small outline: four points to pull, one slider for the depth, and where the set starts and is fully deep. Under Fine tune: the shape across, how wide a wall is, the flat between two channels, and the depth as a curve.

## 10. Export

Every face is a whole four-sided surface, nothing is trimmed, and together they are one closed skin. A STEP file gets them as they are.

| Set              | Strips of the bottom | Pieces of rail over channels |
| ---------------- | -------------------- | ---------------------------- |
| Four, arcs       | 9                    | 4                            |
| Four, wedges     | 13                   | 8                            |
| Six, wedges      | 19                   | 12                           |
| Six, flat floors | 25                   | 18                           |

With n channels a side, each of k faces across (arc 1, wedge 2, flat floor 3), that is `1 + 2n(k + 1)` strips and `2nk` pieces over them. The rest of the rail is cut into as many pieces as there are flats and bands between.

**Corners that lie on the middle of an edge.** The strips' corners lie along the one edge of the front part, and the lips' ends along the foot of the ring. A closed skin allows that: the long edge is listed as several short ones, and each of those is used by exactly two faces, once each way. `makeBrep` in `packages/geom` takes a face with any number of edges along a side, and a shell like this one was read by OpenCascade as one valid solid (8 faces, 18 edges, 12 corners; `convert-channel-exit.md`, M).

The mesh for STL and for the screen is closed for the same reason: every shared edge is sampled once.

Every face has a name in the STEP file: "Channel 1 floor left", "Channel 1 outer wall left", "Flat 1 left", "Outer strip left", "Centre strip", "Rail over channel 1 floor left" and so on, channel 1 being the one nearest to the stringer. Where a set ends before the tail, what is behind it is "Bottom behind the channels".

The walls of a channel twist from its ends to its middle while hardly bending, so spacing by bend alone left a triangle of the STL file 0.12 mm off. Their rows go by the twist as well (`rowsForTwist` in `clean/places.ts`), and the file keeps its 0.05 mm.

**Checked** on the six starting boards, each with four wedges, eight round grooves and six flat floors that run off the tail: OpenCascade finds one valid solid each time, with as many faces, edges and corners as were written, and has no gap to close. The STL file of these, and of sets that end before the tail, that are narrow, shallow or eight wedges, 42 in all, is one closed skin.

## 11. What a step of a drag costs

Four wedges, one half worked out, the other mirrored, against the same board without channels.

**Measured** (2026-12-30, a server processor with other work beside it; ms, the solve and the triangles, without the browser). Before and after ran in turn, three times 210 steps each; of the three the lowest is given, so these are nearest to what a quiet machine does.

| Board, what is dragged              | Fastest tenth, before | Fastest tenth | Half       |
| ----------------------------------- | --------------------- | ------------- | ---------- |
| Shortboard, the rocker, no channels | 5.9 + 2.4             | 5.4 + 2.5     | 6.5 + 2.8  |
| Shortboard, the rocker              | 12.8 + 3.3            | 11.9 + 3.3    | 13.1 + 3.9 |
| Shortboard, a channel's depth       | 8.0 + 3.3             | 6.9 + 3.3     | 8.0 + 3.7  |
| Fish, the rocker, no channels       | 8.2 + 3.3             | 7.4 + 3.4     | 8.0 + 3.8  |
| Fish, the rocker                    | 16.5 + 4.2            | 14.6 + 4.2    | 15.8 + 4.8 |
| Fish, a channel's depth             | 9.3 + 4.2             | 8.4 + 4.3     | 9.2 + 4.9  |

- Before and after differ by two pieces of needless work, and by no bit in 936 digests of boards with and without channels: how a solve copies its values (`prepareInterpolation`, every board gains), and turns of a curve looked for where nobody asked (`turnsOf`).
- So channels add about 7 to 8 to a step that moves the whole board. It was estimated at 3 to 7. The strips take about 4 parts in 10 of the time the channels do, the rail over them another 3 to 4, finding where the lines leave the board 1, and the cut in front half of that (M, a profile of the Shortboard). No single piece is large.
- **The fins** follow every step. Finding the bottom under them through the strips adds 0.1 to 0.4 to the 0.6 to 0.9 they take (M, the six starting boards, half of 100 steps). A place is looked for on the bottom as before, and then on the one strip it lies on.
- **In a browser, on a quiet machine** (M, 2026-12-30, `curves-drag.mjs`: four boards, a move a frame; from the move of the pointer to the triangles on the page, ms; the same fixed work took 8.5 to 8.9 beside the channels; a few short commands ran beside the last two sets). Without channels every drag is inside the owner's mark (at most 30 at the 99th percentile). With them none is, though the hand still sees 55 boards a second: a step takes nearly a frame, so it often waits for the one before it.

| Dragged               | Half, no channels | 99 % | Half, four wedges | 99 % | Half, two sides | 99 % |
| --------------------- | ----------------- | ---- | ----------------- | ---- | --------------- | ---- |
| All drags             | 8.8               | 23.0 | 18.6              | 45.4 | 30.4            | 51.3 |
| The outline           | 12.0              | 28.2 | 26.3              | 58.6 | 38.9            | 57.3 |
| The lift of the tail  | 8.9               | 22.5 | 21.1              | 45.2 | 33.0            | 53.3 |
| The rail's width      | 9.2               | 19.9 | 20.6              | 47.8 | 31.5            | 58.5 |
| A channel's depth     |                   |      | 11.8              | 35.9 |                 |      |
| Boards shown a second | 61                |      | 55                |      | 43              |      |

The way to win it back is the waiting described in `core-design.md` 3.4, not a coarser channel.

## 12. The first test: can it be wrong?

Three things in this note were not safe by an argument. All were tried first, in throwaway scripts on the exact outlines and rails of the starting boards.

- **The outer band's plan.** The six boards with the eight tails, four, six and eight channels, lines straight back, turned in, and along the rail: 366 bands, on a grid of 60 by 60. **None folds** (M). 197 leave behind today's corner; at their tightest place the Jacobian keeps 0.04 of its usual size. 169 leave through the rail in front of it, at 12 to 44 degrees, and keep 0.03.
- **The rail over one channel**, on the Shortboard's tail, straight out and at 21 degrees. How many stations a face needs to be within 0.001 of the exact rail and of the mouth (M):

  |       | 5 mm deep | Half an inch deep |
  | ----- | --------- | ----------------- |
  | Wedge | 4 to 10   | 9 to 13           |
  | Arc   | 14 to 16  | 24 to 27          |

  The hoped-for mark was 16. Only an arc half an inch deep misses it: it can be built and costs more.

**The third test was the closed skin of one whole tail**, still as throwaway code: the Shortboard's squash with four wedges, 5 mm deep. The pass mark: every shared edge the same numbers in both faces, the joins that should be smooth within 0.05 degrees, and on a plank with a groove cut off its end the volume of the closed form.

- **It failed at first, beside the lips' ends.** An earlier 4.4 spread the rows by shares of the section's length. Beside a lip the slope of such a piece is a ratio of lengths times S_v, and that is no cubic in v. So no rows are enough: more of them only make the crease smaller.
- **With the rows of 4.4 it holds** (M): 29 faces, the worst of 25 smooth joins at 0.04 degrees, the pieces beside a lip in the ring's plane to 1e-11 degrees, the skin closed to 3e-11, and the plank's volume as the closed form has it, nearer with every halving of the spans.
- **The same on all six starting boards** with wedges, arcs and flat floors: 0.05 degrees at worst. A set half an inch deep is refused where a steep wall takes all of the rail away (8).

## 13. What real boards have

- "Wedge shaped grooves sanded into the last 24 inches of the tail, usually 5-10 millimetres deep", two to ten of them ([Swellnet](https://swellnet.com/news/design-outline/2015/04/23/channel-revival-modern-takes-classic-design), excerpt). `feature-presets.md` 6 has four to eight, up to half an inch deep, over the last two feet.
- They end at the tail's edge, or each at a wing: "exiting the rail at a flyer" ([Swellnet](https://www.swellnet.com/news/design-outline/2016/08/22/tricky-history-channel-bottom), excerpt). A museum board of 1979 has three, straight, parallel to the stringer, from behind the wide point to the wings; the maker's earlier ones had six or eight, parallel to the rails ([surfresearch.com.au](https://surfresearch.com.au/00000064.html)).
- Some shapers turn them in to run with the fins ([Swaylocks](https://forum.swaylocks.com/t/shaping-a-six-channel/21852), excerpt). The same thread guides the block along tape on the channel's **outer** edge.
- "Clinker" channels step like the planks of a boat ([surfresearch.com.au](https://surfresearch.com.au/agc.html), excerpt): wedges with no flat between, `land` 0.
- Edges run from "very soft" to "very sharp and steep" ([a reader](https://www.swellnet.com/comment/899748), excerpt).
- Nobody gives a width or a spacing. Ours: 2.4 wide and 0.8 apart for four, 2 and 0.8 for six (O, from `feature-presets.md` 6).

**The pick list (P).** Wedge, the steep wall on the rail's side (O: the sources say wedge, and only the tape points to a side), wall 0.2, 5 mm deep, starting at 0.35 of the length and fully deep from 0.2 back, off the tail at full depth; lines turned in so that the outermost leaves inside the tail's corners; on a tail that has none (round, rounded pin, pin) they run straight back, as on the one real board in 13, and out through its curve. Where the centre fin has a box, the first line stays half its width and 3 mm out, so the box is never cut across; a usual set is laid anew when the tail, the fins or the size change.

## 14. What was weighed

**What a channel does to the rail.**

|                      | The floor cuts the rail (this note)                             | The rail is carried up by the floor                                                              |
| -------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| From behind          | Crisp grooves in the lower rail, the rail above them as without | The whole edge of the tail steps up over each channel, the widest line by about 65% of the depth |
| Lips                 | End at the board's edge                                         | Run on up the rail as creases, over the widest line to the deck                                  |
| How it is worked out | One root at each station, and the piece laid out again          | Nothing new: the section stands on a higher bottom, as with a concave                            |
| Deck and outline     | Untouched                                                       | The widest line and the deck's edge ride up and down                                             |
| Can fail             | A soft edge, or a wall steeper than the rail's                  | Creases across the rail, so it is cut at every lip up to the deck                                |

The first is what the owner asked for ("deep, sharp cuts out of the tail").

**Where the grooves leave at a slant.**

|                  | One section at each station of the ring (this note)     | The channel's own upright planes carried up the rail                                                     |
| ---------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Sides of a piece | The ring's own columns, so flats are exact pieces of it | New curves across the ring: the flats, and a piece at each end of the set, have to be laid out again too |
| Walls            | No steeper than the rail's edge (6)                     | Any, upright ones too                                                                                    |
| Work             | One section for a station: 4 to 16 a piece              | One for every crossing: ten times as many and more                                                       |
| Soft edges       | No                                                      | No: the mouth leaves the foot along the lip                                                              |

The first is recommended. What it refuses is half an inch deep, with steep inner walls, through the rail in front of a squash's corner. If shapers ask for that, the second can be added for those pieces alone.

### 14.1 The older notes

They worked on an engine whose bottom was solved together with its rail.

| Finding                                                                                                               | Now                                                                                         |
| --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| A lip inside a smooth face ripples (`convert-channel-patch.md`)                                                       | Holds. It is why every lip is an edge                                                       |
| A slanting lip folds the bottom's one plan at 15 degrees, 1.45 before it reaches the foot (`convert-channel-exit.md`) | Holds for a lip that is a line of the one panel. A strip of its own does not have that plan |
| Straight on, and a crisp cut (its decisions 1, 3 and 9)                                                               | Hold: they are the owner's                                                                  |
| Corners in the middle of an edge are allowed, and OpenCascade reads the solid                                         | Holds (10)                                                                                  |
| OpenCascade's own volume of such a solid is not exact enough to compare with                                          | Holds: compare volumes by the mesh or by our own quadrature                                 |
| A lip was off by twice the limit, because the line had been fitted                                                    | Gone. Lines and floors go through exact values                                              |
| The ring needs windows that carry the groove, and skewed columns                                                      | Gone: the piece over a channel is the exact rail, shorter                                   |
| The bottom's corner has to move in front of a rail exit                                                               | Only the outer band has a corner there (4.3)                                                |
| Creases on the seam are not built                                                                                     | Built, as the hard edge                                                                     |
| Its test boards' tucks of 0.05 and less                                                                               | Gone. A hard tail now has a tuck of about 0.2 and leaves the bottom at 49 to 75 degrees (M) |

## 15. Settled

**The steep side of a wedge is toward the rail** (owner). From behind, each groove drops gently from the stringer's side and stops against a small wall. The one description of the work that we found guides the block along that edge (13).

**The open points 2 and 4 to 8 of `convert-channel-exit.md` 9 need no answer any more.** They were questions of an engine that had to move other things to make a channel fit.

| Point | The question                                                                                            | What the board gets, and why                                                                                                                                                                                                                                                                  | What else was possible                                                                   |
| ----- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| 2     | When the outermost channel does not fit through the tail, may it run out through the side of the board? | Yes. It runs straight on and cuts a long slanting notch into the lower rail. You asked for it ("all the way to the outline"), and nothing has to move for it now. The usual sets leave through the tail: turned in where it has corners, straight and out through its curve where it has none | The app turns the lines in until all fit; or the channel fades out before the rail       |
| 4     | How sharp is the corner where a channel leaves the board?                                               | As cut: a crisp corner all round the groove's end. The cut makes its own corner, whatever the rail's edge does beside it                                                                                                                                                                      | As hard as the rail's edge there; or a small radius you set                              |
| 5     | May a channel still be getting deeper where it leaves the tail?                                         | Yes. The groove is as deep there as its curve says                                                                                                                                                                                                                                            | It runs level over the last centimetres                                                  |
| 6     | How much foam must be left over a channel where it cuts through the tail's edge?                        | Your 3 mm, as everywhere, and the 12 mm warning only away from the edges (8)                                                                                                                                                                                                                  | The warning at the edge too; or more than 3 mm, which refuses half an inch on most tails |
| 7     | When a set cannot be cut, what should the app do?                                                       | Keep the last good board and say in one sentence what to change, as everywhere. A set that changes by itself is not the one you drew                                                                                                                                                          | Change it to the nearest set that fits, and say so                                       |
| 8     | Which board comes first?                                                                                | A squash with four channels out of the tail, the usual board. It was the order of our proofs, and 12 says what comes first now                                                                                                                                                                | A round tail or a pin, out through the side; a fish, out through the notch               |
