# The edge of a notch (formulation, 2026-12-24)

Status: a design, nothing is built. **Its first test is done, in a throwaway copy of the engine** (8): 360 boards with a fish or a swallow tail all build. Tags as in `core-design.md`: **M** measured, **S** from a source, **A** argued, **O** our own choice of number, **P** proposal. Lengths in cm unless stated.

## 1. In plain words

- **The cut-out of a swallow, a fish or a bat gets an edge of its own.** Under the board it stays a crisp corner, all the way round the cut. On the deck the foam runs down into the cut, over a width you choose.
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

It is an optional field, so `BOARD_FILE_VERSION` stays 1: an older app refuses a file that has it and says that the board was made with a newer OpenShaper. **A board without it is today's board to the last bit**, so swallows and fishes that are already saved do not change. The pick list writes it into the ones it makes from now on.

## 3. The formulation

Today the rail runs round the notch with one section all the way: rule 7's, whose five numbers are read at x, the place along the board. The cut's own edge is **the same section with other numbers, read by the place along the outline**. No face is added, and the ring and the two panels are made as they are today.

Let l run along the half outline from the nose. The corner of the tip is its arc from `l0` to `l1`. The cut runs from `l1` to its deepest place `l2`: the stringer on a swallow and a fish. With `up` rule 8's step, level at both ends and with no curvature there:

```
m = up((l - l0) / (l1 - l0))                 from 0 on the rail to 1 on the cut, round the corner of the tip
n = up((l - l1) / min(4, (l2 - l1) / 2))     the same for the width underneath, over the first 4 of the cut
q = up((l - l1) / (l2 - l1))                 0 beside the tip, 1 where the cut is deepest

                      on the rail         on the cut                      goes over with
width on the deck     band(x)             tips + (middle - tips) q (4)    m
hardness              hardness(x)         hardness                        m
width under           tuck(x)             0.05                            n
hardness under        tuckShape(x)        0.65                            m
widest line           apex(x)             upright                         m
edge at the bottom    h(x), rule 8        1                               m
edge at the deck      h(x), rule 8        line                            m
```

Then rule 6 narrows the two widths to the room there is, and rules 7 and 8 make the section, as everywhere else.

So a **rolled** edge leaves the deck along its own slope and comes down to an upright edge `upright` high. A **bevel** leaves the deck at an angle, with rule 8's hard line. The bottom's corner is rule 8 at its hardest on a tuck of half a millimetre: nearly a right angle. 0.05 and 0.65 are the least tuck and rule 8's own fullness (O).

**Why the width underneath has its own n.** In the small arc of the tip the foot of the rail almost stands still. A wide tuck that had to shrink to half a millimetre there folded the bottom of all twelve boards with a soft 50/50 rail. Over the first 2 to 4 of the straight cut it folds none (M).

**A bat tail** has a third tip in the middle. Its cut is deepest beside the stringer, and from there q goes back to 0 at the middle tip. The rest is the same.

## 4. How much room there is

**On a tip.** Rule 6 gives an edge at most 0.72 of the radius of the largest circle that fits inside the outline and touches it there. A tip 60 mm wide holds a circle of radius 30. So the slope gets at most 22 mm there, and the outer rail at most 22 on its side: the two never meet. Beside the starting boards' tips, which are rounded to 6 mm, there is room for 5 mm.

**Along the cut** the circle grows: where a straight cut meets the rail at an angle α, by `tan(α / 2)` per cm. Three things say how the slope may follow:

