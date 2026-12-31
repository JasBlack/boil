// The style list and how the shared controls change a style before it is drawn.
import { GRAIN } from '../engine/look_grain.js'; import { OILP_A, OILP_B, OILP_C, OILP_D } from '../engine/look_oilpastel.js'; import { CLAY_A, CLAY_B, CLAY_C, CLAY_D, CLAY_E } from '../engine/look_clay.js'; import { CLAY_F } from '../engine/look_clayset.js'; import * as DRY from '../engine/styles_dry.js'; import * as WET from '../engine/styles_wet.js';
import { TORN_A, TORN_B, TORN_C, TORN_D } from '../engine/look_torn.js'; import { GLASS } from '../engine/look_glass.js'; import { PAPERCUT, PAPERPRINT } from '../engine/look_paper.js'; import { STITCH_SILK } from '../engine/look_stitch.js'; import { FELT } from '../engine/look_felt.js'; import { GOUACHE_DRY } from '../engine/look_gouache.js'; import { MARKER_RENDER } from '../engine/look_marker.js';
import { PENCIL_SOFT } from '../engine/look_pencil.js'; import { CPENCIL_BOOK } from '../engine/look_cpencil.js'; import { INK_SUMI, INK_DRY } from '../engine/look_ink.js';
// one file per look; look_form, look_matter, look_printkit, look_things and look_cloth are shared by three looks each
import { SAND } from '../engine/look_sand.js'; import { BLEACH } from '../engine/look_bleach.js'; import { BALLROOM } from '../engine/look_ballroom.js'; import { ONEBIT } from '../engine/look_onebit.js'; import { SCRATCH } from '../engine/look_scratch.js'; import { RUGLOOK } from '../engine/look_rug.js'; import { BUSSEAT } from '../engine/look_busseat.js'; import { BORO } from '../engine/look_boro.js';
import { THEATRE } from '../engine/look_theatre.js'; import { TRUCK } from '../engine/look_truck.js'; import { WAX } from '../engine/look_wax.js'; import { EGGSHELL } from '../engine/look_eggshell.js'; import { PETALS } from '../engine/look_petals.js'; import { LIQUID } from '../engine/look_liquid.js'; import { LICHEN } from '../engine/look_lichen.js'; import { FOG } from '../engine/look_fog.js';
import { CHALK } from '../engine/look_chalk.js'; import { BALLPOINT } from '../engine/look_ballpoint.js'; import { MATCHBOX } from '../engine/look_matchbox.js'; import { COLDWAR } from '../engine/look_coldwar.js'; import { BLACKLIGHT } from '../engine/look_blacklight.js'; import { MOIRE } from '../engine/look_moire.js'; import { BANKNOTE } from '../engine/look_banknote.js';
import { PLOTTER } from '../engine/look_plotter.js'; import { FAX } from '../engine/look_fax.js'; import { NEON } from '../engine/look_neon.js'; import { KNIT } from '../engine/look_knit.js'; import { MOSAIC } from '../engine/look_mosaic.js'; import { MATCHES } from '../engine/look_matches.js'; import { PETRI } from '../engine/look_petri.js';
import { BLEED_A, BLEED_B, BLEED_C } from '../engine/look_inkbleed.js'; import { SPRAY_A, SPRAY_B, SPRAY_C } from '../engine/look_spray.js'; import { PHOTO_A, PHOTO_B, PHOTO_C, PHOTO_D } from '../engine/look_photoprint.js'; import { PUPPET } from '../engine/look_puppet.js'; import { CARDBOARD } from '../engine/look_cardboard.js'; import { HOSE } from '../engine/look_hose.js';
// hold: how many drawings keep their colours when the look is chosen (25 = always). face: this look can draw a face in two ways, and starts with this one ('photo' from the picture, 'drawn' simple features). A fourth item lists the versions of a look, [key, name, style]; the first is the one it starts with
// the grid is three wide (five on a phone) and every row is a family
export const STYLES = [
  ['none', 'Plain video', null], ['pastel', 'Oil pastel', { ...OILP_B, hold: 12 }, [['dark', 'dark paper', OILP_B], ['wax', 'waxy', OILP_A], ['rub', 'rubbed', OILP_C], ['loose', 'loose', OILP_D]]], ['cpencil', 'Coloured pencil', { ...CPENCIL_BOOK, hold: 12, face: 'photo' }],
  ['pencil', 'Soft pencil', { ...PENCIL_SOFT, face: 'photo' }], ['charcoal', 'Charcoal', DRY.CHARCOAL], ['chalk', 'Chalk', { ...CHALK, hold: 25 }],
  ['ballpoint', 'Ballpoint', { ...BALLPOINT, hold: 25 }], ['marker', 'Marker', { ...MARKER_RENDER, hold: 12 }], ['gouache', 'Gouache', { ...GOUACHE_DRY, hold: 12 }],
  ['watercolour', 'Watercolour', { ...WET.WATERCOLOUR, hold: 12 }], ['ink', 'Sumi wash', { ...INK_SUMI, face: 'photo' }], ['drybrush', 'Dry brush', { ...INK_DRY, face: 'drawn' }],
  ['print', 'Riso print', { ...WET.PRINT, hold: 25 }], ['lino', 'Lino print', { ...WET.LINO, hold: 25 }], ['grain', 'Grain print', { ...GRAIN, hold: 25 }],
  ['matchbox', 'Matchbox', { ...MATCHBOX, hold: 25 }], ['coldwar', 'Cold war poster', { ...COLDWAR, hold: 25 }], ['blacklight', 'Blacklight', { ...BLACKLIGHT, hold: 25 }],
  ['ballroom', 'Ballroom', { ...BALLROOM, hold: 25 }], ['moire', 'Moire', { ...MOIRE, hold: 25 }], ['banknote', 'Banknote', { ...BANKNOTE, hold: 25 }],
  ['plotter', 'Pen plotter', { ...PLOTTER, hold: 25 }], ['onebit', 'Early computer', { ...ONEBIT, hold: 25 }], ['fax', 'Thermal fax', { ...FAX, hold: 25 }],
  ['scratch', 'Scratched film', { ...SCRATCH, hold: 25 }], ['neon', 'Neon', { ...NEON, hold: 25 }], ['liquid', 'Liquid light', { ...LIQUID, hold: 25 }],
  ['cutout', 'Cut paper', { ...PAPERCUT, hold: 25 }], ['torn', 'Torn paper', { ...TORN_A, hold: 25 }, [['sugar', 'sugar paper', TORN_A], ['painted', 'watercolour', TORN_D], ['poster', 'posters', TORN_B], ['tissue', 'tissue', TORN_C]]], ['magazine', 'Magazine', { ...PAPERPRINT, hold: 25 }],
  ['clay', 'Claymation', { ...CLAY_F, hold: 25 }, [['set', 'film set', CLAY_F], ['rolled', 'rolled', CLAY_C], ['puppet', 'puppets', CLAY_A], ['pressed', 'pressed', CLAY_B], ['glossy', 'glossy', CLAY_D], ['smeared', 'smeared', CLAY_E]]], ['stitch', 'Stitched', { ...STITCH_SILK, hold: 25 }], ['felt', 'Felt', { ...FELT, hold: 25 }],
  ['knit', 'Knitted wool', { ...KNIT, hold: 25 }], ['rug', 'Nomad rug', { ...RUGLOOK, hold: 25 }], ['busseat', 'Bus seat', { ...BUSSEAT, hold: 25 }],
  ['boro', 'Boro rags', { ...BORO, hold: 25 }], ['truck', 'Truck art', { ...TRUCK, hold: 25 }], ['theatre', 'Toy theatre', { ...THEATRE, hold: 25 }],
  ['mosaic', 'Mosaic', { ...MOSAIC, hold: 25 }], ['glass', 'Stained glass', { ...GLASS, hold: 25 }], ['matches', 'Matchsticks', { ...MATCHES, hold: 25 }],
  ['eggshell', 'Eggshell', { ...EGGSHELL, hold: 25 }], ['waxcut', 'Sliced wax', { ...WAX, hold: 25 }], ['petals', 'Petals', { ...PETALS, hold: 25 }],
  ['petri', 'Petri', { ...PETRI, hold: 25 }], ['lichen', 'Lichen', { ...LICHEN, hold: 25 }], ['fog', 'Fogged window', { ...FOG, hold: 25 }],
  ['bleach', 'Bleach', { ...BLEACH, hold: 25 }], ['sand', 'Sand', { ...SAND, hold: 25 }],
  ['inkbleed', 'Ink bleed', { ...BLEED_A, hold: 25 }, [['soaked', 'soaked', BLEED_A], ['stamped', 'stamped', BLEED_B], ['one', 'one ink', BLEED_C]]],
  ['spray', 'Spray paint', { ...SPRAY_A, hold: 25 }, [['piece', 'piece', SPRAY_A], ['stencil', 'stencil', SPRAY_B], ['mist', 'mist', SPRAY_C]]],
  ['photoprint', 'Printed photo', { ...PHOTO_A, hold: 25 }, [['comic', 'comic', PHOTO_A], ['magazine', 'magazine', PHOTO_B], ['photocopy', 'photocopy', PHOTO_C], ['poster', 'poster', PHOTO_D]]],
  ['puppet', 'Felt puppet', { ...PUPPET, hold: 25 }],
  ['cardboard', 'Cardboard', { ...CARDBOARD, hold: 25 }],
  ['hose', 'Rubber hose', { ...HOSE, hold: 25, face: 'photo' }],
].map(([id, name, style, kinds]) => ({ id, name, style, kinds: kinds?.map(([key, title, s]) => ({ key, title, style: { ...s, hold: style.hold } })) }));
export const PALETTES = [
  ['Free', null], ['Night city', ['ink', 'plum', 'navy', 'deepsea', 'teal', 'orange', 'amber', 'yellow', 'coral', 'straw']], ['Summer', ['ink', 'teal', 'sea', 'mint', 'sky', 'coral', 'orange', 'yellow', 'cream', 'paper']], ['Kiss', ['ink', 'plum', 'navy', 'maroon', 'red', 'coral', 'orange', 'amber', 'mint', 'sea', 'cream']],
  ['Forest', ['ink', 'forest', 'deepsea', 'teal', 'lime', 'brown', 'tan', 'amber', 'straw', 'cream']], ['Two inks', ['ink', 'navy', 'red', 'coral', 'cream', 'paper']], ['Blue hour', ['ink', 'navy', 'blue', 'peri', 'sky', 'violet', 'pink', 'peach', 'cream']],
];
/** What the size slider changes in each look, as its label. The drawing code gets it as markScale (and uBig in shaders), 1 = as the look was made. */
export const SIZES = {
  pastel: 'stick width', cpencil: 'pencil width', pencil: 'pencil width', charcoal: 'charcoal width', chalk: 'chalk width', ballpoint: 'pen width', marker: 'nib width', gouache: 'brush width', watercolour: 'brush width', ink: 'brush width', drybrush: 'brush width',
  print: 'dot size', lino: 'gouge width', grain: 'grain size', matchbox: 'dot size', coldwar: 'cut width', blacklight: 'line width', ballroom: 'ring width', moire: 'line spacing', banknote: 'line spacing', plotter: 'line spacing', onebit: 'pixel size', fax: 'dot size', scratch: 'scratch width', neon: 'tube width', liquid: 'bubble size',
  cutout: 'piece size', torn: 'piece size', magazine: 'piece size', clay: 'lump size', stitch: 'stitch size', felt: 'fibre size', knit: 'stitch size', rug: 'knot size', busseat: 'pattern size', boro: 'patch size', truck: 'pattern size', theatre: 'relief size', mosaic: 'tile size', glass: 'pane size', matches: 'match size', eggshell: 'shell size', waxcut: 'layer width', petals: 'petal size', petri: 'colony size', lichen: 'patch size', fog: 'drop size', bleach: 'brush width', sand: 'grain size', inkbleed: 'bleed', hose: 'line width', cardboard: 'board thickness', puppet: 'stitch size', spray: 'cap width', photoprint: 'dot size',
};
/** The slider runs from -1 (half) through 0 (as made) to 1 (three times). */
export const sizeAt = (x) => x < 0 ? 2 ** x : 3 ** x;
export const CONTROLS = [
  { id: 'dps', name: 'drawings a second', min: 4, max: 24, step: 1, value: 12 }, { id: 'shuffle', name: 'colour change', min: 0, max: 1, step: .05, value: 1, pct: 1 }, { id: 'vivid', name: 'vividness', min: 0, max: 1, step: .05, value: 0, pct: 1 }, { id: 'hold', name: 'hold colours', min: 1, max: 25, step: 1, value: 1, show: (v) => v > 24 ? 'always' : v < 2 ? 'off' : `${v} dr.` },
  { id: 'reshape', name: 'reshape', min: 0, max: 1, step: .05, value: .3, pct: 1 }, { id: 'wobble', name: 'wobble', min: 0, max: 2.5, step: .1, value: 1 }, { id: 'line', name: 'outlines', min: 0, max: 2, step: .1, value: 1 }, { id: 'detail', name: 'detail', min: 0, max: 1, step: .05, value: .5, pct: 1 }, { id: 'mark', name: 'mark size', min: .5, max: 3, step: .05, value: 1 },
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
