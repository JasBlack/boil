# Boil

Part of the JAS.BLACK tool family. Static site, no build step, ES modules. Pushing to `main` puts it live at boil.jas.black (GitHub Pages).

- `css/family.css` is a copy of Mosh's (Fault's stylesheet). Change it only when the family changes. Boil's own rules go in `css/boil.css`.
- `js/family-eye.js` is the family eye menu; only `SLUG` differs.
- Layout, header, console tabs, playback row and phone sheet follow Mosh. Labels are lowercase. No emoji, no em dashes, no numbered steps.
- The green ring on a selected key is 1.5px and even on all four sides, with no ledge shadow. Keys with a green LED (console tabs) get no ring. Red is for rendering only.
- Every setting carries `_reset`; a right-click walks up from the target and calls it. New ones made with `slider`, `seg`, `choice` or `toggle` get it by themselves.
- Two region finders with the same messages: `js/seg-worker.js` (full) and `js/live-worker.js` (live preview). Stills and renders only ever use the full one.
- `media/looks.webp` is one square per look, in the order of `STYLES`. Add a square when a look is added.
- The Content-Security-Policy in `index.html` (and `serve.py`) allows jas.black and Kit for the sign-up and nothing else. Keep it that way.
- Footer keys must match the real shortcuts. Bump the version in `index.html` (`.brand-ver` and every `?v=`) together.
