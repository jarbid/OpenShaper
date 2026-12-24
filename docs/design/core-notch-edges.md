# The edge of a notch (formulation, 2026-12-24)

Status: a design, nothing is built. First version: the numbers marked "to measure" are not in yet. Tags as in `core-design.md`: **M** measured, **S** from a source, **A** argued, **O** our own choice of number, **P** proposal. Lengths in cm unless stated.

## 1. In plain words

- **The cut-out of a swallow, a fish or a bat gets an edge of its own.** Under the board it stays a crisp corner, all the way round the cut. On the deck the foam runs down into the cut, over a width you choose.
- **You pull one line on the deck:** where the slope starts. It has two handles, one near the tips and one in the middle, on the stringer. In between it goes smoothly from the one to the other.
- **Rolled or bevelled.** The deck can round over into the slope, or start it with a line.
- **A tip only has so much room.** Ask for 100 mm and a tip 60 mm wide gets 22, because the outer rail needs its share of the same foam. The slope opens up along the cut as the foam gets wider, and has its full width where there is room for it. The app draws both lines: the one you asked for, thin, and the one the board has.
- **Everything else stays.** The outline, the bottom and the rail are what they were. The rail turns into the notch's edge round the corner of each tip.

## 2. What is stored

One record, for the whole cut. In `core/types.ts`:

```ts
/** The edge of a cut into the tail. The deck runs down into it, and the bottom keeps a crisp corner. */
export interface NotchEdge {
  /** How far in from the cut the slope starts, cm, square to the cut: beside the tips, and in the middle. */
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

Let the half outline run from the nose to the stringer at the tail. The corner of the tip is its arc from `l0` to `l1`, and the cut runs from `l1` to the stringer at `l2`. With `up` rule 8's step (level at both ends, with no curvature there):

```
m = up((l - l0) / (l1 - l0))      0 on the rail, 1 on the cut
q = up((l - l1) / (l2 - l1))      0 beside the tip, 1 on the stringer

                      on the rail         on the cut
width on the deck     band(x)             tips + (middle - tips) q
hardness              hardness(x)         hardness
width under           tuck(x)             0.05
hardness under        tuckShape(x)        0.65
widest line           apex(x)             upright
edge at the bottom    h(x), rule 8        1
edge at the deck      h(x), rule 8        line

