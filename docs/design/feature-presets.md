# Presets for every feature, from real boards (design note, 2026-12-23)

Status: researched, and built on the boards the app has now. What waits for the new engine is listed under each feature as "not built yet". The rule it follows is the owner's, in `.claude/CLAUDE.md`, "Surfboard features: researched, simple first". Tags on numbers: **S** a source gives it, **M** measured for this note, **O** our own choice, because no source gives it or because it is the middle of several. Inches in the research, because shapers write them; the app stores centimetres.

## 1. How a preset works

- **Every step opens on a list of named choices, one of them marked.** Picking one sets every number of that feature on the whole board, in one undo step.
- **A preset is not stored.** The app reads its name off the board. So a board from a file, or one you changed by hand, still says what it is: "60/40, hard tail", or "Your own".
- **The name says what kind it is, not that every number is untouched.** Make a single concave deeper and it is still a single concave. That is how a shaper would say it. The list then says "Not at the usual numbers for this board", and choosing the same name again puts them back. It says so too when something else has moved what they go by: a new length moves the fins, and other fins move the end of the hard edge.
- **The numbers are one step further in**, in the same dials as before, and they edit the same data.
- Lengths that depend on the board (fins, contours, rockers) are worked out from its length, so a preset fits a 5'6 and a 9'6.

What we copied is what is usual, not a board. The drawings and tables we read belong to their makers, so no outline, drawing or table of theirs is in the app or in this note: only ranges over several boards, single numbers with a link, and the names all shapers share.

## 2. Where the numbers come from

