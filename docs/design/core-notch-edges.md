# The edge of a notch (2026-12-24)

Status: **the engine part is built** (`packages/board2/src/core/notch.ts`; 10 says where the rest is). Tags as in `core-design.md`: **M** measured, **S** from a source, **A** argued, **O** our own choice of number, **P** proposal. Lengths in cm unless stated.

## 1. In plain words

- **The cut-out of a swallow, a fish or a bat gets an edge of its own.** Under the board it is a crisp corner all the way round the cut; beside the tip of a soft rail it takes the first few cm to get there. On the deck the foam runs down into the cut, over a width you choose.
- **You pull one line on the deck:** where the slope starts. It has two handles, one near the tips and one where the cut is deepest. In between it goes smoothly from the one to the other.
- **Rolled or bevelled.** The deck can round over into the slope, or start it with a line.
- **A tip only has so much room.** Ask for 100 mm on a tip 60 mm wide and it gets 22, because the outer rail needs its share of the same foam. Toward the middle there is more foam, and the slope opens up.
- **What does not fit is made narrower as a whole,** so the line stays one smooth line. The app draws the one you asked for, thin, and the one the board has, with its width.
- **Everything else stays.** The outline, the bottom and the rail are what they were. The rail turns into the notch's edge at the tips.

## 2. What is stored

One record, for the whole cut. In `core/types.ts`:

```ts
/** The edge of a cut into the tail. The deck runs down into it, and the bottom keeps a crisp corner. */
export interface NotchEdge {
  /** How far in from the cut the slope starts, cm, square to the cut: beside the tips, and where the cut is deepest. */
  readonly reach: readonly [tips: number, middle: number];
  /** How full the slope is, as the rail's hardness: 0.41 is a quarter round, less is nearer to straight. */
  readonly hardness: number;
  /** How hard the line is that it starts with: 0 the deck rolls over, 1 a bevel. */
  readonly line: number;
  /** The upright edge left under it, as a share of the way from the bottom up to the deck. */
  readonly upright: number;
}

export interface CurvesBoard {
  // ...
  /** Without it the rail runs on round the cut. */
  readonly notch?: NotchEdge;
}
```

It takes the place of the hard edges on a notch's two sides that `core-design.md` 2 expects ("later the two sides of a notch"): a deck line is `line`, and the bottom's corner needs no record.

**In a file.** One more line in the table `board` of `core/board-file.ts`:

```ts
  notch: {
    optional: object<NotchEdge>({
      reach: numbers<NotchEdge['reach']>(2),
      hardness: number,
      line: number,
      upright: number,
    }),
  },
```

It is an optional field, so `BOARD_FILE_VERSION` stays 1: an older app refuses a file that has it and says that the board was made with a newer OpenShaper. **A board without it is the board it was, to the last bit** (M, 394 boards), so swallows and fishes that are already saved do not change. A new swallow or fish starts with it (owner).

## 3. The formulation

Without the record the rail runs round the notch with one section all the way: rule 7's, whose five numbers are read at x, the place along the board. The cut's own edge is **the same section with other numbers, read by the place along the outline**. No face is added.

Let l run along the half outline from the nose. The corner of the tip is its arc from `l0` to `l1`. The cut runs from `l1` to its deepest place `l2`: the stringer on a swallow and a fish. With `up` rule 8's step, level at both ends and with no curvature there:

```
m = up((l - l0) / (l1 - l0))              from 0 on the rail to 1 on the cut, round the corner of the tip
n = up((l - l1) / min(4, l2 - l1))        the same over the first 4 of the cut
q = up((l - l1) / (l2 - l1))              0 beside the tip, 1 where the cut is deepest

                      on the rail         on the cut                      goes over with
edge at the bottom    h(x), rule 8        1                               m
edge at the deck      h(x), rule 8        line                            m
width on the deck     band(x)             tips + (middle - tips) q (4)    n
hardness              hardness(x)         hardness                        n
width under           tuck(x)             0.05                            n
hardness under        tuckShape(x)        0.65                            n
widest line           apex(x)             upright                         n
```

Then rule 6 narrows the two widths to the room there is, and rules 7 and 8 make the section, as everywhere else.

So a **rolled** edge leaves the deck along its own slope and comes down to an upright edge `upright` high. A **bevel** leaves the deck at an angle, with rule 8's hard line. The bottom's corner is rule 8 at its hardest on a tuck of half a millimetre: 66 to 81 degrees from the bottom's own slope on the starting boards, and 46 to 75 over the first 4 behind the tip, where it is still the rail's (M). 0.05 and 0.65 are the least tuck and rule 8's own fullness (O).

