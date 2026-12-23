# The workspace's panels: the steps on the left, one panel and the specs on the right

Status: **built**. Code: `apps/web/src/workspace/`. It is the layout a rails board opens in, from a tablet up. The
classic editor keeps its sidebar (`sidebar.md`), and a phone shows the board and is not for editing
(`ViewOnlyWorkspace.tsx`).

## Problem

The workspace had three places for tools: the list on the left, the step's panel, and the classic sidebar with its four
tabs beside both. The owner: "There is duplicate information. It needs to be a logical workflow that delivers the right
tools at the right time for the current design process."

What was there twice:

- Specs, Build and Compare in the list were the sidebar's tabs under another name.
- The tail in Board shape and in the Tail step; the contours in Bottom features and in the Bottom step; the fins in Build and
  in the Fins step; the thickness in Resize and on the Rocker step.
- The size of the board three times over, the overlays both in the sidebar and in the View menu, and two rows of the list lit at
  once.

## Shape

```
┌──────────────┬──────────────────────────────┬──────────────────┐
│ Outline      │                              │ Tail          »  │
│ Tail         │          the board           │ [▢][▢][▢]        │
│   Squash     │                              │ [▢][▢][▢]        │
│ Rocker …     │                              │ › Fine tune      │
│   Medium     ├──────────────────────────────┤                  │
│ Deck         │                              ├──────────────────┤
│ Bottom       │         the drawing          │ 6'2" × 18 1/2" … │
│ Rails        │                              │ 27.8L · 2.6 kg ⌄ │
│ Fins         │                              │      Nose  Tail  │
│ ───────      │                              │ Width            │
│ Build        │                              │ …                │
└──────────────┴──────────────────────────────┴──────────────────┘
     168px                                           320px
```

- **Left, the workflow.** The seven steps in the order a board is drawn, each with what the board has now ("Squash"), so the
  list is also the summary of the design. Build is under a rule: it is what the board is made of, not a step of its shape.
- **Right, one panel.** It has the tools of the step and nothing else. There are no tabs. Three things can have it, in this
  order: a point that is chosen in the drawing, Build, the step.
- **Under it, the specs, always.** The size, the volume and the weight in every step; the nose and the tail when the window
  is tall enough; the whole readout one press away, in place.
- **The board and the drawing get the rest.** The second toolbar row is gone, and the right column folds to a 40px strip that
  still says the size and the volume. The fold is remembered by itself (`use-panel-fold.ts`): the classic sidebar's fold is
  not a wish for a workspace without tools.

Below 1024px the list is a column of icons and the panel and the specs are in the bottom sheet, in the same order.

While a board is being read and converted the screen says "Opening the board…" (`boardComing` in `App.tsx`,
`OpeningBoard.tsx`). The tabbed layout is not put up for that half second; a board that is refused, or kept as it is, does get
it, and so does one whose engine would not load. A first visit also downloads the engine (400 KB), which the screen says when
the wait is long.

## Why the specs are there

Two of the four places tried, on the same board at the same window size:

![The specs under the panel on the right, and the specs in a strip across the bottom](workspace-panels/specs-place.webp)

The owner asked for a quick test of where they fit best. Four places, drawn in the running app, the area being the board and
the drawing together (px):

| Window    | Before     | A row on top | A bar along the bottom | Under the panel |
| --------- | ---------- | ------------ | ---------------------- | --------------- |
| 1280×720  | 744 × 618  | 744 × 618    | 744 × 615              | **744 × 651**   |
| 1440×900  | 904 × 798  | 904 × 798    | 904 × 795              | **904 × 831**   |
| 1920×1080 | 1384 × 978 | 1384 × 978   | 1384 × 975             | **1384 × 1011** |

Under the panel wins: a bar takes a slice off the full width of the board, and the bottom of the right column was empty in
every step but one. It gives the board 5, 4 and 3 % more area than before, and the panel is still the taller of the two.

## Where everything went

`App.workspace.test.tsx` holds this table as data. A tool added to the classic sidebar does not type-check there until it has
a home here, and no two controls of the list and the column may share a name.

| Classic sidebar    | In the workspace                                                                           |
| ------------------ | ------------------------------------------------------------------------------------------ |
| Specs              | The specs box                                                                              |
| Resize             | Outline: Length and Width, as dials. Thickness has its own, on Rocker and foil and on Deck |
| Board shape        | Outline (Symmetry) and Tail                                                                |
| Bottom features    | Bottom                                                                                     |
| Control point      | The point's panel, in place of the step's until it is let go                               |
| Fins               | Fins                                                                                       |
| Trace image        | Outline and Rocker and foil: the two views an image is traced in                           |
| Weight, Board info | Build                                                                                      |
| History            | Build, once there is something to undo                                                     |
| Analysis           | The View menu, which already had all five                                                  |
| Compare            | The specs box, while a ghost board is open                                                 |
| Reference points   | None: they are the classic document's, and a rails board holds none                        |

The Resize command (Board ▸ Resize…) opens Outline with the length selected.

## Setting the size

- Length and Width are dials with a range (4 to 14 ft, 12 to 36 in). In feet and inches they are shown and typed as boards are
  ordered (`6' 2"`, `18 1/2"`) and go in stops: half an inch, an eighth, a sixteenth for the thickness.
- Everything keeps its share of the board, contours and channels included.
- **A usual choice stays the usual one.** A feature that is exactly at a preset is put at that preset again for the new size
  (`keepingPresets`), so a Thruster is still a Thruster on a longer board. One that was changed by hand is scaled and left.

## Want to change X, edit Y

| Want to…                                                      | Edit                                                             |
| ------------------------------------------------------------- | ---------------------------------------------------------------- |
| Add, rename or reorder a step, or change its key              | `DESIGN_STEPS` in `workspace/steps.ts`                           |
| Change what the list says a step has                          | `workspace/step-choices.ts`                                      |
| Change which panel a step shows                               | `workspace/StepPanelSlot.tsx`                                    |
| Change a panel's heading, the way back, or the fold button    | `workspace/StepPanel.tsx`                                        |
| Add a shut section to a panel                                 | `PanelSection` in `workspace/PanelSection.tsx`                   |
| Change what the specs always say, or the height for the table | `workspace/SpecsBox.tsx`                                         |
| Change what is in Build                                       | `workspace/BuildPanel.tsx`                                       |
| Change a dial's stops                                         | `boardStops` in `workspace/BoardDials.tsx`                       |
| Change the range of a size                                    | `LENGTH_RANGE`, `WIDTH_RANGE` in `store/src/rails/board-size.ts` |
| Change the widths of the columns                              | `DesignList.tsx` (`w-[168px]`) and `RailsWorkspace.tsx` (`w-80`) |

## Rules to keep

- **One home for each control.** If a tool belongs to two steps (the thickness, the image to trace) it is the same component
  on both, never two that can disagree.
- **A step never opens or folds the column.** Build does: it is only there. The step's keys, 1 to 7, always bring the step's own
  panel back.
- **Choosing a step or Build lets go of the chosen point**, so the panel is never about something that is not in the drawing.
- **What the list says the panel does not repeat.** The panel's heading names the choice only in the sheet, where the list is
  icons, and for a part that is chosen (a zone of the rail, a point).
