# The fin boxes: their real shapes and sizes

What the app cuts for each fin system, where each size comes from, and how sure it is. Collected on 30 December 2026.

**No maker publishes a CAD file.** FCS and Futures publish installation manuals. Two FCS sheets are drawn to scale; shops
print the outside sizes; the shops' straight-on photos give the rest. The drawings and photos themselves are the makers'
and the shops' own and are not in this repository: only sizes read from them are. Community 3D-print models exist, but
their sites refuse automated reading and their licences were not seen, so none was used.

How sure a number is:

- **printed**: the maker or a shop states it.
- **scaled**: measured on the maker's own scale drawing, or on a straight-on photo, against a printed size. Good to about
  half a millimetre.
- **modelled**: put together from the others. Check it with a box in your hand.

All sizes are of **the hole in the foam**, in mm, measured down from the bottom. They have no room for glue in them: a CNC
operator adds that in the CAM program.

## The holes

| Box                                   | Outline of the hole                                                                 | Depth | Sure                                                                                                                                             |
| ------------------------------------- | ----------------------------------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| **FCS II**                            | Waisted: 110 long, 37.5 wide at both ends, 26.5 at the waist                        | 17    | Length and width printed [1]. Waist scaled [2]. Depth scaled: the plug is 16.5 below its flange [2] and sits 0.5 under the foam, printed [2]     |
| **FCS Fusion**                        | Waisted: 106 long, 48 wide, 28.5 at the waist                                       | 16    | Depth printed, 5/8 in [3]. Length: 43 shorter than a Futures box, printed [4]. The rest scaled [3]                                               |
| **FCS X-2** (and the first FCS plugs) | Two round holes, 28.6 across (1 1/8 in), 57.5 apart                                 | 15.9  | Depth printed, 5/8 in [5]. Diameter from shapers who fit them [6], an excerpt. Distance scaled on the Fusion plug, which takes the same fins [3] |
| **Futures 3/4 in**                    | Flange 149.2 x 31.75 with round ends, 2 deep; under it 130.2 x 12.7 with round ends | 19    | Flange and depth printed [7][8]. The rest scaled on photos [7]: see below                                                                        |
| **Futures 1/2 in**                    | The same                                                                            | 12.7  | The same                                                                                                                                         |
| **US long box, 10 1/2 in**            | 266.7 x 25.4, corners 3 round                                                       | 25.4  | Printed [9]. Corners scaled                                                                                                                      |
| **US long box, 8 1/2 in**             | 216 x 25.4, corners 3 round                                                         | 25.4  | Printed [9]. Corners scaled                                                                                                                      |
| **FCS long box, 10 in**               | 264 x 21, round ends                                                                | 27    | Printed [10]: 29 high, and the maker cuts 2 less than that [11]                                                                                  |
| **Futures 1-Shot, 10 3/4 in**         | Flange 301 x 40 with round ends, 2 deep; under it 282 x 21 with round ends          | 23    | Widths and depth printed [12]. Lengths scaled on a photo [13]: the 10 3/4 in is its slot                                                         |
| **Futures 1-Shot, 8 in**              | Flange 235 x 40, 2 deep; under it 216 x 21                                          | 23    | Flange printed [14]. The rest as above                                                                                                           |

**Why the Futures hole is two shapes with one centre line.** The maker's one-pass bit has a wide cutter for the flange and
a narrow one below it, and it goes to and fro once [8]. So both outlines are what a round cutter leaves on the same path:
149.2 less 31.75 is a path of 117.5, and 117.5 with a 12.7 cutter is 130.2. The body of the box measures 129.9 on the
photo. The 1-Shot fits the same way: 301 less 40, and 21 more, is 282, and its body measures 283 on the photo.

**The waisted outlines are arcs.** A quarter of one is an arc round the end (half the width as its radius), an arc for the
shoulder, and a hollow arc at the waist, each going into the next without a corner. With a shoulder radius of 45.75 the FCS
II plug is within 0.7 mm of the maker's drawing everywhere, line thickness included. The Fusion plug has no shoulder of
its own: two circles of 48, 58 apart, with a hollow arc of 24 between them.

## The slots, for the picture only

They are inside the box, so nothing is cut to them.