**Why only the two hard lines go over round the tip.** On its small arc the edges of the deck and of the bottom almost stand still: they lie inside the arc, about as far in as it is round. A width that shrinks there folds them. A wide tuck that closed there folded the bottom of all twelve boards with a soft 50/50 rail; over the first 4 of the cut it folds none (M). A hard line moves no edge. It only turns the rail beside it.

**A bat tail** has a third tip in the middle. Its cut is deepest beside the stringer, and from there q goes back to 0 at the middle tip. The rest is the same.

## 4. How much room there is

**On a tip.** Rule 6 gives an edge at most 0.72 of the radius of the largest circle that fits inside the outline and touches it there. A tip 60 mm wide holds a circle of radius 30. So the slope gets at most 22 mm there, and the outer rail at most 22 on its side: the two never meet. Beside the starting boards' tips, which are rounded to 6 mm, there is room for 5 mm.

**Along the cut** the circle grows: where a straight cut meets the rail at an angle α, by `tan(α / 2)` per cm. Three things say how the slope may follow:

1. **How fast it opens.** The room may grow by 0.3 per cm beside the tip, as along a rail, and by 0.6 from 8 further on: `0.3 + 0.3 up((l - l1) / 8)` (O). With 0.6 from the start fish and swallows build, and bat tails fold beside their blunter tips (M).
2. **What share of the circle it takes.** `0.72 + 0.28 q`: as the rail at the tips, the whole radius in the middle. The rail across from it keeps its 0.72, so there is always deck left between the two. At 1.1 all boards still build, at 1.2 a third of them fold (M).
3. **What fits.** With `fit` that share of the room, read wherever q is a half or more:

   ```
   tips'   = min(tips, least fit)
   middle' = min(middle, least of tips' + (fit - tips') / q)
   ```

   The two numbers of 3 are these. They are the widest line of its own kind that has room, so the line stays smooth and level in the middle. Nearer the tips it is narrowed place by place, as a rail is. **If instead each place took what it can get,** the line would follow the room, which has a peak on the stringer. Beside the small round in the middle of the cut, where the edge of a wide slope suddenly runs about twenty times as far as the cut does, the ring cannot follow such a peak: two of twelve boards were refused or folded, and more stations did not help (M).

**What a shaper gets** when 100 mm is asked in the middle (M):

| mm      | Shortboard | Mid length | Mini Simmons | Longboard | Fish | Groveler |
| ------- | ---------- | ---------- | ------------ | --------- | ---- | -------- |
| Fish    | 32         | 26         | 88           | 42        | 75   | 57       |
| Swallow | 23         | 21         | 59           | 32        | 50   | 38       |

So 100 mm takes a tail wider than any of the six, and the usual 40 mm of a fish is more than the Shortboard and the Mid length have.

## 5. Continuity, and the special places

| Place                   | What holds                                                                                                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Along the outline       | m, n and q are smooth with their first two derivatives everywhere. So the sections change as smoothly as the rail's own numbers do                                       |
| Tips                    | The two hard lines come in within the arc of the tip's corner, and the rail becomes the notch's edge over the next 4. Its width is at the limit of the room there        |
| Widest line             | It is the outline itself, upright all along, and goes from the rail's height to `upright` over the same 4. Continuous curvature across it, as rule 7 has it              |
| Deck                    | Rolled: one tangent plane, as at any rail. Bevelled: a designed crease that comes in round the tip with m                                                                |
| Bottom                  | A designed crease all along the cut. The bottom's surface does not know of it                                                                                            |
| Stringer, middle        | q is level with no curvature there, so the two halves are one smooth edge. The sections fan out round the small arc in the middle: 70 wide runs round it on an arc of 73 |
| Nose, stringer in front | Nothing changes                                                                                                                                                          |

## 6. Assumptions and known failure modes

- **Assumed:** the tail is cut inward, with one round corner at each tip and a smooth cut between (`parts` starting with `'tail'`). A tail straight across has no use for the record.
- **The slope takes deck away.** 70 mm in front of the middle of a fish is where a leash plug sits. The app should say so; the engine does not mind.
- **A thin tip gets thinner.** What is left beside it is what the shaper reads in the cross-section.
- **A bat tail is the hard case.** Its deck can fold beside a blunt tip, or beside the tip in the middle, however narrow the slope is; rounder corners or a shallower cut help. Of 25 bats that build without the edge 24 build with it. Of a wider set of 144, many with small corners, 67 build without it and 58 with it (M). The app offers no bat tail yet.
- **A channel that leaves through the cut** (`core-channels.md`) comes out through this edge. The upright under the usual slope is only 3 to 6 mm high (M), so most channels cut on up into the slope, and the foam over them runs out thin there. The foam limit says when it is too thin.

## 7. What is refused, and in which words

