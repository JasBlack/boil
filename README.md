# Boil

Live at https://boil.jas.black

Named after line boil, the wobble animators get when every frame is drawn again.

A browser tool that redraws video by hand-made styles, cuts people out and fills them, and finds match cuts.
Everything runs on your computer. No video is uploaded. The page may contact one thing only: the updates sign-up in the eye menu
(jas.black and Kit), and only when somebody fills it in. The browser blocks everything else, which also stops the usage statistics
that Google's MediaPipe library would otherwise send.

## Start it

macOS: double-click `start.command`. The first time, right-click it and choose Open.

Any system with Python 3:

```bash
python3 serve.py --isolate
```

Then open `http://localhost:8765/`. Opening `index.html` straight from the disk does not work.
Use a recent Chrome or Edge. The drawing runs on the graphics chip through WebGL2.

## Using it

Drop in videos or pictures, or press **demo**. Pick one of 52 **looks** on the left, or plain video; the small pictures are your own frame in every look. Tune it in the console on the right.
Right-click any setting to put it back. The settings are remembered.

**live / full**, next to the play key. Live plays straight away: a small, rough version from a faster region finder that makes itself smaller
until it keeps up. Full reads every drawing first, then plays the finished picture. When paused, the picture sharpens by itself.

**draft / normal / best**, in the output box, sets how carefully every drawing is read, for the paused picture and for what you save. Draft uses the
fast region finder at a larger size. Normal reads a smaller picture and looks closely at two people. Best reads the full picture and up to four people.
Several drawings are read at the same time, each in its own worker. `threads.js` is a small service worker that adds the two headers a page needs
to use all processor threads; it stores nothing. Add `?plain` to the address to go without it, `?workers=2` to set the number of workers.

| Console tab | What is in it |
|---|---|
| draw | drawings a second (12 is the classic look, 8 is choppier), how a face is drawn (from the video or simple, for the four looks that can do both), the version of oil pastel, torn paper, claymation, ink bleed, spray paint and printed photo, detail, wobble, outlines, size (named after what it changes in each look), reshape |
| colour | new colours or video colours; with new colours: colour change, hold colours, deal new colours, the crayon boxes, and the inks of the looks that have their own |
| cut out | select people, or anything else: click a thing and it is followed through the clip, pick a colour, find faces, hair, clothes, sky or buildings, select by brightness or movement, paint or draw. Selections are layers that add, take away or overlap; drag them to change the order. Fill them with TV static, ink, patterns or your own clips and photos, replace what is behind them, and choose how the edge is cut: clean, torn, scissors, sticker or stamp |
| match | compares two or more clips for shape, pose, movement or layout, lines both pictures up at the cut, chains the best into one video |

**render video** makes an MP4 in the shape you choose, with the sound of the clips where the browser can write it. **save picture** keeps one drawing as a PNG.

Keys: space play, left and right step, L live or full, B bypass, C new or video colours, D deal colours, P picture, R render, F full screen.

A **picture** becomes a loop: set how many seconds it lasts and how much it moves. It ends where it begins, so it repeats without a jump.

A **video** starts with its first 12 seconds. Press it under the source to use another part, up to 5 minutes (2 on a phone). Every second is 12 drawings, so a long clip takes long to render: try the look on a few seconds first.

Two looks can share one video: select a person, a colour or anything else, then give the selection or what is behind it a look of its own.

**Size** in the draw tab makes a look finer or bolder: brush width in gouache, tiles in mosaic, stitches in wool, dots in a print. Every look remembers its own.

The paper under the marks is a fresh sheet for every drawing, so it never lies in quite the same place.

Every look remembers its own **hold colours**. Riso and lino keep one set of inks for the whole clip; turn it down for colours that change.

Every look fills the whole picture: no borders, sheet edges or frames.

More than half of the looks have **inks of their own**, from grain print and ballpoint to neon, matchbox and petri. They are set in the colour tab, one by one or from a ready set. Grain print and petals are saved with a higher bitrate, because fine grain turns to mush without it.

Some looks move by themselves, slowly: the rings of ballroom travel outward, oil drifts in liquid light, drops run down the fogged window, the two screens of moire slide. In the loop of a picture they end where they began.

The picture takes the shape of the first clip. Clips of another shape are cropped to fill it; **use its shape** in the source panel turns that round.

## How it works

1. A small network divides each frame into pieces: hair, face, clothes, sky, road, objects. Another finds the points of each face.
2. Each piece gets one pigment from a small box of colours picked for that drawing, plus a shadow and a light partner.
3. The style draws the pieces with thousands of separate marks that follow the form, then adds paper, wax, water or clay.

The networks only recognise things. No picture is generated by AI: every mark is drawn by the code in `engine/`.

## Folders

`engine/` drawing code: `styles_dry.js` and `styles_wet.js` hold the older looks, `look_*.js` the newer ones, one file each (`look_tone.js` and `look_see.js` read light and dark for the ink and pencil looks; `look_plan.js`, `look_draw.js`, `look_stitch.js`, `look_tools.js`, `look_form.js`, `look_matter.js`, `look_printkit.js`, `look_things.js` and `look_cloth.js` are also shared helpers). `js/` the app. `css/family.css` is the family stylesheet (the one Mosh and Fault use), `css/boil.css` what Boil adds. `models/` and `vendor/` third-party files, listed in `LICENCES.md`.
