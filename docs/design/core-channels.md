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