Asking for more than there is room for is **not** refused: the slope takes what there is, and both lines are drawn.

| When                                        | Words                                                                            |
| ------------------------------------------- | -------------------------------------------------------------------------------- |
| The record on a tail that is not cut inward | "This tail has no notch. Take the notch's edge off, or cut a swallow or a fish." |
| A number out of its range                   | "The notch's width at the tips must be between 0.05 and 54." and the like        |

The ranges are the rail's own. A cut of less than 5 mm is none (O). A deck that folds is refused as any fold is: "A corner radius or a rail width there is too small for the outline" holds here too.

## 8. What was measured

All on the engine as it is (M):

- **360 boards:** the six starting boards, each with a fish and a swallow tail and each of the six rails, with five slopes (10 mm at the tips with 20, 40 and 100 in the middle, 100 as a bevel, 100 all along). All build: joins within 0.05 degrees, every surface within its limits, one closed skin.
- **Every fullness from 0.05 to 0.95** at four widths on a fish and a swallow of each starting board, 576 boards; slopes from 0.5 mm to a metre; an upright of 0.02 to 0.98; tips rounded to 2 to 20 mm; a round of 0.5 to 12 mm in the middle; cuts 2 cm deep, and crescents of 1 and 3 cm. All build that build without the edge.
- **What it costs:** at most 28% more stations round the ring, and 48% more controls in all three surfaces.
- **A drag:** 20 drags of 30 steps each, on held knots. The ring is at most 0.04 mm off the exact shape. A step that pulls the slope takes 3 to 11 ms to solve, one that moves the cut itself 17 to 26, and drawing it 4 to 8 more.

`core/notch.test.ts` keeps five tails and five slopes of this, each with its limits, its joins, its closed skin and the angle of both its lines all round.

## 9. What was weighed

|                      | The ring's section carries the slope (this note) | The slope is a face of its own between the deck and the cut | The deck runs on, and is trimmed by the slope               |
| -------------------- | ------------------------------------------------ | ----------------------------------------------------------- | ----------------------------------------------------------- |
| Faces                | None more                                        | One or two more, that come to a point at the tips           | One more, and a trimmed deck                                |
| Smooth into the deck | As at any rail                                   | A new join to keep within 0.05 degrees                      | Only as near as a trim is read                              |
| Round the tip        | The rail's numbers become the notch's            | The face has to end somewhere on the tip                    | The same                                                    |
| Room                 | Rule 6, as at the rail, with 4                   | A law of its own                                            | None: the cut goes where it is told                         |
| What a drag costs    | A drag of the rail's width (8)                   | More                                                        | A trim at each step                                         |
| Can fail             | A wide slope beside a blunt tip                  | The points at the tips                                      | "Trim the notch only" allows it, but it is no longer needed |

The first is recommended. "Trim the notch only" was said of an engine that could not end its deck on a notch; this one does.

## 10. Where it is in the code

| File                                  | What it does                                                                                                                                                                                                          |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/notch.ts`                       | The whole rule: the checks, the cut's places l0, l1 and l2, what has room on it, and the numbers of 3                                                                                                                 |
| `core/types.ts`, `core/board-file.ts` | The record and its line in the table                                                                                                                                                                                  |
| `core/section.ts`                     | Reads the rail's numbers through one function of the place on the outline. Two different sides (`core-two-sides.md`) need the same                                                                                    |
| `core/room.ts`                        | The growth allowed at each place, and the share taken (4)                                                                                                                                                             |
| `core/edges.ts`                       | A hard line that starts at the tip, with knots at both ends of its arc                                                                                                                                                |
| `core/ring.ts`                        | One more reason for a station: the edge of a wide slope runs about twenty times as far round the small arc in the middle as the cut does. Where the ring is off beside that arc, the arc's own span is halved with it |
| `core/panel.ts`, `clean/`             | Nothing. The same two panels, the same faces                                                                                                                                                                          |
| `store/curves/`                       | `notch-edits.ts` and `notch-numbers.ts`: the usual edges, and the two widths. `tail-edits.ts` writes the usual one with a swallow or a fish, and takes it out with any other tail                                     |
| `apps/web/src/curves/`                | The line on the outline with its two handles, the thin line that was asked for, and the numbers                                                                                                                       |

**Export.** Today's faces: the deck, the bottom, the rails, and round the cut a wall on each side and the piece in the middle. All whole, all four-sided, one closed skin.

## 11. Settled

1. **A new fish or swallow starts with this edge** (owner). A board stored before does not get it.
2. **The usual widths.** We found no published number. Ours: 10 mm at the tips; in the middle 20 on a swallow and 40 on a fish; rolled; the upright edge under it 0.15 of the thickness, 4 to 6 mm in the middle of a fish (O).