1. **How fast it opens.** The room may grow by 0.3 per cm beside the tip, as along a rail, and by 0.6 from 8 further on: `0.3 + 0.3 up((l - l1) / 8)` (O). With 0.6 from the start fish and swallows build, and bat tails fold beside their blunter tips (M).
2. **What share of the circle it takes.** `0.72 + 0.28 q`: as the rail at the tips, the whole radius in the middle. The rail across from it keeps its 0.72, so there is always deck left between the two. At 1.1 all boards still build, at 1.2 a third of them fold (M).
3. **What fits.** With `fit` that share of the room, read wherever q is over a half, but for the small round in the middle:

   ```
   tips'   = min(tips, least fit)
   middle' = min(middle, least of tips' + (fit - tips') / q)
   ```

   The two numbers of 3 are these. They are the widest line of its own kind that has room, so the line stays smooth and level in the middle. **If instead each place took what it can get,** the line would follow the room, which has a peak on the stringer. Beside the small round in the middle of the cut, where the edge of a wide slope suddenly runs about twenty times as far as the cut does, the ring cannot follow such a peak: two of twelve boards were refused or folded, and more stations did not help (M).

**What a shaper gets** when 100 mm is asked in the middle (M):

| mm      | Shortboard | Mid length | Mini Simmons | Longboard | Fish | Groveler |
| ------- | ---------- | ---------- | ------------ | --------- | ---- | -------- |
| Fish    | 33         | 27         | 88           | 42        | 75   | 58       |
| Swallow | 24         | 21         | 60           | 32        | 51   | 39       |

So 100 mm takes a tail wider than any of the six. A sharp tip could have more, up to 48 on the Shortboard's fish, if 1 depended on how sharp it is; that is for later.

## 5. Continuity, and the special places

| Place                   | What holds                                                                                                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Along the outline       | m, n and q are smooth with their first two derivatives everywhere. So the sections change as smoothly as the rail's own numbers do                                       |
| Tips                    | The rail becomes the notch's edge within the arc of the tip's corner, and its tuck closes over the next 4. Both widths on the deck are at the limit of the room there    |
| Widest line             | It is the outline itself, upright all along, and drops from the rail's height to `upright` round the tip. Continuous curvature across it, as rule 7 has it               |
| Deck                    | Rolled: one tangent plane, as at any rail. Bevelled: a designed crease that comes in round the tip with m                                                                |
| Bottom                  | A designed crease all along the cut. The bottom's surface does not know of it                                                                                            |
| Stringer, middle        | q is level with no curvature there, so the two halves are one smooth edge. The sections fan out round the small arc in the middle: 70 wide runs round it on an arc of 73 |
| Nose, stringer in front | Nothing changes                                                                                                                                                          |

## 6. Assumptions and known failure modes

- **Assumed:** the tail is cut inward, with one round corner at each tip and a smooth cut between (`parts` starting with `'tail'`). A tail straight across has no use for the record.
- **The slope takes deck away.** 70 mm in front of the middle of a fish is where a leash plug sits. The app should say so; the engine does not mind.
- **A thin tip gets thinner.** What is left beside it is what the shaper reads in the cross-section.
- **A blunt tip is the hard case.** The deck folds beside it if the slope opens too fast. Of 25 bat tails that build today one still folds, and a second with 100 mm asked at the tips as well (M). They are refused, as any fold is.
- **A channel that leaves through the cut** (`core-channels.md`) comes out through this edge. The upright under the slope is only 1.4 to 7 mm high (M), so most channels cut on up into the slope, and the foam over them runs out thin there. The foam limit says when it is too thin.

## 7. What is refused, and in which words

Asking for more than there is room for is **not** refused: the slope takes what there is, and both lines are drawn.

| When                                        | Words                                                                                                                |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| The record on a tail that is not cut inward | "This tail has no notch. Take the notch's edge off, or cut a swallow or a fish."                                     |
| A number out of its range                   | "The notch's edge is 3 mm wide at the tips. It can be 5 mm or more." and the like, for each of the four              |
| The deck folds                              | "The deck folds over itself 1.2 cm from the tail. Make the notch's slope narrower at the tips, or the tips rounder." |

## 8. The first test, and what it changed

**Whole boards** with 3 and 4 in a throwaway copy of `core/section.ts`, `core/room.ts` and `core/build.ts`: the six starting boards, each with a fish and a swallow tail, the six rails, and five edges (10 mm at the tips with 20, 40 and 100 in the middle, 100 as a bevel, and 100 all along).