every number  =  (1 - m) · on the rail  +  m · on the cut
```

Then rule 6 narrows the two widths to the room there is, and rules 7 and 8 make the section, as everywhere else.

So a **rolled** edge leaves the deck along its own slope and comes down to an upright edge `upright` high. A **bevel** leaves the deck at an angle, with rule 8's hard line. The bottom's corner is rule 8 at its hardest on a tuck of half a millimetre: nearly a right angle. 0.05 and 0.65 are the least tuck and rule 8's own fullness (O).

## 4. How much room there is

**On a tip.** Rule 6 gives an edge at most 0.72 of the radius of the largest circle that fits inside the outline and touches it there. A tip 60 mm wide holds a circle of radius 30. So the notch's slope gets at most 22 mm there, and the outer rail at most 22 on its side: together 43 of the 60, and the two never meet.

**Along the cut.** Where a straight cut meets the outer rail at the tip at an angle α, and the tip is rounded to the radius r, the largest circle that touches the cut at the distance ℓ from the arc has the radius

```
r + ℓ tan(α / 2)
```

So the room opens up evenly along the cut, and 0.72 of it is what the slope can have.

**How fast it may open.** Rule 6 also lets the room grow by at most 0.3 per cm along the outline, so that a rail does not flare out beside a tight corner. On a cut that is slower than the foam itself gets wider: it would hold the slope back. This is the number to settle (8).

## 5. Continuity, and the special places

| Place                   | What holds                                                                                                                                                                       |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Along the outline       | m and q are smooth with their first two derivatives, at l0, l1 and the stringer too. So the sections change as smoothly as the rail's own numbers do                             |
| Tips                    | The rail becomes the notch's edge within the arc of the tip's corner. Both widths are at the limit of the room there, so the slope does not jump                                 |
| Widest line             | It is the outline itself, upright all along, and drops from the rail's height to `upright` round the tip. Continuous curvature across it, as rule 7 has it                       |
| Deck                    | Rolled: one tangent plane, as at any rail. Bevelled: a designed crease that comes in round the tip with m                                                                        |
| Bottom                  | A designed crease all along the cut. The bottom's surface does not know of it                                                                                                    |
| Stringer, middle        | q is level with no curvature there, so the two halves are one smooth edge. The sections fan out round the small arc in the middle: a slope 70 wide runs round it on an arc of 73 |
| Nose, stringer in front | Nothing changes                                                                                                                                                                  |
| Bat tail                | Its middle is a third tip. `middle` is then the slope at that point, and the room there limits it as at the other two                                                            |

## 6. Assumptions and known failure modes

- **Assumed:** the tail is cut inward, with one round corner at each tip and one smooth cut from it to the stringer (`parts` starting with `'tail'`). A tail straight across has no use for the record.
- **The slope takes deck away.** 70 mm in front of the middle of a fish is where a leash plug sits. The app should say so; the engine does not mind.
- **A thin tip gets thinner.** The slope starts at most 22 mm in, on a tip that is thin already. The thickness beside the tip is what the shaper reads in the cross-section.
- **The deck may fold** where a wide slope opens fast beside the tip: its edge then turns too sharply round the panel's corner. That is what the limit of 4 is for, and the fold check refuses what is left.
- **A channel that leaves through the cut** (`core-channels.md`) comes out through this edge. Its mouth is worked out on whatever section stands there.

## 7. What is refused, and in which words

Asking for more than there is room for is **not** refused: the slope takes what there is, and both lines are drawn.

| When                                        | Words                                                                                                                |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| The record on a tail that is not cut inward | "This tail has no notch. Take the notch's edge off, or cut a swallow or a fish."                                     |
| A number out of its range                   | "The notch's edge is 3 mm wide at the tips. It can be 5 mm or more." and the like, for each of the four              |
| The deck folds                              | "The deck folds over itself 1.2 cm from the tail. Make the notch's slope narrower at the tips, or the tips rounder." |

## 8. The first test: can it be wrong?

**The widest slopes on the two starting tails that have a notch.** A throwaway copy of `core/section.ts` and `core/room.ts` with the rule of 3, on the Fish and on the Shortboard with a swallow: 10, 30, 60 and 100 mm asked in the middle, 10 at the tips.

- **Pass mark:** every board builds with no fold, every join within 0.05 degrees and the surface within its limits; the slope is as wide as asked, or as wide as 0.72 of the room; and the ring needs at most twice the knots it has today.
- **What it settles:** how fast the room may open along a cut: 0.3 per cm as on a rail, more, or as the foam does.
- **If a wide slope folds at every number tried,** the slope needs a face of its own (9), and the note comes back before any code.

## 9. What was weighed

|                      | The ring's section carries the slope (this note) | The slope is a face of its own between the deck and the cut | The deck runs on, and is trimmed by the slope               |
| -------------------- | ------------------------------------------------ | ----------------------------------------------------------- | ----------------------------------------------------------- |
| Faces                | None more                                        | One or two more, that come to a point at the tips           | One more, and a trimmed deck                                |
| Smooth into the deck | As at any rail                                   | A new join to keep within 0.05 degrees                      | Only as near as a trim is read                              |
| Round the tip        | The rail's numbers become the notch's            | The face has to end somewhere on the tip                    | The same                                                    |
| Room                 | Rule 6, as at the rail                           | A law of its own                                            | None: the cut goes where it is told                         |
| What a drag costs    | A drag of the rail's width (10)                  | More                                                        | A trim at each step                                         |
| Can fail             | A wide slope beside a tight tip                  | The points at the tips                                      | "Trim the notch only" allows it, but it is no longer needed |

The first is recommended. "Trim the notch only" was said of an engine that could not end its deck on a notch; this one does.

## 10. What changes in the code

| File                                      | Change                                                                                                                                                                 |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/types.ts`, `core/board-file.ts`     | The record and its line in the table                                                                                                                                   |
| `core/validate.ts`                        | `checkNotch`: the four ranges, and that the tail is cut inward                                                                                                         |
| `core/section.ts`                         | `sectionsOf` reads its seven numbers through one function of the place on the outline: today's at x, mixed with the notch's by m                                       |
| `core/outline.ts`                         | Gives l0, l1 and l2: the arc before the first `wall`, and the end of the half                                                                                          |
| `core/room.ts`                            | `limitOf` takes the growth allowed for each stretch, if 8 says that a cut needs its own                                                                                |
| `core/edges.ts`                           | A join's hardness is a function of the place on the outline and not of x alone. `marksOf` gets l0 and l1 as posts, so that the change starts and ends on knots         |
| `core/ring.ts`, `core/panel.ts`, `clean/` | Nothing. The same ring, the same two panels, the same faces                                                                                                            |
| `store/curves/`                           | `notch-edits.ts`: pull the two handles, choose rolled or bevelled. `tail-edits.ts` writes the usual one with a swallow or a fish, and takes it out with any other tail |
| `apps/web/src/curves/`                    | The line on the small outline with its two handles, the thin line that was asked for, and both numbers                                                                 |

**Export.** Today's faces: the deck, the bottom, the rails, and round the cut a wall on each side and the piece in the middle. All whole, all four-sided, one closed skin.

**A step of a drag.** Pulling the line changes the ring's sections and the deck, and leaves the outline, its room and the bottom: the same work as a drag of the rail's width, which takes 9 to 10 ms from the move to the screen at the median and 18 to 24 at the 99th percentile (M, `core-design.md` 3.4). The slope's own knots in the middle of the cut add a few sections to that (A).

## 11. Questions for the owner

1. **Should a new fish or swallow start with this edge?** Yes, with the numbers below; or with the rail running round it, as now. _Recommended: yes. It is how you described a notch._
2. **What are the usual widths?** We found no published number. Ours: 10 mm at the tips; in the middle 20 on a swallow and 40 on a fish; rolled (O).
3. **How high is the upright edge under it?** Ours: 0.15 of the thickness, 5 to 7 mm in the middle of a fish (O).