| Box                  | Slots                                                                                                           |
| -------------------- | --------------------------------------------------------------------------------------------------------------- |
| FCS II               | 45.5 x 6.5 in front and 34 x 6.5 behind, 18.5 between them; the front one starts 6 behind the front of the plug |
| Fusion, X-2          | 25.7 x 6.8 in the middle of each round part                                                                     |
| Futures              | 115.6 x 6.8, its back end 12 in front of the back of the flange                                                 |
| US, FCS long, 1-Shot | 9 wide, as long as the box less 13; the 1-Shot's is 273 (203)                                                   |

## The mouth is flat and the bottom is not

The app cuts every hole from a flat mouth: it lies on the bottom at the middle of the box, square to it there. The floor
of each step is flat too. Away from the middle, rocker, vee and concave take the bottom off that flat, so the depth
there is not the printed one.

Measured on 30 December 2026 on the six starting boards, round the outline of every step, with their usual fins (thruster,
quad, single and 2+1; FCS II and Futures; the US, FCS and 10 3/4 in long boxes). The most of any board and fin, mm:

| Hole and step                 | Depth of the step | Less depth, at most | More depth, at most |
| ----------------------------- | ----------------- | ------------------- | ------------------- |
| Futures flange (149.2 long)   | 2                 | 2.1                 | 1.5                 |
| Futures body, 1/2 in          | 12.7              | 1.1                 | 1.1                 |
| Futures body, 3/4 in          | 19                | 1.6                 | 0                   |
| FCS II                        | 17                | 1.6                 | 1.0                 |
| 1-Shot 10 3/4 in flange (301) | 2                 | 2.0                 | 0                   |
| 1-Shot 10 3/4 in body         | 23                | 1.8                 | 0                   |
| US 10 1/2 in box              | 25.4              | 1.6                 | 0                   |
| FCS 10 in box                 | 27                | 1.6                 | 0                   |

What it means:

- **A flange can run out at the ends of the box.** It does on the Shortboard, by under 0.1 mm: the quad's rear Futures
  boxes and the 10 3/4 in 1-Shot lose 2.1 and 2.0 mm of a 2 mm step. Over vee or concave it is up to 1.5 mm deeper than
  printed instead. Cut as drawn, the box's lip would sit proud or low there by as much, and is sanded or filled.
- **The bodies lose or gain up to 1.8 mm**, which leaves room enough: the box sits where its flange or its top puts it.
- A router with a template rides on the bottom and follows these curves; a CNC machine cutting this body does not.
  Floors that follow the bottom would cure it. That is not done: it is to be decided with a box in the hand.

## The boxes in 3D

A flat face in the mouth's outline lies on the finished bottom, a tenth of a millimetre proud so that it shows, with the
slots dark on it. It is for the eye only (`core/fin-marks.ts`): no export reads it.

## Channels under the boxes

Tried on 30 December 2026: the six starting boards with their own tails, every fin setup, every system, with no, four,
six and eight channels. Without channels the boxes warn as before. With them these usual sets lie across a box, and the
board says so. Where a system is named, only that one warns; otherwise every system with boxes does.

| Board      | Four                 | Six                                     | Eight                                             |
| ---------- | -------------------- | --------------------------------------- | ------------------------------------------------- |
| Shortboard | 5-fin; quad (Fusion) | 5-fin; quad                             | 5-fin; quad; keel twin                            |
| Mid length | 5-fin; quad (Fusion) | 5-fin; quad; keel twin (FCS II, Fusion) | 5-fin; quad; keel twin; thruster (FCS II, Fusion) |
| Longboard  | none                 | 5-fin (Fusion)                          | 5-fin; quad (FCS II, Fusion)                      |
| Groveler   | none                 | 5-fin (FCS II, Fusion)                  | 5-fin; quad                                       |
| Fish       | none                 | none                                    | 5-fin; quad (Fusion)                              |

The Mini Simmons warns with none. With other tails, eight channels also lie across the Groveler's rear boxes (every tail
but the diamond) and the Shortboard's side boxes (round, rounded pin and pin). The usual sets are left as they are.

## Where a box lies along its fin

The shaper's dot is the back of the fin's base. FCS draws its fins with their tabs and that dot at true size [15], and says
that a base up to 117 long has its back on the dot, and a longer one hangs over behind.