- **All 360 build** (M): no fold, joins within 0.05 degrees, every surface within its limits. The ring needs at most 18% more stations and the three surfaces together 36% more controls. 144 of them, looked at as triangles, are each one closed skin.
- **Flatter and fuller slopes, a lower and a higher upright, and a round of 1.5 to 12 mm in the middle of the cut** build too, wherever the engine takes that round today (M; these and the shares of 4 were tried with 0.6 from the start).
- **It changed the note three times:** n in 3, and the first and the last point of 4.

**Not tried:** a drag with its knots held, and its time. Those are the first things to look at in real code, with this set of boards as the regression test.

## 9. What was weighed

|                      | The ring's section carries the slope (this note) | The slope is a face of its own between the deck and the cut | The deck runs on, and is trimmed by the slope               |
| -------------------- | ------------------------------------------------ | ----------------------------------------------------------- | ----------------------------------------------------------- |
| Faces                | None more                                        | One or two more, that come to a point at the tips           | One more, and a trimmed deck                                |
| Smooth into the deck | As at any rail                                   | A new join to keep within 0.05 degrees                      | Only as near as a trim is read                              |
| Round the tip        | The rail's numbers become the notch's            | The face has to end somewhere on the tip                    | The same                                                    |
| Room                 | Rule 6, as at the rail, with 4                   | A law of its own                                            | None: the cut goes where it is told                         |
| What a drag costs    | A drag of the rail's width (10)                  | More                                                        | A trim at each step                                         |
| Can fail             | A wide slope beside a blunt tip                  | The points at the tips                                      | "Trim the notch only" allows it, but it is no longer needed |

The first is recommended. "Trim the notch only" was said of an engine that could not end its deck on a notch; this one does.

## 10. What changes in the code

| File                                      | Change                                                                                                                                                                                                                    |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/types.ts`, `core/board-file.ts`     | The record and its line in the table                                                                                                                                                                                      |
| `core/validate.ts`                        | `checkNotch`: the four ranges, and that the tail is cut inward                                                                                                                                                            |
| `core/outline.ts`                         | Gives l0, l1 and l2: the arc before the first `wall`, and the greatest x behind it                                                                                                                                        |
| `core/section.ts`                         | `sectionsOf` reads its seven numbers through one function of the place on the outline: today's at x, mixed with the notch's by m or n. Two different sides (`core-two-sides.md`) need the same change, so it is made once |
| `core/room.ts`                            | `limitOf` takes the growth allowed at each place (4, point 1). A new function gives `tips'` and `middle'`                                                                                                                 |
| `core/edges.ts`                           | A join's hardness is a function of the place on the outline and not of x alone. `marksOf` gets l0 and l1 as posts, so that the change starts and ends on knots                                                            |
| `core/ring.ts`, `core/panel.ts`, `clean/` | Nothing. The same ring, the same two panels, the same faces                                                                                                                                                               |
| `store/curves/`                           | `notch-edits.ts`: pull the two handles, choose rolled or bevelled. `tail-edits.ts` writes the usual one with a swallow or a fish, and takes it out with any other tail                                                    |
| `apps/web/src/curves/`                    | The line on the small outline with its two handles, the thin line that was asked for, and both numbers                                                                                                                    |

**Export.** Today's faces: the deck, the bottom, the rails, and round the cut a wall on each side and the piece in the middle. All whole, all four-sided, one closed skin.

**A step of a drag.** Pulling the line changes the ring's sections and the deck, and leaves the outline, its room and the bottom: the same work as a drag of the rail's width, which takes 9 to 10 ms from the move to the screen at the median and 18 to 24 at the 99th percentile (M, `core-design.md` 3.4), and up to a third more for the controls the slope adds (A).

## 11. Questions for the owner

1. **Should a new fish or swallow start with this edge?** Yes, with the numbers below; or with the rail running round it, as now. _Recommended: yes. It is how you described a notch._
2. **What are the usual widths?** We found no published number. Ours: 10 mm at the tips; in the middle 20 on a swallow and 40 on a fish; rolled; the upright edge under it 0.15 of the thickness, 5 to 7 mm in the middle of a fish (O).