| Source                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | What it gave                                                                                                  | Care needed                                                                                                            |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Greenlight design guide: [rocker](https://greenlightsurfsupply.com/pages/surfboard-rocker-and-foil-design-greenlight-surfboard-design-guide), [tail](https://greenlightsurfsupply.com/pages/surfboard-tail-design-greenlight-surfboard-design-guide), [rails](https://greenlightsurfsupply.com/pages/surfboard-rail-design-greenlight-surfboard-design-guide), [bottom](https://greenlightsurfsupply.com/pages/surfboard-bottom-contour-design-greenlight-surfboard-design-guide), [fins](https://greenlightsurfsupply.com/pages/how-do-i-figure-out-where-to-put-the-fins-on-my-board) | Rocker by board type, tail thickness, rail bands, names, fin places                                           | Rail chart is for flat cuts before blending, on a 2½ in board                                                          |
| One shaper's 27 [model drawings](https://lundquistsurfboards.com/contour-diagrams) with cross-sections                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Deck, rail and bottom shapes measured off the sections; low, medium and high rocker in the shaper's own words | One source, not 27. Read as shares, never as sizes. One drawing left out (its section does not match its printed size) |
| The same shaper's [fin placement guide](https://lundquistsurfboards.com/build-guide/fin-placement-guide)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Fin places by board length                                                                                    | It says it sits at the forward end of normal, and marks a centre box by the back of the box, not the fin               |
| US Blanks [catalogue](https://usblanks.com/wp-content/uploads/2026/09/US-Blanks-Catalog-Letter-Size-September-2026.pdf) and [rockers](https://usblanks.com/wp-content/uploads/2026/07/Full-Public-Rocker-Catalog-2026-v2.pdf)                                                                                                                                                                                                                                                                                                                                                           | Rocker of blanks by type                                                                                      | A blank is shaped down, so its nose is a little higher than the board's                                                |
| [Outline templates](https://www.thesurfboardstudio.com.au/collections/surfboard-templates) with printed widths                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Widths 12 in from each end, 37 boards                                                                         | One shop                                                                                                               |
| Swaylocks shapers' forum, linked where used                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | What shapers do, and where they disagree                                                                      | Opinions; we read the posts, not search summaries                                                                      |
| [surfresearch.com.au](https://surfresearch.com.au/00000000s.html), boards measured by a museum                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Tails, wings, fins and channels of real boards, 1968 to 1984                                                  | Old boards                                                                                                             |
| [True Ames](https://www.trueames.com/pages/2-1-setup-fins)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Fin sizes for 2+1 setups                                                                                      | A fin maker                                                                                                            |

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

**Pick list:** Squash, Square, Round, Rounded pin, Pin, Diamond, Swallow, Fish.

| Preset      | Width                                                 | Depth                          | Corners       | From                                                                                                                                                                                                                                                                                                                                |
| ----------- | ----------------------------------------------------- | ------------------------------ | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Squash      | 0.32 W, corner to corner                              |                                | 3 cm (1¼ in)  | M: 0.29 to 0.35 W, corners 1 to 1½ in                                                                                                                                                                                                                                                                                               |
| Square      | 0.32 W                                                |                                | 6 mm          | M: 0.33 to 0.40 W, narrow ones 0.24                                                                                                                                                                                                                                                                                                 |
| Round       | 0.56 W at 8 % of the length, or wider if the board is |                                |               | M: eight round tails 0.53 to 0.63 W there                                                                                                                                                                                                                                                                                           |
| Rounded pin | 0.50 W there                                          |                                |               | M: a gun 0.51, a mini gun 0.54, a pin-tailed twin 0.49                                                                                                                                                                                                                                                                              |
| Pin         | 0.50 W there, ending in a point                       |                                |               | M: the same boards; how the sides run in is fitted to one real longboard pin, whose tip is a little over a right angle                                                                                                                                                                                                              |
| Diamond     | 0.32 W                                                | Point 1.7 % L past the corners | 6 mm          | S: point 1½ in on two 1971 boards, corners 6¼ and 6½ in apart ([209](https://surfresearch.com.au/00000209.html), [211](https://surfresearch.com.au/00000211.html), [44](https://surfresearch.com.au/00000044.html)); ½ to 1 in cut off each corner ([forum](https://swaylocks.com/t/fins-position-mini-simmons-diamond-tail/33943)) |
| Swallow     | 0.28 W, tip to tip                                    | 2 % L                          | 6 mm at a tip | M: 0.22 to 0.25 W and 0.9 to 1½ in on performance boards; S: 5½ to 6 in and 1½ to 2 in on museum twins                                                                                                                                                                                                                              |
| Fish        | 0.50 W                                                | 5.5 % L                        | 6 mm at a tip | S: tips half the wide point apart, crack about half that ([33282](https://swaylocks.com/t/depth-of-crack-swallow-tail-formula/33282)); M: 0.51 to 0.53 W, 3.4 to 4.7 in deep                                                                                                                                                        |

W is the board's width and L its length. A round tail narrower than 0.53 W reads as a rounded pin, and a squash whose corners are rounded by less than 1.5 cm as a square (O: halfway between the two). The swallow's narrowest setting goes from 0.30 to 0.20 W, because real ones are narrower than the old limit.

**Shapers disagree on:** how deep a fish is cut (3½ in on modern ones, 5 to 6½ in on traditional ones); and where a swallow ends and a fish begins (one says tips under 10 in apart is a swallow).

**Not built yet:** wings, one or two pairs or one side only (one pair at 12 to 17 % of the length, cut in 1.2 to 1.7 % of the width; a double pair at 6½ and 14 %; museum boards at 6 and 12 in, or 3½ and 7, from the tail); bat, half moon and crescent tails (we found no numbers).

## 5. Fins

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

## 6. Bottoms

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

**Not built yet:** belly and rolled vee, which need a bottom that bulges out: real logs have them. A contour that runs out of the tail at full depth: today every contour fades to nothing at both ends. Channels that leave the tail as a clean cut. The new engine makes no contour yet: its preview says so and draws nothing.

## 7. Rails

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
- **How far the bottom stays flat:** 95 to 97 % of the half width on shortboards, which is a tuck of about 1 cm; 80 to 87 % on longboards, a tuck of 4 to 6 cm (M). Greenlight's true 50/50 has its mark 1½ in in, which is our 3.6 cm.
- **Hard edges:** the owner's rule of 2026-12-23, hard from the tail to the front fins, faded over 15 cm (`engine-requirements.md` 1). Forum shapers agree in outline and differ in length: hard behind the fins and soft 3 to 6 in ahead ([34201](https://swaylocks.com/t/tail-rail-hard-v-soft/34201)), or sharp for 16 in ([12613](https://swaylocks.com/t/12613)).
- **"60/40, hard in the tail" is by far the most common label** on the drawings (M).
- **Where the hard edge ends** is worked out from the fins when a set is chosen. Move the fins afterwards and the list says the rails are not at the usual numbers; choose the set again to bring the edge along. It will follow the fins by itself once hard edges are part of the new engine (step C2 of `core-design.md`).
- **What a board's rails read as** goes by how high the widest point is in the middle of the board, and by whether the tail third has a hard edge: below 0.31 of the rail's height is a down rail, below 0.45 a 60/40, above it a 50/50, or boxy when it is that full (O: halfway between the rails of the list).
- "Down" is a low, full rail with its widest point near the bottom. "Boxy" has a tall wall and little curve.

**Not built yet:** "pinched" rails as a preset, because how thin a rail is comes from the deck: pick a domed deck. The new engine draws the soft presets only, until it has hard edges (step C2 of `core-design.md`).

## 8. Deck

**Pick list:** Flat, Medium, Domed. The number is how far the deck falls between the stringer and the rail, as a share of the thickness there. The same share is used from nose to tail, as real boards do (M: centre and ends within a few points of each other).

| Preset | Falls | Real boards (M)                                                              |
| ------ | ----- | ---------------------------------------------------------------------------- |
| Flat   | 22 %  | Mid-lengths 16, 22, 31 % and longboards 19, 23, 27 % (least, middle, most)   |
| Medium | 38 %  | Shortboards 31, 38, 41 %; fish 27, 33, 51 %                                  |
| Domed  | 50 %  | The most domed ones; the starter boards as BoardCAD drew them are 44 to 53 % |

- **A flatter deck is a bigger board:** Medium to Flat adds 1.7 litres to the Shortboard and 3.9 to the Longboard. The docs page says so.
- **Real decks are flatter in the middle than our dome.** They fall about as the cube of the distance from the stringer (M: a power of 2.7 on shortboards, 3.5 on longboards) where ours falls as the square. At half and three-quarters of the way out, real shortboards have fallen 7 and 22 % of the thickness, longboards 3 and 14 %. The new core has lines across the deck that can hold the true shape, and its presets should use these numbers.

**Not built yet:** step decks (about ¼ in of step, one thread), S-decks and concave decks.

## 9. Rocker

**Pick list:** Low, Medium, High, for the nose and for the tail, with the number beside it.

| End  | Low   | Medium | High  | Why this measure                                                                                      |
| ---- | ----- | ------ | ----- | ----------------------------------------------------------------------------------------------------- |
| Nose | 3½ in | 4½ in  | 5½ in | About the same in inches on every length (S, M), so it is a height                                    |
| Tail | 2.1 % | 2.8 %  | 3.5 % | Grows with the board, so it is a share of the length: 1½, 2 and 2½ in on a 6'0; 2¼, 3 and 3¾ on a 9'0 |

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

No pick list yet. The outline is points the shaper drags, and the new core (C1) is what will store it. These are the numbers to build its presets from.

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
- **The Fish starter board: "Make it a real fish".** About 5'8 by 21 in, done when the boards are rebuilt for the new engine. Until then it is the shortboard with a fish tail that it was: its width is 0.25 of its length, and real fish are 0.28 to 0.33.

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
- The outline, the thickness from nose to tail and the character of the rocker are still BoardCAD's. They change when the boards are rebuilt.
