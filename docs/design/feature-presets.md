# Presets for every feature, from real boards (design note, 2026-12-23)

Status: researched, and built on the boards the app has now. What waits for the new engine is listed under each feature as "not built yet". The rule it follows is the owner's, in `.claude/CLAUDE.md`, "Surfboard features: researched, simple first". Tags on numbers: **S** a source gives it, **M** measured for this note, **O** our own choice, because no source gives it or because it is the middle of several. Inches in the research, because shapers write them; the app stores centimetres.

## 1. How a preset works

- **Every step opens on a list of named choices, one of them marked.** Picking one sets every number of that feature on the whole board, in one undo step.
- **A preset is not stored.** The app reads its name off the board. So a board from a file, or one you changed by hand, still says what it is: "60/40, hard tail", or "Your own".
- **The name says what kind it is, not that every number is untouched.** Make a single concave deeper and it is still a single concave. That is how a shaper would say it. The list then says "Not at the usual numbers for this board", and choosing the same name again puts them back. It says so too when something else has moved what they go by: a new length moves the fins, and other fins move the end of the hard edge.
- **The numbers are one step further in**, in the same dials as before, and they edit the same data.
- Lengths that depend on the board (fins, contours, rockers) are worked out from its length, so a preset fits a 5'6 and a 9'6.

Looking for one kind of board? Section 12 has the same findings by style: shortboard, fish, mid-length, longboard, gun. Section 13 has the measurements in detail, and section 14 the new engine's own starting boards.

The drawings in this note are ours (`feature-presets/`). The app's own engine drew them on 2026-12-23 from the numbers of the pick lists as they were then.

What we copied is what is usual, not a board. The drawings and tables we read belong to their makers, so no outline, drawing or table of theirs is in the app or in this note: only ranges over several boards, single numbers with a link, and the names all shapers share.

## 2. Where the numbers come from

