// The style list and how the shared controls change a style before it is drawn.
import { GRAIN } from '../engine/look_grain.js'; import { OILP_A, OILP_B, OILP_C, OILP_D } from '../engine/look_oilpastel.js'; import { CLAY_A, CLAY_B, CLAY_C, CLAY_D } from '../engine/look_clay.js'; import * as DRY from '../engine/styles_dry.js'; import * as WET from '../engine/styles_wet.js';
import { TORN_A, TORN_B, TORN_C } from '../engine/look_torn.js'; import { GLASS } from '../engine/look_glass.js'; import { PAPERCUT, PAPERPRINT } from '../engine/look_paper.js'; import { STITCH_SILK } from '../engine/look_stitch.js'; import { FELT } from '../engine/look_felt.js'; import { GOUACHE_DRY } from '../engine/look_gouache.js'; import { MARKER_RENDER } from '../engine/look_marker.js';
import { PENCIL_SOFT } from '../engine/look_pencil.js'; import { CPENCIL_BOOK } from '../engine/look_cpencil.js'; import { INK_SUMI, INK_DRY } from '../engine/look_ink.js';
// hold: how many drawings keep their colours when the look is chosen (25 = always). face: this look can draw a face in two ways, and starts with this one ('photo' from the picture, 'drawn' simple features). A fourth item lists the versions of a look, [key, name, style]; the first is the one it starts with
export const STYLES = [
  ['none', 'Plain video', null], ['pastel', 'Oil pastel', { ...OILP_A, hold: 12 }, [['wax', 'waxy', OILP_A], ['dark', 'dark paper', OILP_B], ['rub', 'rubbed', OILP_C], ['loose', 'loose', OILP_D]]], ['cpencil', 'Coloured pencil', { ...CPENCIL_BOOK, hold: 12, face: 'photo' }],
  ['pencil', 'Soft pencil', { ...PENCIL_SOFT, face: 'photo' }], ['charcoal', 'Charcoal', DRY.CHARCOAL], ['marker', 'Marker', { ...MARKER_RENDER, hold: 12 }],
  ['gouache', 'Gouache', { ...GOUACHE_DRY, hold: 12 }], ['watercolour', 'Watercolour', { ...WET.WATERCOLOUR, hold: 12 }], ['ink', 'Sumi wash', { ...INK_SUMI, face: 'photo' }],
  ['drybrush', 'Dry brush', { ...INK_DRY, face: 'drawn' }], ['print', 'Riso print', { ...WET.PRINT, hold: 25 }], ['lino', 'Lino print', { ...WET.LINO, hold: 25 }], ['grain', 'Grain print', { ...GRAIN, hold: 25 }],
  ['cutout', 'Cut paper', { ...PAPERCUT, hold: 25 }], ['torn', 'Torn paper', { ...TORN_B, hold: 25 }, [['poster', 'posters', TORN_B], ['sugar', 'sugar paper', TORN_A], ['tissue', 'tissue', TORN_C]]], ['magazine', 'Magazine', { ...PAPERPRINT, hold: 25 }],
  ['clay', 'Claymation', { ...CLAY_C, hold: 25 }, [['rolled', 'rolled', CLAY_C], ['puppet', 'puppets', CLAY_A], ['pressed', 'pressed', CLAY_B], ['glossy', 'glossy', CLAY_D]]], ['stitch', 'Stitched', { ...STITCH_SILK, hold: 25 }], ['felt', 'Felt', { ...FELT, hold: 25 }],
].map(([id, name, style, kinds]) => ({ id, name, style, kinds: kinds?.map(([key, title, s]) => ({ key, title, style: { ...s, hold: style.hold } })) }));
export const PALETTES = [
  ['Free', null], ['Night city', ['ink', 'plum', 'navy', 'deepsea', 'teal', 'orange', 'amber', 'yellow', 'coral', 'straw']], ['Summer', ['ink', 'teal', 'sea', 'mint', 'sky', 'coral', 'orange', 'yellow', 'cream', 'paper']], ['Kiss', ['ink', 'plum', 'navy', 'maroon', 'red', 'coral', 'orange', 'amber', 'mint', 'sea', 'cream']],
  ['Forest', ['ink', 'forest', 'deepsea', 'teal', 'lime', 'brown', 'tan', 'amber', 'straw', 'cream']], ['Two inks', ['ink', 'navy', 'red', 'coral', 'cream', 'paper']], ['Blue hour', ['ink', 'navy', 'blue', 'peri', 'sky', 'violet', 'pink', 'peach', 'cream']],
];
export const CONTROLS = [
  { id: 'dps', name: 'drawings a second', min: 4, max: 24, step: 1, value: 12 }, { id: 'shuffle', name: 'colour change', min: 0, max: 1, step: .05, value: 1, pct: 1 }, { id: 'vivid', name: 'vividness', min: 0, max: 1, step: .05, value: 0, pct: 1 }, { id: 'hold', name: 'hold colours', min: 1, max: 25, step: 1, value: 1, show: (v) => v > 24 ? 'always' : v < 2 ? 'off' : `${v} dr.` },
  { id: 'reshape', name: 'reshape', min: 0, max: 1, step: .05, value: .3, pct: 1 }, { id: 'wobble', name: 'wobble', min: 0, max: 2.5, step: .1, value: 1 }, { id: 'line', name: 'outlines', min: 0, max: 2, step: .1, value: 1 }, { id: 'detail', name: 'detail', min: 0, max: 1, step: .05, value: .5, pct: 1 }, { id: 'mark', name: 'mark size', min: .6, max: 2, step: .1, value: 1 },
];
export function tune(style, v) {
  // detail: -1 a few big plain shapes, 0 as the look was made, 1 every fold and small line. fine: how small a step in brightness still gets a shape or a line of its own
  const k = ((v.detail ?? .5) - .5) * 2, p = (a) => 2 ** (-k * a);
  const s = { ...style, fine: p(1.15), simplify: (style.simplify ?? .8) * p(1.2), lineEps: (style.lineEps ?? .015) * p(1), dogSigma: (style.dogSigma ?? 1.5) * p(.45), tidy: style.tidy?.map((r) => r * p(1)), toneSoft: (style.toneSoft ?? 3.4) * p(1), toneFace: (style.toneFace ?? 1.6) * p(.8), lineGain: (style.lineGain ?? 0) * v.line * (1 + .3 * k), border: Math.min(1.2, (style.border ?? 0) * (.25 + .75 * v.line)), markScale: v.mark, lineScale: v.line };
  if (s.layers) s.layers = s.layers.filter((y) => y.mode !== 2 || v.line > .05).map((y) => ({ ...y, cell: y.cell * (y.mode === 2 ? 1 : v.mark), len: y.len * v.mark, wid: y.wid * (y.mode === 2 ? .7 + .3 * v.line * v.mark : v.mark) }));
  return s;
}
/** Slightly enlarge or shrink heads, hands, clothes and objects: [x, y, radius, strength, shift x, shift y] per part. The size is steady with a little boil, the shift is new in every drawing. */
export function bumps(parts, amount, seed, w, h, wobble = 0) {
  if (!amount && !wobble) return []; const rnd = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); }, S = Math.min(w, h) / 720;
  return parts.filter((p) => p.area > .0025 && p.area < .3).sort((a, b) => b.weight * b.area - a.weight * a.area).slice(0, 10).map((p, i) => { const slow = rnd(p.key, 3) * 2 - .75, boil = (rnd(p.key + i, seed) * 2 - 1) * .35; return [p.x, p.y, Math.max(26 * S, Math.sqrt(p.area * w * h) * .72), Math.max(-.3, Math.min(.42, (slow + boil) * .34 * amount)), (rnd(p.key + 11, seed + .37) * 2 - 1) * 2.6 * wobble * S, (rnd(p.key + 23, seed + .71) * 2 - 1) * 2.6 * wobble * S]; });
}
