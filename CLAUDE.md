# Boil

Part of the JAS.BLACK tool family. Static site, no build step, ES modules. Pushing to `main` puts it live at boil.jas.black (GitHub Pages).

- `css/family.css` is a copy of Mosh's (Fault's stylesheet). Change it only when the family changes. Boil's own rules go in `css/boil.css`.
- `js/family-eye.js` is the family eye menu; only `SLUG` differs.
- Layout, header, console tabs, playback row and phone sheet follow Mosh. Labels are lowercase. No emoji, no em dashes, no numbered steps.
- The green ring on a selected key is 1.5px and even on all four sides, with no ledge shadow. Keys with a green LED (console tabs) get no ring. Red is for rendering only.
- Every setting carries `_reset`; a right-click walks up from the target and calls it. New ones made with `slider`, `seg`, `choice` or `toggle` get it by themselves.
- Two region finders with the same messages: `js/seg-worker.js` (full) and `js/live-worker.js` (live preview). Stills and renders only ever use the full one.
- Selections: `js/selection.js` (tools, layers, panel), `engine/select.js` (mask shaders), `js/track.js` (smart select), `js/motion.js` (what moves, painted areas that follow). `sel.showing` puts the plain video with the selection in green on the stage in place of the drawing; `sel.quiet` keeps that out of renders and saved pictures.
- `js/legs.js` runs after both finders: under the top, what looks like the person's face colour is leg, the rest is shorts. It acts only when there is a clean hem line. Check it on a clip with bare legs and on one with beige clothes when you change it.
- Looks must hold together from drawing to drawing: check six drawings in a row, with colours held. `hold` in `STYLES` sets how long a look keeps its colours when it is chosen.
- `engine/patches.js`: in illustrations and animation every flat colour is a piece of its own, known by its colour from drawing to drawing. Photographs score below the limit and keep the pieces of the region finder; measure both kinds when you change it. Film with flat, posterised skin scores in between: `filmed()` keeps it a photograph, or a face is split into a light and a dark piece and flips between drawings.
- Faces come from the picture, never from a pattern. `engine/features.js` measures how dark and how colourful each spot is next to the skin round it, and `engine.js` puts an eye, brow, lip or tooth only where the photo has one. Paper, marker and gouache use no face points for drawing at all. The line looks (pencil, coloured pencil, ink, dry brush) still draw eyes along the face points. Check faces from the side and in half shade when you change this.
- `engine/news.js` is the newspaper of the magazine look, one page in real type about Jas Black. To change what it says, edit the text at the top. Facts there have to match jas.black.
- Shaders: Macs answer `atan(0,0)`, `normalize(vec2(0))`, `pow` of a negative and `smoothstep` with equal edges with 'not a number', and one such pixel spreads as black blots. Use `at2(y, x)` from `glsl.js`.
- A still picture is a `Clip` with one frame and a length. It is read once; `uSway` in the WARP shader moves picture, labels and mask together, and comes back to the start of the loop.
- A frame needs at most two looks: `compose` gets a `look` for the whole and one for each side of the selection.
- `media/looks.webp` is one square per look, in the order of `STYLES`. Add a square when a look is added.
- The Content-Security-Policy in `index.html` (and `serve.py`) allows jas.black and Kit for the sign-up and nothing else. Keep it that way.
- Footer keys must match the real shortcuts. Bump the version in `index.html` (`.brand-ver` and every `?v=`) together.

Big files (models, engines, the demo) are fetched with `bytes()` in `js/download.js`, never with a plain `fetch`: it resumes after a drop and keeps the file in Cache Storage. Raise `STORE` there when a file is replaced under the same name. If the fine region finder does not load, `goCoarse` in `js/app.js` lets the quick one do the work.