| Box        | Its middle, in front of the back of the base                        |
| ---------- | ------------------------------------------------------------------- |
| FCS II     | 68 (the back of the plug is 13 in front of the dot)                 |
| Fusion     | 63.5; the X-2 holes are 28.75 behind and in front of the same place |
| Futures    | 59.5 (modelled: the back of the fin near the back of the slot)      |
| Long boxes | The middle of the base: the fin slides                              |

With a base longer than 117 the box keeps its place to the **front** of the base: 117 behind the front takes the dot's part.

## Which box is taken

- **Futures:** 3/4 in for side fins, quad fronts and side bites; 1/2 in for a centre fin and quad rears [16]. A 1/2 in box
  also goes where the foam is thin.
- **FCS II:** the hole is the same for the centre and all side plugs. The lean is inside the plug: 0, 3, 5 and 9 degrees
  [2]. So every hole is cut square to the bottom.
- **A single fin or a noserider** takes a long box in every system but glass-on: the US 10 1/2 in box unless another is
  picked.

## Not in the app

- **The Futures canard and twinzer box:** no such fin is in the app. One shop prints "62 mm long" [16], and a photo of it
  does not fit that together with the other Futures boxes.
- **US 15 in and other lengths, Lokbox, 4WFS, Probox:** seldom fitted now.
- **FCS II plugs for soft boards**, which are bolted through.

## Sources

1. [Sanded, questions on the FCS II system](https://www.sanded.com.au/blogs/news/q-a-about-the-fcs2-fin-system)
2. [FCS II installation instructions](https://www.cfsnet.co.uk/content/downloads/FCSII_Installation_Instructions.pdf), pages 4, 5, 9, 11
3. [FCS Fusion installation manual](https://www.foamez.com/pdfs/Fusion_Manual_Final_Rev3.pdf)
4. [Surfsurfsurf, FCS Fusion plugs](https://www.surfsurfsurf.co.uk/surfboard-fin-boxes-and-leash-plugs/genuine-fcs-fusion-surfboard-plugs-set)
5. [Greenlight, how to install X-2 plugs](https://greenlightsurfsupply.com/pages/how-to-install-factory-and-fcs-x-2-fin-plugs). The first FCS manual, for plugs put in after glassing, has 19
6. [Swaylocks, X-2 drill size](https://www.swaylocks.com/forums/fcs-x-2-drill-bit-size)
7. [Cleanline, Futures ILT box](https://www.cleanlinesurf.com/products/futures-ilt-fin-box): 5 7/8 x 1 1/4 in, and its photos
8. [Futures one-pass installation](https://futuresfins.com.au/pages/ilt-one-pass-fin-box-installation-ver-1-0), and its PDF
9. Viral, [10 1/2 in](https://www.viral-surf.com/en/us-fin-boxes/153-105-white-us-box-for-single-fin-7071000090042.html) and [8 1/2 in](https://www.viral-surf.com/en/les-boitiers/152-85-white-us-box-for-single-fin-6439507757782.html): 26.6 to 26.7 and 21.6 cm by 2.5 by 2.5
10. [Surfsurfsurf, FCS 10 in box](https://www.surfsurfsurf.co.uk/surfboard-fin-boxes-and-leash-plugs/10-inch-longboard-surfboard-fin-box-fcs-strongbox): 264 x 21 x 29
11. [FCS long box installation guide](https://www.cfsnet.co.uk/content/downloads/FCS_LONGBOARD_INSTALL_GUIDE.pdf)
12. [Viral, Futures 10 3/4 in](https://www.viral-surf.com/en/les-boitiers/1306-1075-white-futures-us-box-for-single-fin-4156810112535.html): 2.1 wide, 4.0 with its flange, slot 0.9, 2.3 deep
13. [Futures, 1-Shot 10 3/4 in](https://futuresfins.com/products/10-75-black-1-shot-fin-box)
14. [Surf Corner, Futures 8 in](https://www.surfcornerstore.com/futures_custom_fin_longboard_shaper_8_2): 23.5 x 4, slot 20.2 x 0.9, an excerpt
15. [FCS II, where to put the dot for twins and keels](https://www.cfsnet.co.uk/content/downloads/FCSII_ROUTER_DOT_Keels_and_Twins_NEW.pdf), drawn at true size
16. [Surfsurfsurf, fin boxes](https://www.surfsurfsurf.co.uk/surfboard-fin-boxes-and-leash-plugs)
