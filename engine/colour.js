// Colour casting: every region of a drawing is given a poster pigment, re-dealt for each drawing.
// Pigments were read off the three reference reels (median-filtered, k-means), then named by hand.
export const PIG = {
  ink: '#2b2329', plum: '#3a2c3a', navy: '#25305a', deepsea: '#1f4a5c', forest: '#234f3f', brown: '#5a3529', maroon: '#7a2f2c',
  blue: '#3b62a4', teal: '#25877a', sea: '#5fb3a4', mint: '#8fcfa9', lime: '#a9c96a', peri: '#7f9bd4', sky: '#52b0cf', violet: '#6b4a86',
  brick: '#b0412f', red: '#dc4c3a', coral: '#ee7350', orange: '#f28c38', amber: '#f6ad3f', yellow: '#f5cd4c', tan: '#c98a55', peach: '#f3b98a',
  pink: '#ec9aa0', straw: '#f2dc93', cream: '#f6e4bb', paper: '#f7ead0', grey: '#8d8a88', white: '#f8f1df',
};
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export const lin = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
export function lab(rgb) {
  const [r, g, b] = rgb.map(lin); const f = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  const x = f((.4124 * r + .3576 * g + .1805 * b) / .95047), y = f(.2126 * r + .7152 * g + .0722 * b), z = f((.0193 * r + .1192 * g + .9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
export const PRGB = Object.fromEntries(Object.entries(PIG).map(([k, v]) => [k, hex(v)]));
export const PLAB = Object.fromEntries(Object.entries(PRGB).map(([k, v]) => [k, lab(v)]));

// shadow / deep / light partner of each pigment: darker AND shifted in hue, as in the references
const SH = {
  ink: ['ink', 'navy'], plum: ['ink', 'violet'], navy: ['ink', 'blue'], deepsea: ['ink', 'teal'], forest: ['ink', 'teal'], brown: ['ink', 'brick'], maroon: ['plum', 'red'],
  blue: ['navy', 'peri'], teal: ['deepsea', 'sea'], sea: ['teal', 'mint'], mint: ['sea', 'cream'], lime: ['forest', 'straw'], peri: ['blue', 'white'], sky: ['blue', 'mint'], violet: ['plum', 'peri'],
  brick: ['maroon', 'coral'], red: ['maroon', 'coral'], coral: ['brick', 'peach'], orange: ['brick', 'amber'], amber: ['orange', 'straw'], yellow: ['orange', 'cream'], tan: ['brown', 'peach'], peach: ['coral', 'cream'],
  pink: ['red', 'cream'], straw: ['amber', 'paper'], cream: ['peach', 'white'], paper: ['tan', 'white'], grey: ['plum', 'paper'], white: ['peri', 'white'],
};
// what each kind of thing is usually given (weights); anything else is chosen by value
const CAST = {
  skin: { orange: 5, coral: 4, amber: 4, tan: 3, red: 2.4, yellow: 2.4, peach: 2.5, brown: 2, brick: 2, pink: .8 },
  hair: { ink: 8, plum: 4, navy: 3, brown: 2, deepsea: 1.2, maroon: .8, brick: .5 },
  sky: { teal: 3, sea: 3, mint: 3, sky: 3, navy: 2, peri: 2, blue: 2, cream: 1.8, yellow: 1, lime: .8, peach: .8 },
  ground: { cream: 4, straw: 3, yellow: 2, amber: 2.4, orange: 2, peach: 2, coral: 1, mint: 1, paper: 3, tan: 1.4, peri: .6 },
  veg: { teal: 3, forest: 3, sea: 2, lime: 2, mint: 1.4, deepsea: 2, blue: 1, yellow: .8 },
  building: { ink: 1.6, plum: 2, navy: 2.2, brown: 1, blue: 1.6, amber: 1.4, orange: 1.6, straw: 1.8, peri: 1.4, teal: 1.4, cream: 1.8, violet: .9, tan: 1.2, brick: 1, coral: 1 },
  cloth: { navy: 2.2, forest: 2.2, teal: 2, blue: 2, red: 2, coral: 1.6, yellow: 1.7, cream: 1.8, white: 1.5, peri: 1.8, ink: 1.8, plum: 1.4, mint: 1.3, amber: 1.2, maroon: 1.2, violet: .9, pink: .8, orange: 1.2 },
  thing: { teal: 2, yellow: 1.8, red: 1.7, navy: 2, forest: 1.6, orange: 1.7, cream: 1.8, blue: 1.6, ink: 1.4, peri: 1.2, mint: 1.4, coral: 1.2, straw: 1.4, brown: 1, violet: .7, sky: 1 },
};
export const GROUP = {
  face: 'skin', arm: 'skin', leg: 'skin', skin: 'skin', hand: 'skin', hair: 'hair', sky: 'sky', ground: 'ground', road: 'ground', floor: 'ground', water: 'sky', veg: 'veg', vegetation: 'veg',
  building: 'building', wall: 'building', top: 'cloth', skirt: 'cloth', pants: 'cloth', dress: 'cloth', scarf: 'cloth', hat: 'cloth', shoe: 'cloth', belt: 'cloth', bag: 'cloth', clothes: 'cloth',
};
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

/* regions: [{id, kind, area, L (0..100 mean), lab, adj:{id:length}}]; opts: seed, shuffle 0..1 (0 = near the photo), palette: optional list of pigment names,
   follow: people keep one skin per drawing. Returns Map id -> {base, shadow, deep, light, accent} as [r,g,b]. */
export function cast(regions, opts = {}) {
  const R = rng((opts.seed ?? 1) * 7919 + 13), sh = opts.shuffle ?? 1, allow = opts.palette ? new Set(opts.palette) : null;
  // a drawing uses a limited box of crayons, spread from dark to light, so every sheet has its own scheme
  const names = Object.keys(PIG).filter(k => k !== 'grey' && (!allow || allow.has(k))), box = new Set();
  const take = (list, n) => { const l = list.filter(k => names.includes(k) && !box.has(k)); while (n-- > 0 && l.length) box.add(l.splice(Math.floor(R() * l.length), 1)[0]); };
  if (allow) names.forEach(k => box.add(k)); else { box.add('ink'); take(['navy', 'deepsea', 'forest', 'plum', 'maroon'], 1 + (R() < .5)); take(['teal', 'blue', 'sea', 'sky', 'mint', 'violet', 'lime', 'peri'], 2); take(['red', 'coral', 'orange', 'brick'], 1 + (R() < .5)); take(['amber', 'yellow', 'straw', 'peach'], 1 + (R() < .5)); take(['cream', 'paper', 'white'], 1); }
  const own = {}; for (const g of ['skin', 'hair']) own[g] = !!allow && Object.keys(CAST[g]).some(k => allow.has(k));   // a chosen palette still keeps skin on its skin colours when it has any
  const Ls = regions.map(r => r.L).sort((a, b) => a - b), q = p => Ls[Math.min(Ls.length - 1, Math.floor(p * Ls.length))] ?? 50, lo = Math.min(q(.1), 30), hi = Math.max(q(.9), 65);
  const order = [...regions].sort((a, b) => (GROUP[b.kind] === 'skin') - (GROUP[a.kind] === 'skin') || b.area - a.area), done = new Map(), kept = opts.memory ? recall(opts.memory, regions) : new Map(); const skinOf = new Map(), taken = new Map();
  for (const r of order) {
    // a small patch of a garment takes the colour of the garment it sits on
    if (GROUP[r.kind] === 'cloth' && r.area < .014) { let t = 0, n = 0, on = null; for (const k in r.adj) { t += r.adj[k]; const q = regions.find(z => z.id === +k); if (q && done.has(q.id) && GROUP[q.kind] === 'cloth' && (q.person ?? -1) === (r.person ?? -1) && q.area > r.area * 3 && r.adj[k] > n) { n = r.adj[k]; on = q; } } if (on && n > t * .3) { done.set(r.id, done.get(on.id)); continue; } }
    const known = kept.get(r.id); if (known) { done.set(r.id, known); if (r.patch) taken.set(known.name, (taken.get(known.name) || 0) + 1); if (GROUP[r.kind] === 'skin' && r.person !== undefined && !skinOf.has(r.person)) skinOf.set(r.person, known); continue; }
    const g = GROUP[r.kind] || 'thing', table = CAST[g], want = 18 + 74 * Math.min(1, Math.max(0, (r.L - lo) / (hi - lo)));
    if (g === 'skin' && r.person !== undefined && skinOf.has(r.person)) { done.set(r.id, skinOf.get(r.person)); continue; }
    if (g === 'skin' && opts.trueSkin && r.rgb) { const o = natural(r, regions); done.set(r.id, o); if (r.person !== undefined) skinOf.set(r.person, o); continue; }
    let best = null, bs = -1e9;
    for (const k of Object.keys(PIG)) {
      if (k === 'grey') continue; if ((g === 'skin' || g === 'hair') && (!allow || own[g]) ? !table[k] || (allow && !allow.has(k)) : !box.has(k)) continue;
      const P = PLAB[k]; let s = Math.log((table[k] || .12) + .02) * (r.area < .004 ? .4 : 1);
      s -= ((P[0] - want) / (g === 'skin' ? 34 : g === 'hair' ? 30 : 17 + 9 * sh)) ** 2;           // keep light things light, dark things dark
      s -= (1 - sh) * Math.sqrt((P[1] - r.lab[1] * 1.5) ** 2 + (P[2] - r.lab[2] * 1.5) ** 2) / 9;    // keep the photo's hue when shuffle is low
      let tot = 0; for (const n in r.adj) tot += r.adj[n];
      for (const n in r.adj) { const o = done.get(+n); if (!o) continue; const w = Math.min(1, 1.6 * r.adj[n] / tot + .15), D = Math.sqrt(d2(P, o.lab)), dl = Math.abs(P[0] - o.lab[0]); s -= w * (D < 38 ? (38 - D) / 9 : 0); if (g === 'skin' || o.g === 'skin') s -= w * (dl < 14 && D < 60 ? 1.6 : 0); }
      if (r.patch) s -= 2.6 * (taken.get(k) || 0); // two colours of an illustration should not become one
      s += -Math.log(-Math.log(R() * .9998 + .0001)) * (.35 + .75 * sh) * (r.area < .004 ? .4 : 1);                              // Gumbel noise = weighted random pick
      if (s > bs) { bs = s; best = k; }
    }
    best ||= 'ink'; let sd = SH[best][0], lt = SH[best][1]; let mixed = null; if (allow && !allow.has(sd)) { const B = PLAB[best], near = [...allow].filter(k => PIG[k] && PLAB[k][0] < B[0] - 9 && PLAB[k][0] > B[0] - 42).sort((a, b) => d2(PLAB[a], B) - d2(PLAB[b], B))[0]; if (near) sd = near; else { sd = 'ink'; mixed = PRGB[best].map((v, i) => v * .62 + PRGB.ink[i] * .38); } }
    if (R() < .3 * sh && PLAB[best][0] > 60 && !allow) sd = ['coral', 'orange', 'tan', 'sea', 'brick'].filter(k => !allow || allow.has(k))[Math.floor(R() * 5)] || sd;
    const deep = PLAB[best][0] > 40 || g === 'skin' ? (R() < .6 ? 'ink' : 'plum') : 'ink', acc = [...box].filter(k => Math.abs(PLAB[k][0] - PLAB[best][0]) < 45 && k !== best);
    const o = { name: best, g, lab: PLAB[best], base: PRGB[best], shadow: mixed || PRGB[sd], deep: PRGB[deep], light: PRGB[lt], accent: PRGB[acc[Math.floor(R() * acc.length)] || lt] };
    if (opts.calm && g !== 'skin') { const t = PLAB[best][0] > 60 ? .2 : .45; o.shadow = o.base.map((v, i) => v * .74 * (1 - t) + o.shadow[i] * t); } // one wool, one thread: the shade is the same colour, darker
    done.set(r.id, o); if (r.patch) taken.set(best, (taken.get(best) || 0) + 1); if (g === 'skin' && r.person !== undefined) skinOf.set(r.person, o);
  }
  if (opts.memory) for (const r of regions) if (!kept.has(r.id)) opts.memory.push({ kind: r.kind, patch: r.patch, person: r.person, x: r.x, y: r.y, lab: r.lab, area: r.area, o: done.get(r.id) });
  return done;
}
// Colours that are held over several drawings: pair each piece with the one that was there before (same kind, near, similar in the photo), closest pairs first.
function recall(mem, regions) { const pairs = [], used = new Set(), out = new Map(); for (const r of regions) for (const m of mem) { if (m.kind !== r.kind || !m.patch !== !r.patch) continue; const d = r.patch ? Math.sqrt(d2(m.lab, r.lab)) / 40 : Math.hypot(m.x - r.x, m.y - r.y) + Math.sqrt(d2(m.lab, r.lab)) / 110 + Math.abs(Math.log((m.area + 1e-3) / (r.area + 1e-3))) * .17 + ((m.person ?? -1) === (r.person ?? -1) ? 0 : .12); if (d < .42) pairs.push([d, r, m]); }
  pairs.sort((a, b) => a[0] - b[0]); for (const [, r, m] of pairs) if (!out.has(r.id) && !used.has(m)) { used.add(m); out.set(r.id, m.o); Object.assign(m, { x: r.x, y: r.y, lab: r.lab, area: r.area, person: r.person }); }
  for (const [, r, m] of pairs) if (!out.has(r.id)) out.set(r.id, m.o); return out; }
// Skin in its own colour, lifted a little the way tinted clay looks.
function natural(r, all) { const src = all.filter(q => q.kind === 'face' && q.person === r.person)[0] || r, m = src.rgb, L = src.L, k = Math.min(1.9, Math.max(1, (L < 45 ? L * .8 + 16 : L * .55 + 30) / Math.max(8, L))), y = m[0] * .3 + m[1] * .59 + m[2] * .11, f = (s, sat) => m.map(v => Math.max(0, Math.min(250, (y + (v - y) * sat) * k * s))); const base = f(1, 1.42).map((v, i) => Math.max(0, Math.min(250, v * [1.03, .985, .93][i]))); return { name: 'skin', g: 'skin', lab: lab(base), base, shadow: f(.8, 1.5), deep: f(.45, 1.3), light: f(1.12, 1.25), accent: f(.95, 1.6) }; }

// ---- the video's own colours ----
/** The colours a region really has, from its darkest pixels to its lightest. H: pixels per brightness step, C: their colour sums. */
export function tonesOf(H, C, n) {
  const part = (a, b) => { let seen = 0, w = 0; const s = [0, 0, 0]; for (let i = 0; i < 64; i++) { if (!H[i]) continue; const t = Math.max(0, Math.min(seen + H[i], b * n) - Math.max(seen, a * n)) / H[i]; seen += H[i]; if (t <= 0) continue; w += H[i] * t; for (let k = 0; k < 3; k++) s[k] += C[i * 3 + k] * t; } return w ? s.map(v => v / w) : null; };
  const base = part(.35, .9) || part(0, 1) || [128, 128, 128]; return { base, shadow: part(.06, .3) || base, deep: part(0, .06) || base, light: part(.92, 1) || base };
}
/** Every region keeps the colours it has in the video. Each drawing mixes them again by eye, so they are close and never quite the same. vivid: 0..1. */
export function castVideo(regions, { seed = 1, vivid = 0 } = {}) {
  const out = new Map(), L = (c) => lab(c)[0], cl = (v) => Math.max(4, Math.min(252, v)), skinOf = new Map();
  for (const r of [...regions].sort((a, b) => b.area - a.area)) {
    const g = GROUP[r.kind] || 'thing', R = rng(seed * 4513 + r.id * 97 + 5), skin = g === 'skin', amt = r.area < .004 ? .4 : 1, lift = 1 + (R() - .5) * .09 * amt, warm = (R() - .5) * .07 * amt, sat = (1.12 + vivid * (skin ? .7 : 1.3)) * (1 + (R() - .5) * .16 * amt);
    const mixUp = (c) => { const y = c[0] * .299 + c[1] * .587 + c[2] * .114; return c.map((v, i) => cl((y + (v - y) * sat) * lift * (1 + warm * [1, 0, -1][i]))); };
    const t = r.tones || { base: r.rgb, shadow: r.rgb, deep: r.rgb, light: r.rgb }, base = mixUp(t.base), b = L(base); let shadow = mixUp(t.shadow), light = mixUp(t.light), deep = mixUp(t.deep);
    // the four tones have to stay apart, or the drawing goes flat
    const down = (c, to) => { for (let i = 0; i < 14 && L(c) > to; i++) c = c.map((v, k) => v * [.93, .92, .95][k]); return c; }, up = (c, to) => { for (let i = 0; i < 14 && L(c) < to; i++) c = c.map((v) => v + (252 - v) * .1); return c; };
    shadow = down(shadow, b - Math.min(13, b * .3)); deep = down(deep, Math.min(L(shadow) - 7, 30)); light = up(light, Math.min(96, b + 8));
    const y = base[0] * .299 + base[1] * .587 + base[2] * .114, o = { name: 'video', g, lab: lab(base), base, shadow, deep, light, accent: base.map((v, i) => cl(y + (v - y) * 1.5 + [9, 0, -9][i] * (R() < .5 ? 1 : -1))) };
    out.set(r.id, o); if (r.kind === 'face') skinOf.set(r.person, o);
  }
  return out;
}