| Source                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | What it gave                                                                                                                                        | Care needed                                                                                                            |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Greenlight design guide: [rocker](https://greenlightsurfsupply.com/pages/surfboard-rocker-and-foil-design-greenlight-surfboard-design-guide), [tail](https://greenlightsurfsupply.com/pages/surfboard-tail-design-greenlight-surfboard-design-guide), [rails](https://greenlightsurfsupply.com/pages/surfboard-rail-design-greenlight-surfboard-design-guide), [bottom](https://greenlightsurfsupply.com/pages/surfboard-bottom-contour-design-greenlight-surfboard-design-guide), [fins](https://greenlightsurfsupply.com/pages/how-do-i-figure-out-where-to-put-the-fins-on-my-board) | Rocker by board type, tail thickness, rail bands, names, fin places                                                                                 | Rail chart is for flat cuts before blending, on a 2½ in board                                                          |
| One shaper's 27 [model drawings](https://lundquistsurfboards.com/contour-diagrams) with cross-sections                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Deck, rail and bottom shapes measured off the sections; sizes, tails and fins by board style; low, medium and high rocker in the shaper's own words | One source, not 27. Read as shares, never as sizes. One drawing left out (its section does not match its printed size) |
| The same shaper's [fin placement guide](https://lundquistsurfboards.com/build-guide/fin-placement-guide)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Fin places by board length                                                                                                                          | It says it sits at the forward end of normal, and marks a centre box by the back of the box, not the fin               |
| US Blanks [catalogue](https://usblanks.com/wp-content/uploads/2026/09/US-Blanks-Catalog-Letter-Size-September-2026.pdf) and [rockers](https://usblanks.com/wp-content/uploads/2026/07/Full-Public-Rocker-Catalog-2026-v2.pdf)                                                                                                                                                                                                                                                                                                                                                           | Rocker of blanks by type                                                                                                                            | A blank is shaped down, so its nose is a little higher than the board's                                                |
| [Outline templates](https://www.thesurfboardstudio.com.au/collections/surfboard-templates) with printed widths                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Widths 12 in from each end, 37 boards                                                                                                               | One shop                                                                                                               |
| Swaylocks shapers' forum, linked where used                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | What shapers do, and where they disagree                                                                                                            | Opinions; we read the posts, not search summaries                                                                      |
| [surfresearch.com.au](https://surfresearch.com.au/00000000s.html), boards measured by a museum                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Tails, wings, fins and channels of real boards, 1968 to 1984                                                                                        | Old boards                                                                                                             |
| [Surfblanks Australia blank diagrams](https://cdn.shopify.com/s/files/1/2994/9530/files/02-Surfblanks_Blank_Diagram_Book.pdf), 17 used                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Thickness and rocker 12 and 24 in from each end (section 13)                                                                                        | Blanks, before shaping                                                                                                 |
| [True Ames](https://www.trueames.com/pages/2-1-setup-fins)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Fin sizes for 2+1 setups                                                                                                                            | A fin maker                                                                                                            |

Where we could only read a search result and not the page, the text says "excerpt".

## 3. What was wrong before

The app's defaults, checked against the sources. Each is corrected for the pick lists and for new boards (section 11); boards already made are not touched.

| Default             | Was                                    | Real boards                                                                              | Now                             |
| ------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------- |
| Swallow tail        | 7.8 in wide, 4.4 in deep (Shortboard)  | 0.22 to 0.30 of the board's width, 1 to 2 in deep. It was deeper than the app's own fish | 5.2 in wide, 1.5 in deep        |
| Fish tail           | 2.6 in deep                            | 3½ to 4¾ in, up to 6½ on old ones                                                        | 5.5 % of the length: 4.1 in     |
| Diamond tail        | Point 2.4 in past the corners          | 1 to 1½ in                                                                               | 1.7 % of the length: 1¼ in      |
| "Squash"            | Corners rounded by ¼ in: a square tail | Squash corners are rounded by an inch or more                                            | Two choices, Squash and Square  |
| Twin fins           | A keel fin at a thruster's place       | Keels sit at 5½ to 6½ in, upright twins at 9½ to 10½                                     | Two choices, Twin and Keel twin |
| Fins on long boards | The same place on every length         | Front fins at 11 in on a 6'0, about 15 in on a 9'0                                       | Follow the length               |
| Single concave      | The middle third of the board          | From 12 to 18 in off the nose, back to the fins                                          | 80 % of the length              |
| Vee                 | 2 mm                                   | 5 to 9 mm at the rail                                                                    | 5 mm                            |
| New dome            | Falls half the thickness by the rail   | 38 % on shortboards, 22 % on longer boards                                               | Three choices                   |

## 4. Tails

![The eight tails from above, each with its size](feature-presets/tails.svg)

**Pick list:** Squash, Square, Round, Rounded pin, Pin, Diamond, Swallow, Fish.

| Preset      | Width                                                 | Depth                          | Corners       | From                                                                                                                                                                                                                                                                                                                                |
| ----------- | ----------------------------------------------------- | ------------------------------ | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Squash      | 0.32 W, corner to corner                              |                                | 3 cm (1¼ in)  | M: 0.29 to 0.35 W, corners 1 to 1½ in                                                                                                                                                                                                                                                                                               |
| Square      | 0.32 W                                                |                                | 6 mm          | M: 0.33 to 0.40 W, narrow ones 0.24                                                                                                                                                                                                                                                                                                 |
| Round       | 0.56 W at 8 % of the length, or wider if the board is |                                |               | M: seven round tails 0.53, 0.55, 0.61 W there                                                                                                                                                                                                                                                                                       |
| Rounded pin | 0.50 W there                                          |                                |               | M: a gun 0.51, a mini gun 0.54, a pin-tailed twin 0.49                                                                                                                                                                                                                                                                              |
| Pin         | 0.50 W there, ending in a point                       |                                |               | M: the same boards; how the sides run in is fitted to one real longboard pin, whose tip is a little over a right angle                                                                                                                                                                                                              |
| Diamond     | 0.32 W                                                | Point 1.7 % L past the corners | 6 mm          | S: point 1½ in on two 1971 boards, corners 6¼ and 6½ in apart ([209](https://surfresearch.com.au/00000209.html), [211](https://surfresearch.com.au/00000211.html), [44](https://surfresearch.com.au/00000044.html)); ½ to 1 in cut off each corner ([forum](https://swaylocks.com/t/fins-position-mini-simmons-diamond-tail/33943)) |
| Swallow     | 0.28 W, tip to tip                                    | 2 % L                          | 6 mm at a tip | M: 0.22 to 0.25 W and 0.9 to 1½ in on performance boards; S: 5½ to 6 in and 1½ to 2 in on museum twins                                                                                                                                                                                                                              |
| Fish        | 0.50 W                                                | 5.5 % L                        | 6 mm at a tip | S: tips half the wide point apart, crack about half that ([33282](https://swaylocks.com/t/depth-of-crack-swallow-tail-formula/33282)); M: 0.51 to 0.53 W, 3.4 to 4.7 in deep                                                                                                                                                        |

W is the board's width and L its length. A round tail narrower than 0.53 W reads as a rounded pin, and a squash whose corners are rounded by less than 1.5 cm as a square (O: halfway between the two). The swallow's narrowest setting goes from 0.30 to 0.20 W, because real ones are narrower than the old limit.

**On the new engine** the block and the tips have no width of their own. The rail is carried on from 12 in off the tail with the bend it has there, and it is as wide at the end as that brings it: 0.25 to 0.57 of the board's width on the six starting boards. The tail width (section 10) is what makes a tail wide or narrow. The corners, the diamond's point and the swallow's cut are those of the table, but a fish is cut half as deep as its tips are apart, as its source says, and not a share of the length. A round tail, a rounded pin and a pin come from the width there too, and one that is too wide to close cleanly is greyed out. The rules and what was measured are in `core-design.md` 5, "The tail".

**The edge of the cut** (`core-notch-edges.md`) has a pick list of its own on a swallow and a fish. Nobody publishes how wide real ones are, so all its numbers are ours (O); that a new swallow or fish starts with an edge of its own is the owner's.

| Preset       | Deck runs down from, beside the tips | In the middle: swallow, fish | How                          |
| ------------ | ------------------------------------ | ---------------------------- | ---------------------------- |
| Rolled       | 10 mm                                | 20, 40 mm                    | A quarter round (0.41)       |
| Wide roll    | 20 mm                                | 40, 80 mm                    | The same                     |
| Bevelled     | 10 mm                                | 20, 40 mm                    | The same, starting at a line |
| As the rails |                                      |                              | The rail runs on round it    |

Under the first three an upright edge is left, 0.15 of the thickness. A new swallow or fish starts Rolled.

**Shapers disagree on:** how deep a fish is cut (3½ in on modern ones, 5 to 6½ in on traditional ones); and where a swallow ends and a fish begins (one says tips under 10 in apart is a swallow).

**Built since** (`wings.md`): wings, one or two pairs, and the bat, half moon and crescent tails. **Not built yet:** wings on one side only (one pair at 12 to 17 % of the length, cut in 1.2 to 1.7 % of the width; a double pair at 6½ and 14 %; museum boards at 6 and 12 in, or 3½ and 7, from the tail).

## 5. Fins

![The eight fin setups from above, each with its places](feature-presets/fins.svg)

**Pick list:** Thruster, Quad, Twin, Keel twin, Single, 2+1, 5-fin, No fins.

Places are to the back of the fin, from the tail tips. `k` is the board's length in inches less 72, so the first number is a 6'0's.

| Preset    | Back of the fin from the tail (in)  | From the rail | Toe  | Cant | Fin depth (in)                 |
| --------- | ----------------------------------- | ------------- | ---- | ---- | ------------------------------ |
| Thruster  | Sides 11 + 0.10 k                   | 1¼ in         | 3°   | 6°   | 4½                             |
|           | Centre 3½ + 0.045 k                 |               |      |      | 4½                             |
| Quad      | Fronts 11 + 0.10 k                  | 1¼            | 3°   | 6°   | 4½                             |
|           | Rears 6 + 0.06 k                    | 1⅞            | 2°   | 4°   | 4                              |
| Twin      | 10 + 0.06 k                         | 1¼            | 2.5° | 5°   | 5¼                             |
| Keel twin | 6 + 0.03 k                          | 1¼            | 0°   | 1°   | 4¾, on a long base             |
| Single    | 6¼ + 0.014 k                        |               |      |      | An inch for each foot of board |
| 2+1       | Sides 11½ + 0.09 k                  | 1¼            | 2.5° | 6°   | 3¼                             |
|           | Centre 7½                           |               |      |      | An inch less than a single     |
| 5-fin     | The quad, and the thruster's centre |               |      |      |                                |

- **A straight-line rule through the middle of the sources (O).** At 6'0 the front fins are at 11 to 12 in in the Greenlight guide, 11 in the fin guide and in most forum answers ([33791](https://swaylocks.com/t/thruster-fin-placement/33791), [28579](https://swaylocks.com/t/28579)), 11½ on a 1982 thruster. At 9'0 the fin guide has 15¼, at the forward end; the rule gives 14.6.
- **Twins:** 10½ in on a 1978 twin, 9½ to 10½ on the forum. **Keels:** 5½ to 6½ ([29721](https://swaylocks.com/t/29721)), with almost no toe or cant.
- **A swallow or fish** moves the centre fin forward by half the depth of the notch (S, the fin guide), and never closer than an inch to it (O).
- **Single fins:** "an inch of fin for every foot of board" is the old rule ([48338](https://swaylocks.com/t/stubby-fin-rule/48338)); too much with side bites, says the same thread. True Ames lists 5½ to 8 in centres with 2.6 to 4 in side bites. A single sits in a 10½ in box whose back is 4½ to 5 in from the tail; we put the fin in the middle of it (O). The thruster, quad and twin depths are from excerpts; the keel's and the quad rears' are as the app had them.
- **Shapers disagree on:** toe and cant (5° of cant for speed, 8 to 9° for a looser board, in the Greenlight guide) and on where a quad's rears go. Rears closer to the stringer are a setup of their own, which we have not added.

### On the new engine

The setups, places, toe, cant and depths are the table's. What no source gives is our own (O):

- **Bases:** 4.7 in on the thruster and the quad fronts, 4.2 quad rears, 5.2 twin, 6.5 keel, 3.5 side bites, 7 in on a single, which puts its long box's back 4½ to 5 in from the tail as the sources do, and four fifths of the depth on the centre of a 2+1.
- **Blades:** four outlines of our own (side, single, noserider, keel), each a front and a back curve of four points; nothing is traced from a fin. Foil: thickest 5 % of the base, a third back.
- **Foils:** pairs 80/20, centre fins 50/50.
- **Where a fin stands:** its place and "from the rail" are of the back of its base, and toe turns it about that point. It stands square to the line between the two ends of its base, leant by its cant, its root on the bottom surface. A pair is one record, the same on both sides.
- **Boxes** are cut square to the bottom: FCS II, FCS and Futures build the cant into the plug, the tab or the fin. Plan sizes are the older editor's (Futures one slot 4½ x 5/16 in; FCS II slots 1½ and 0.85 by 0.31 in; FCS two 5/8 in plugs 3 in apart). **No maker publishes the routed sizes on a page we could read, so these want checking with a box in the hand before a STEP file is cut.** A retailer gives 110 x 37.5 mm as the most an FCS II plug measures ([excerpt](https://sanded.com.au/blogs/news/q-a-about-the-fcs2-fin-system)), which the two slots do not cover.
- **Box depths:** Futures ¾ in for the front and side fins and ½ in for the centre and the quad rears ([an installation guide](https://greenlightsurfsupply.com/blogs/news/how-to-install-futures-surfboard-fin-boxes)); FCS and FCS II ¾ in (O).
- **Single and noserider blades** get a long box of 10½ in (the length is the sources'), 1 in wide and deep (O), in every system but glass-on.
- **The hard edge** that follows the fins fades from the front of the front pair's base over 15 cm. With no pair (single, no fins) it stays where it was.
- **Does not fit:** the base or the box reaches past the bottom surface: over the rail, the notch or an end. Said in the panel; the board is not refused.

**Starting boards:** Shortboard thruster, Mid length 2+1, Mini Simmons keel twin, Longboard 2+1, Fish keel twin, Groveler quad (the mini Simmons and groveler choices are our own).

## 6. Bottoms

![The nine bottoms, each cut across at the front, the middle and the fins](feature-presets/bottoms.svg)

**Pick list**, named from nose to tail as shapers say it.

| Preset                      | What it is                                       | Where (share of the length from the tail) | Depth      |
| --------------------------- | ------------------------------------------------ | ----------------------------------------- | ---------- |
| Flat                        | No contour                                       |                                           |            |
| Single concave              | One hollow                                       | 0 to 0.80                                 | 3 mm       |
| Single to double            | A single, then two hollows under the fins        | 0.25 to 0.80; 0 to 0.45                   | 3 mm each  |
| Single to double, vee tail  | The same, with a short vee behind                | and 0.02 to 0.20                          | vee 3 mm   |
| Flat with vee tail          | A vee under the fins                             | 0.03 to 0.40                              | 5 mm       |
| Single with vee tail        | A single in front, a vee behind                  | 0.30 to 0.80; 0.03 to 0.35                | 3 mm; 5 mm |
| Nose concave, vee tail      | A longboard's hollow nose                        | 0.62 to 0.95; 0.03 to 0.35                | 4 mm; 4 mm |
| Four channels, six channels | Grooves through the tail, two or three each side | 0.07 to 0.35                              | 5 mm       |

- **How often:** over 42 models of the one shaper, a single going to a double in the tail is the most common on shortboards; vee in the tail third with a single or a flat front on mid-lengths and performance longboards; belly on logs (S).
- **Single concave:** 4 to 7 % of the thickness deep, which is 2.5 to 4.4 mm (M). Shapers say ⅛ to ¼ in, and that 7/16 is a lot. It starts 12 to 18 in from the nose, and is deepest between the wide point and halfway to the fins (S).
- **Vee:** 3/16 to ⅜ in at the rail, never more than ½; it starts in the back third and is deepest at the front of the fins or 8 to 10 in from the tail ([48866](https://swaylocks.com/t/shaping-vee-in-tail/48866), [83552](https://swaylocks.com/t/83552), [33120](https://swaylocks.com/t/33120)). M: 5 to 6 mm, slight ones 2.5.
- **Double:** 3/32 to ⅛ in. **Nose concave:** ⅛ to ¼ in deep over the front third, starting 2 to 2½ in in from the rails (excerpt).
- **Channels:** four to eight, up to ½ in deep, over the last 2 ft (excerpts); from two-thirds of the way back right out through the tail ([forum](https://forum.realsurf.com/forum/viewtopic.php?t=3478)). Nobody gives their width or spacing. Ours: 2.4 cm wide and 3.2 apart for four, 2 and 2.8 for six (O). Eight can be set by the count.
- **Shares** make a preset fit any length; the numbers above are the shortboard's converted (O).

**Not built yet:** belly and rolled vee, which need a bottom that bulges out: real logs have them. Channels that leave the tail as a clean cut.

**On the new engine** a bottom is a list of concaves and vees, each with its own depth, its own width and four places: where it starts, is all there, begins to fade and ends. The usual ones have the table's places and depths, with these differences (O): a single and a double **run off the tail at full depth**, as the owner asked for, and the shaper can have either fade before it; and a width is a share of the board's own line width, so that it follows the outline. A single reaches .95 of the way out, the two hollows of a double lie from .05 to .75, and a vee's middle is rounded over the inner .3. The hollow is taken off the thickness, so the thickness shown is what a calliper reads. `packages/store/src/curves/bottom-numbers.ts` holds the numbers.

## 7. Rails

![The six rails, each cut across at the middle and the tail](feature-presets/rails.svg)

**Pick list.** Each preset is a rail for the tail, one for the middle and one for the tips, with a blend between. All are the app's own named rails, so the Rails step shows them by name.

| Preset           | Middle                                    | Tail                                                         |
| ---------------- | ----------------------------------------- | ------------------------------------------------------------ |
| 60/40, hard tail | Soft 60/40                                | Hard edge back from the front fins, gone 15 cm ahead of them |
| 60/40, soft      | Soft 60/40                                | The same, no edge                                            |
| 50/50, hard tail | Round                                     | Hard edge, as above                                          |
| 50/50, soft      | Full 50/50: the bottom turns up 3.6 cm in | The same, no edge                                            |
| Down, hard tail  | Down rail 80/20                           | Hard edge, as above                                          |
| Boxy, hard tail  | Boxy                                      | Hard edge, as above                                          |

- **What 60/40 means:** the share of the rail above the widest point to the share below it ([84025](https://swaylocks.com/t/84025), [45651](https://swaylocks.com/t/45651)). Some read it on the board's thickness, some on the rail's own height. **Measured on 23 sections called 60/40, the widest point is at 0.39 of the rail's own height** (0.31 to 0.46), so we use the rail's own height, and 0.40. In a hard tail it drops to 0.33. Of three called 50/50, two measure 0.48 and 0.52 and the third 0.64 (M).
- **How far the bottom stays flat:** 95 to 97 % of the half width on shortboards, which is a tuck of about 1 cm; 80 to 95 % on longboards, a tuck of 1.5 to 6 cm (M). Greenlight's true 50/50 has its mark 1½ in in, which is our 3.6 cm.
- **Hard edges:** the owner's rule of 2026-12-23, hard from the tail to the front fins, faded over 15 cm (`engine-requirements.md` 1). Forum shapers agree in outline and differ in length: hard behind the fins and soft 3 to 6 in ahead ([34201](https://swaylocks.com/t/tail-rail-hard-v-soft/34201)), or sharp for 16 in ([12613](https://swaylocks.com/t/12613)).
- **"60/40, hard in the tail" is by far the most common label** on the drawings (M).
- **Where the hard edge ends** is worked out from the fins when a set is chosen. Move the fins afterwards and the list says the rails are not at the usual numbers; choose the set again to bring the edge along. On the new engine the edge follows the front fins by itself until one of its ends is moved by hand.
- **What a board's rails read as** goes by how high the widest point is in the middle of the board, and by whether the tail third has a hard edge: below 0.31 of the rail's height is a down rail, below 0.45 a 60/40, above it a 50/50, or boxy when it is that full (O: halfway between the rails of the list).
- "Down" is a low, full rail with its widest point near the bottom. "Boxy" has a tall wall and little curve.

**On the new engine** a rail is five numbers, given at four places: the tail, the front fins (a fifth of the length), the middle and the nose. The widths are cm; the fullness goes from 0 to 1, and the widest point is a share of the way up the rail. In the middle each is the rail of the table above. **An edge is only sharp where the bottom does not roll up before it,** so a hard tail keeps its tuck narrow as far as the front fins: 50 to 65° there on the six starting boards as they open, against 24 to 32 when the tuck widened evenly from the tail to the middle (M). The numbers between are ours, chosen so that each goes evenly from one rail to the next (O). `packages/store/src/curves/rail-numbers.ts` holds them all; a hard tail and the soft one, 60/40:

| 60/40, hard and soft | Width on the deck | Tuck under the board | Fullness, deck and under | Widest point |
| -------------------- | ----------------- | -------------------- | ------------------------ | ------------ |
| Tail                 | 1.2 and 1.2       | 0.2 and 0.8          | .55, .6 and .5, .45      | .35 and .4   |
| Front fins           | 1.8 and 1.8       | 0.4 and 1.05         | .52, .55 and .5, .45     | .37 and .4   |
| Middle               | 2.2               | 1.2                  | .5, .45                  | .4           |
| Nose                 | 1.2               | 0.8                  | .5, .45                  | .4           |

**More hard lines** (under Fine tune) go anywhere on the rail. Where the rail meets the deck, a hard line is a stepped or bevelled deck: more foam in the middle and a thinner rail, and how far in it runs is the rail's width on the deck. A line added to a deck that has none is gone 6 in from the tail and 12 in from the nose and fades over 6 in inside that, from a forum builder's stepped deck: "They blend together at about 1' from nose and 6\" from tail points" (excerpt, seen in a search result only: Swaylocks and Seabreeze refuse automated reading, so the post was not opened). A second one there, and one under the rail, takes the middle half of the largest free stretch, with fades of 15 cm or a quarter of it if that is less (O).

**Not built yet:** "pinched" rails as a preset, because how thin a rail is comes from the deck: pick a domed deck.

## 8. Deck

![The three decks, cut across at the middle](feature-presets/decks.svg)

**Pick list:** Flat, Medium, Domed. The number is how far the deck falls between the stringer and the rail, as a share of the thickness there. The same share is used from nose to tail, as real boards do (M: centre and ends within a few points of each other).

| Preset | Falls | Real boards (M)                                                                                    |
| ------ | ----- | -------------------------------------------------------------------------------------------------- |
| Flat   | 22 %  | Mid-lengths 21, 22, 31 % and longboards 19, 23, 27 % (least, middle, most)                         |
| Medium | 38 %  | Shortboards 31 to 41 %, but for one wide one at 16; the middle one 37. Fish and twins 27, 33, 51 % |
| Domed  | 50 %  | The most domed ones; the starter boards as BoardCAD drew them are 44 to 53 %                       |

- **A flatter deck is a bigger board:** Medium to Flat adds 1.7 litres to the Shortboard and 3.9 to the Longboard. The docs page says so.
- **Real decks are flatter in the middle than our dome.** They fall about as the cube of the distance from the stringer (M: a power of 2.7 on shortboards, 3.5 on longboards) where ours falls as the square. At half and three-quarters of the way out, real shortboards have fallen 7 and 22 % of the thickness, longboards 3 and 14 %. The new engine has lines along the deck that hold the true shape, and its presets are these numbers (below).

**On the new engine** a deck is how far it has fallen at three places on its way out to the rail, as shares of the thickness, the same from nose to tail (section 13):

| Preset | Half way out | Three quarters | Nine tenths | From (M)                                        |
| ------ | ------------ | -------------- | ----------- | ----------------------------------------------- |
| Flat   | 3 %          | 14 %           | 28 %        | The middle of the longboards; mid-lengths agree |
| Medium | 7 %          | 22 %           | 40 %        | The middle of the shortboards                   |
| Domed  | 10 %         | 30 %           | 47 %        | The most domed of the fish and twins            |

**Not built yet:** step decks (about ¼ in of step, one thread), S-decks and concave decks.

## 9. Rocker

![The three nose rockers and the three tail rockers, from the side](feature-presets/rockers.svg)

**Pick list:** Low, Medium, High, for the nose and for the tail, with the number beside it.

| End  | Low   | Medium | High  | Why this measure                                                                                      |
| ---- | ----- | ------ | ----- | ----------------------------------------------------------------------------------------------------- |
| Nose | 3½ in | 4½ in  | 5½ in | About the same in inches on every length (S, M), so it is a height                                    |
| Tail | 2.1 % | 2.8 %  | 3.5 % | Grows with the board, so it is a share of the length: 1½, 2 and 2½ in on a 6'0; 2¼, 3 and 3¾ on a 9'0 |

**On the new engine the tail has a fourth, Flat:** 1¼ % of the length, 0.8 in on a 5'6 (O), for the mini Simmons, whose tails are measured at 0 to 1 in (section 14).

| Board      | Nose, from the sources (in)                                                                         | Tail, from the sources (in)                |
| ---------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Shortboard | 5 (Greenlight); 4.9 (blanks); 4½ to 5¾ ([48722](https://swaylocks.com/t/rocker-measurements/48722)) | 2½; 2; 1½ to 3                             |
| Fish       | 4 modern, 3½ retro; 3¼ to 3½ (forum)                                                                | 2 modern, 1½ retro; 1⅜ to 1½               |
| Funboard   | 5                                                                                                   | 2½                                         |
| Longboard  | 5¼ performance, 3½ noserider; 4.2 (blanks)                                                          | 3¼ performance, 3¾ noserider; 3.2 (blanks) |
| Gun        | 6¼ to 6¾                                                                                            | 2¼ to 2¾                                   |

- The three steps are ours (O). The drawings' own words fit them: noses the shaper calls low are 5.0 to 5.9 % of a shortboard's length, medium 5.1 to 6.2, high 6.3 to 7.2. "Under 5 in is low, over 6 is a lot" (forum). Undecided, start from 5 ([Surfer Steve](https://surfersteve.com/design.htm)).
- **Continuous and staged rocker** (a flat middle that kicks up in the last 12 to 18 in) are two real choices. Today's dial lifts an end and keeps the curve's character, so they wait for the new core.

## 10. For the new core: outline and thickness

**The lists: Nose width and Tail width,** each Narrow, Medium, Wide or Extra wide (`packages/store/src/curves/outline-numbers.ts`, on the new engine's screen). A choice sets the width 12 in from that end as a share of the board's width. The board keeps its length, its greatest width and its other points' places along it.

| Choice     | Share of the width, 12 in from the end | Where it comes from                                                                                            |
| ---------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Narrow     | .66                                    | Ours (O), from the table below: the least to the middle of what shortboards, single fins and mini-mals measure |
| Medium     | .73                                    | Ours (O): near the middle of shortboards and fish                                                              |
| Wide       | .80                                    | Ours (O): the upper part of shortboards, fish and mini-mal noses                                               |
| Extra wide | .87                                    | Ours (O): the middle of what mini Simmons measure at both ends (section 14)                                    |

The shares are our own steps through the measured range, not a standard anybody publishes. The exact width is under Fine tune. **A width that would put a hollow or a lump in the board's outline is greyed out:** a pointed shortboard nose has no clean line at Extra wide, and a mini Simmons none with a narrow tail.

| Outline (share of the board's width: least, middle, most) | 12 in from the nose | 12 in from the tail | Width over length |
| --------------------------------------------------------- | ------------------- | ------------------- | ----------------- |
| Fish, 14 boards                                           | .67 .75 .87         | .72 .79 .88         | .28 .31 .33       |
| Shortboard, 12                                            | .64 .70 .85         | .66 .75 .86         | .25 .28 .30       |
| Single fin, 4                                             | .63 .67 .74         | .66 .68 .73         | .25 .27 .28       |
| Mini-mal, 7                                               | .60 .78 .79         | .64 .66 .75         | .22 .23 .24       |

- **Thickness:** on shortboard drawings the nose is 60 % and the tail 65 % of the centre's, 12 in from each end (M). Tails at 12 in: 1⅜ in on a gun, 1½ on a shortboard or performance longboard, 1⅝ on a modern fish, 1⅞ on a classic longboard (S, Greenlight).
- **Wide point:** 0 to 6 in ahead of centre on 1970s boards, 3 in behind on a 1982 thruster (S, museum).

## 11. What a new board opens on

**The owner's answers (2026-12-23).**

- **New boards: "Fins and shape now".** Each board opens on the usual choices for everything straight away. The new engine's preview cannot show hard edges or bottom shapes yet, so it refuses these boards until it can; the owner accepted that.
- **The Fish starter board: "Make it a real fish".** On the new engine it is a retro one (section 14). In the old editor it is still the shortboard with a fish tail that it was: its width is 0.25 of its length, and real fish are 0.28 to 0.33.

| New board          | Tail    | Fins      | Rocker, both ends | Deck   | Rails            | Bottom               |
| ------------------ | ------- | --------- | ----------------- | ------ | ---------------- | -------------------- |
| Shortboard         | Squash  | Thruster  | Medium            | Medium | 60/40, hard tail | Single to double     |
| Funboard           | Round   | 2 + 1     | Medium            | Flat   | 50/50, hard tail | Single with vee tail |
| Longboard          | Squash  | 2 + 1     | Medium            | Flat   | 50/50, hard tail | Single with vee tail |
| Swallow shortboard | Swallow | Thruster  | Medium            | Medium | 60/40, hard tail | Single to double     |
| Fish shortboard    | Fish    | Keel twin | Low               | Medium | 60/40, hard tail | Flat with vee tail   |

- **From the sources:** squash and three fins on a shortboard, the hard tail on every one (the owner chose it for the longboard too), medium decks on shortboards and flat on longer boards, a single going to a double on shortboards, a vee behind on longer ones, two keels and low rocker on a fish.
- **Ours, where the sources give more than one (O):** 50/50 rather than 60/40 on the longer boards; 2 + 1 rather than a single fin; medium rocker rather than low on the longer boards; a flat front with a vee tail for the fish, as Greenlight describes retro ones, rather than a single concave.
- **The board the editor shows on a first visit** is still the plain Shortboard, with no fins. It is a classic board file, opened before anybody has asked for a new board, and the preview of the new engine can draw it.
- The outline, the thickness from nose to tail and the character of the rocker are BoardCAD's in the old editor. **The new engine starts from six other boards, drawn new** in today's styles: section 14.

![The five starter boards with these choices, from above, from the side and cut across the middle](feature-presets/boards.svg)

How the lists look in the app, one step beside the next:

![The panel of each design step, with its pick list](feature-presets/pick-lists.webp)

## 12. The same findings, by board style

Three numbers in a cell are the least, the middle and the most. Sizes are each model's middle stock size. The counts are of one shaper's boards, in that shaper's own categories, so they show what is common there and not everywhere.

|                            | Shortboard                                                                  | Fish and twin                                                         | Mid-length, funboard                  | Longboard                                                                | Gun                              |
| -------------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------ | -------------------------------- |
| Length (M)                 | 5'3, 5'9, 6'6                                                               | 5'5, 5'7, 6'0                                                         | 6'8, 7'7, 7'9                         | 9'0, 10'0, 10'9                                                          | 7'6 and 9'2                      |
| Width over length (M)      | .25 .28 .34                                                                 | .29 .29 .33                                                           | .23 .25 .27                           | .19 .19 .21                                                              | .22 and .19                      |
| Thickness over width (M)   | .12 .13 .14                                                                 | .11 .12 .13                                                           | .12 .13 .17                           | .13 .14 .15                                                              | .14 and .17                      |
| Litres (M)                 | 26, 30, 49                                                                  | 26, 31, 49                                                            | 45, 55, 89                            | 73, 87, 108                                                              | 47 and 68                        |
| Tails drawn (M)            | 3 round, 2 squash, 2 square, 1 swallow, 1 asymmetric; 3 of the 9 have wings | 3 fish, 1 swallow, 1 rounded pin, 1 diamond; 2 of the 6 have wings    | 3 round, 1 pin                        | 2 squash, 2 square, 1 round, 1 pin                                       | 2 rounded pins, narrow           |
| Fins as sold (M)           | 9 thruster, 5 quad, 1 twin with a trailer, 1 asymmetric                     | 6 twin, 2 twinzer, 1 keel, 1 twin with a trailer                      | 2 thruster, 1 twin, 1 single, 1 2+1   | 6 single, 1 2+1                                                          | 2 quad, a thruster on request    |
| Nose rocker (S)            | 4½ to 5¾ in                                                                 | 3¼ to 4                                                               | 5                                     | 5¼ performance, 3½ noserider                                             | 6¼ to 6¾                         |
| Tail rocker (S)            | 1½ to 3 in, mostly 2 to 2½                                                  | 1⅜ to 2                                                               | 2½                                    | 3¼ performance, 3¾ noserider                                             | 2¼ to 2¾                         |
| Deck falls to the rail (M) | 37 %                                                                        | 33 %                                                                  | 22 %                                  | 23 %                                                                     | 37 %                             |
| Rails (M)                  | 60/40, hard in the tail                                                     | 60/40, hard in the tail; one 50/50                                    | 60/40, two of three hard in the tail  | Two 50/50 and four 60/40; three of those have no edge at all             | 60/40, hard in the tail          |
| Bottom (S)                 | A single going to a double                                                  | Flat with a vee behind on retro ones, a single concave on modern ones | Single or flat in front, a vee behind | The same on performance ones; a hollow nose on noseriders; belly on logs | Flat nose, single, then a double |

- **Fins on longboards:** six of the seven are sold as single fins, where our new Longboard opens on 2 + 1 (section 11). Worth another look when the boards are rebuilt.
- **Lengths of the outline templates** (section 10) are a second source for width: they agree on fish and shortboards, and have mini-mals a little narrower, .22 to .24.

## 13. Measured in detail

For whoever builds the next presets. All are M. No single board's numbers are here, only the least, the middle and the most of each group.

**Sections**, off the drawings of 26 boards. The deck's fall and the height of the widest point are in per cent of the board's thickness at that place; the distances out are shares of the half width.

| Boards           | Where  | Thickness over width | Deck has fallen, half way out | three quarters | nine tenths | Widest point, above the bottom | Bottom is flat to |
| ---------------- | ------ | -------------------- | ----------------------------- | -------------- | ----------- | ------------------------------ | ----------------- |
| Shortboard, 9    | Middle | .12 .13 .14          | 1 7 9                         | 11 22 24       | 27 40 42    | 22 24 32                       | 92 97 98 %        |
|                  | Tail   | .11 .13 .13          | 4 6 9                         | 15 22 25       | 31 40 42    | 16 20 30                       |                   |
|                  | Nose   | .10 .12 .14          | 2 6 7                         | 10 21 23       | 20 38 40    | 22 23 50                       | 79 97 97 %        |
| Fish and twin, 6 | Middle | .11 .12 .13          | 4 6 10                        | 16 20 30       | 32 37 47    | 21 28 32                       | 94 97 97 %        |
|                  | Tail   | .09 .12 .13          | 0 4 9                         | 11 17 24       | 26 33 41    | 20 23 31                       |                   |
|                  | Nose   | .10 .12 .14          | 4 6 8                         | 14 19 22       | 28 35 39    | 22 25 33                       | 94 96 97 %        |
| Mid-length, 3    | Middle | .12 .13 .13          | 2 4 6                         | 13 14 18       | 28 28 33    | 25 31 31                       | 89 94 97 %        |
|                  | Tail   | .11 .14 .14          | 4 5 6                         | 13 17 18       | 24 31 34    | 28 32 36                       |                   |
|                  | Nose   | .10 .12 .12          | -1 2 7                        | 7 14 20        | 18 30 37    | 24 31 50                       | 71 95 97 %        |
| Longboard, 6     | Middle | .13 .14 .15          | 2 3 5                         | 12 14 16       | 27 28 32    | 24 34 38                       | 80 87 95 %        |
|                  | Tail   | .12 .12 .14          | -3 4 6                        | 1 14 17        | 4 26 36     | 28 35 55                       |                   |
|                  | Nose   | .10 .11 .12          | 2 5 8                         | 10 15 20       | 24 29 34    | 23 35 41                       | 66 72 96 %        |
| Gun, 2           | Middle | .14 and .17          | 7 and 8                       | 21 and 22      | 36 and 39   | 28 and 29                      | 95 and 96 %       |
|                  | Tail   | .12 and .15          | 8 and 10                      | 23 and 25      | 40 and 42   | 17 and 26                      |                   |
|                  | Nose   | .16 and .18          | 5 and 8                       | 17 and 23      | 32 and 40   | 24 and 29                      | 92 and 97 %       |

Tail and nose are 12 in from the ends. The tail has no flat bottom to measure: it has a vee or a double there. Within the first quarter of the way out no deck falls by more than 2 %. A minus is a deck that rises a little toward the rail.

**Round tails**, the whole width as a share of the board's, over seven boards:

| Share of the length from the tail | 1 %         | 2 %         | 4 %         | 6 %         | 8 %         | 12 %        | 16 %        | 20 %        |
| --------------------------------- | ----------- | ----------- | ----------- | ----------- | ----------- | ----------- | ----------- | ----------- |
| Width                             | .17 .21 .23 | .27 .29 .32 | .39 .40 .44 | .45 .49 .54 | .53 .55 .61 | .61 .67 .72 | .71 .75 .80 | .77 .81 .86 |

**Rocker of blanks by type**, 79 of them, US Blanks. A blank's nose is a little higher than the finished board's.

| Blanks           | Lengths     | Nose, in    | of the length | Tail, in    | of the length |
| ---------------- | ----------- | ----------- | ------------- | ----------- | ------------- |
| Shortboard, 20   | 5'10 to 7'1 | 4.4 5.3 5.7 | 5.9 6.7 7.2 % | 1.7 2.1 2.5 | 2.2 2.7 3.1 % |
| Fish and egg, 18 | 5'11 to 8'4 | 3.5 4.8 5.3 | 3.7 5.6 6.5 % | 1.8 2.1 3.1 | 2.3 2.6 3.3 % |
| Funboard, 14     | 7'0 to 9'4  | 4.1 6.4 7.7 | 4.2 6.6 6.9 % | 2.1 2.6 3.2 | 2.4 2.6 3.2 % |
| Gun, 13          | 7'2 to 11'9 | 6.1 7.4 8.4 | 5.7 6.6 7.0 % | 2.4 3.1 3.6 | 2.4 2.7 3.0 % |
| Longboard, 14    | 8'9 to 11'9 | 4.1 4.8 5.3 | 3.5 3.9 4.3 % | 3.2 3.5 4.1 | 2.5 3.0 3.5 % |

**How the thickness and the rocker run along the board**, off 17 Surfblanks diagrams. This is the character of a rocker, which a height at the tip does not say: the smaller the shares at 12 and 24 in, the flatter the middle and the later the kick.

| Blanks              | Thickness, of the middle's: 12 in from the nose | 24 in    | 24 in from the tail | 12 in    | Nose rocker, of the tip's: at 12 in | at 24 in | Tail rocker: at 12 in | at 24 in |
| ------------------- | ----------------------------------------------- | -------- | ------------------- | -------- | ----------------------------------- | -------- | --------------------- | -------- |
| Shortboard, 6       | 67 71 79 %                                      | 89 92 94 | 90 92 95            | 71 72 76 | 27 32 35 %                          | 5 7 10   | 38 45 51 %            | 8 13 18  |
| Fish, 3             | 62 68 69 %                                      | 88 89 90 | 88 89 90            | 65 67 72 | 29 30 37 %                          | 6 7 12   | 43 45 46 %            | 14 15 16 |
| Longboard, 7 to 9'2 | 59 63 68 %                                      | 78 84 89 | 78 83 88            | 59 63 65 | 34 40 47 %                          | 10 15 20 | 48 50 55 %            | 15 23 27 |
| Gun, 1              | 64 %                                            | 86       | 84                  | 64       | 49 %                                | 17       | 56 %                  | 24       |

## 14. The new engine's six starting boards

The owner's choice (2026-12-24): a shortboard, a mid length, a mini Simmons, a longboard, a fish and a groveler, in modern styles, and the fish a classic retro one. They take the place of the five the new engine had. The old editor keeps its own.

| Board        | Length | Width  | Thickness  | Litres | Nose and tail width    | Nose and tail rocker | Tail                             | Widest        | Outline points |
| ------------ | ------ | ------ | ---------- | ------ | ---------------------- | -------------------- | -------------------------------- | ------------- | -------------- |
| Shortboard   | 5'11   | 19¼ in | 2 7/16 in  | 30.2   | Narrow, Medium         | High, High           | Squash, 5¾ in                    | In the middle | 8              |
| Mid length   | 7'0    | 21¼ in | 2 11/16 in | 47.3   | Medium, Narrow         | Medium, Medium       | Rounded pin                      | 1¾ in ahead   | 12             |
| Mini Simmons | 5'6    | 22 in  | 2¾ in      | 40.9   | Extra wide, Extra wide | Low, Flat            | Squash, 13 in                    | 2 in behind   | 11             |
| Longboard    | 9'0    | 22½ in | 3 in       | 75.6   | Wide, Narrow           | Medium, Medium       | Squash, 7 in                     | 1½ in ahead   | 11             |
| Fish         | 5'6    | 21 in  | 2⅝ in      | 32.8   | Wide, Wide             | Low, Low             | Tips 11 in apart, cut 5½ in deep | 3 in ahead    | 10             |
| Groveler     | 5'8    | 20½ in | 2½ in      | 32.9   | Medium, Wide           | Low, Medium          | Squash, 8½ in                    | 1½ in ahead   | 8              |

Their decks are the usual ones of section 8: Medium on the Shortboard, the Fish and the Groveler, Flat on the other three. Their rails are those of section 7 with a hard tail: 50/50 on the Mid length, the Mini Simmons and the Longboard, 60/40 on the other three. The thickness is the finished one, over the hollow of a concave: under a single concave the deck stands 3 mm higher than it would over a flat bottom. The sizes are held to the ranges below by `packages/board2/src/study/starters.test.ts`, and the bottoms and fins to the usual ones by `apps/web/src/curves/starting-boards.test.ts`.

| Board        | Bottom                     | Fins      | Why                                                                            |
| ------------ | -------------------------- | --------- | ------------------------------------------------------------------------------ |
| Shortboard   | Single to double           | Thruster  | The most common of both on shortboards (6, 12)                                 |
| Mid length   | Single with vee tail       | 2+1       | A single or a flat front with a vee behind (6, 12); fins as in section 11      |
| Mini Simmons | Flat with vee tail         | Keel twin | Our own pick (O), after the threads below                                      |
| Longboard    | Single with vee tail       | 2+1       | As performance longboards (6, 12); fins as in section 11                       |
| Fish         | Flat with vee tail         | Keel twin | "Flat with a vee behind on retro ones" (12)                                    |
| Groveler     | Single to double, vee tail | Quad      | Our own pick (O): a shortboard's bottom with the vee that a wide tail asks for |

- **Mini Simmons bottoms.** "A flat bottom w/chine through the middle and a very subtle panel vee in the tail", about ⅛ in ([51140](https://swaylocks.com/t/51140)); "hull to flat to vee" ([51244](https://swaylocks.com/t/51244)); "very flat bottom" ([46132](https://swaylocks.com/t/46132)). Others put a double concave out of the back ([47161](https://swaylocks.com/t/47161)).
- **Wide tails want a vee.** "Big wide tails with single concaves refuse to turn well … With all these wider tails, Vee is the key!" ([38197](https://swaylocks.com/t/38197)).
- **Groveler bottoms.** "A flat bottom on a board like this is not a bad idea" ([28873](https://swaylocks.com/t/28873)), and flatter contours than a shortboard's ([excerpt](https://www.gong-galaxy.com/en/blogs/magazine/insights-what-is-a-groveler)).

**Where each comes from.** Shares are of the greatest width, 12 in from an end; all are single boards or ranges that shapers and makers give (S), and the pick between them is ours (O).

- **Shortboard.** Makers sell a 5'11 of 18⅞ to 19⅛ by 2 7/16 at 28.2 and 28.3 litres ([excerpt](https://pyzelsurfboards.com/pages/board-model/highline)). Noses are 11 to 13 in and tails 14 to 15½. "For a performance shortboard" 5 to 6 in of nose rocker and 2¼ to 2¾ of tail; 5¼ and 2¼ for another shaper ([48722](https://swaylocks.com/t/rocker-measurements/48722)).
- **Mid length.** One shaper's run is 20.9 by 2⅝ in at 43½ to 44 litres for a 7'0 and 46 to 46½ for a 7'2. Rockers of 3¾ to 4⅜ and 1¾ to 2½ in, "a moderate 4 and 2" for a 7'0 ([50932](https://swaylocks.com/t/mid-length-query/50932)); 15 to 16 in noses, 21 in middles and tails over 15 on the older funboard ([50918](https://swaylocks.com/t/50918)).
- **Mini Simmons.** 5'4 by 22½ with 19 and 20 in ends and a block of 17, or 13½, widest 3 to 4 in behind the middle ([50805](https://swaylocks.com/t/50805)); 5'7 by 23 by 2⅞, 19 in at both ends ([46195](https://swaylocks.com/t/46195)); 6'4 by 23, 20 in at both ends, block 15½, nose 3¼ and tail 0 ([46352](https://swaylocks.com/t/46352)); 5'5 by 23 by 2¾, nose 3 and tail ½ ([47161](https://swaylocks.com/t/47161)); 6'3 by 22, nose 3½ and tail about 1 ([51535](https://swaylocks.com/t/51535)). So .82 to .91 at the nose and .83 to .89 at the tail. Our block is half an inch under the narrowest of those: it is where the rail ends when it carries on evenly. No source gives litres.
- **Longboard.** Sections 9 and 12; and on the forum a 9'1 by 22¼ by 3 with 18 and 14 in ends, and another shaper's board with rockers of 4½ and 3¼ ([43181](https://swaylocks.com/t/43181)).
- **Fish, retro.** Tips 10 to 11 in apart, widest 2 to 3 in ahead of the middle, a nose an inch wider than the tail, and one board of 16¾, 21 and 15½ in by 2⅝ ([38902](https://swaylocks.com/t/template-help/38902)). The cut half as deep as the tips are apart ([33282](https://swaylocks.com/t/depth-of-crack-swallow-tail-formula/33282)), and the tips .6 of the width apart for one shaper and .62 for another ([84284](https://swaylocks.com/t/fish-sizing-and-rocker-plan/84284), [80218](https://swaylocks.com/t/wide-fish-board-dimension-critique/80218)). Rockers of 3¼ to 3¾ and 1⅜ to 1⅝. Our tips are .53, between the first and the last.
- **Groveler.** 5'7 by 20 by 2 7/16 at 30½ litres and 6'4 by 23 by 3¼ at 56 ([one maker](https://proctorsurf.com/board-models/big-guy-shortboards/grovelchief/)); 6'2 by 21 1/16 with 13⅜ and 15⅞ in ends ([51402](https://swaylocks.com/t/51402)); 5'4 by 20¾ with 15½ and 17¼ ([38197](https://swaylocks.com/t/38197)). Nose rockers of 3¼ to 4¼ (48722), tails of 1 to 2.4 ([excerpt](https://finfinder.ai/finsights/tail-rocker-fin-choice-relationship)).
