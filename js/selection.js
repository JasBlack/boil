// What the cut-out works on. The tools and layers are Mosh's: pick on the picture, stack selections, add, take away or keep only what overlaps.
// Everything is read from the video frame, not from the drawing, so a selection holds still while the drawing boils.
import { W, H, makeCanvas, clamp, sleep } from './util.js';
import { ObjectTracker } from './track.js';
import { grey, flow, moving, follow } from './motion.js';
import { whole } from './whole.js';

const TOOLS = [['smart', 'smart select', 'Click a thing to select it. It is followed through the whole clip. Loads a model the first time (about 45 MB).'], ['pick', 'pick colour', 'Click a colour: everything in that colour is selected, all through the video. Click more shades to add them.'], ['wand', 'colour wand', 'Click to select the connected area of similar colour.'],
  ['person', 'person', 'People in every frame: all of them, or only face, hair, skin or clothes.'], ['scene', 'scene', 'Sky, ground, plants, water, buildings or objects.'], ['light', 'brightness', 'Select the light or the dark parts.'], ['motion', 'what moves', 'Select the parts that are moving.'],
  ['brush', 'brush', 'Paint the area. [ and ] change the size.'], ['lasso', 'lasso', 'Draw around the area.'], ['box', 'box', 'Drag a box.'], ['oval', 'oval', 'Drag an oval.']];
const HINT = { smart: 'Click a thing. More clicks add to it, Alt-click takes parts away.', pick: 'Click a colour in the picture. Click again for more shades.', wand: 'Click an area. Alt-click removes.', brush: 'Paint on the picture. Alt erases.', lasso: 'Draw around something. Alt removes.', box: 'Drag a box. Alt removes.', oval: 'Drag an oval. Alt removes.' };
const NAME = { colour: 'colour', light: 'brightness', motion: 'what moves', paint: 'painted', object: 'object' }, OPS = ['add', 'take away', 'overlap'], OPTIPS = ['Selects this as well', 'Removes this from the layers above it', 'Keeps only what is in this layer and in the layers above it'];
const PEOPLE = ['person', 'face', 'hair', 'skin', 'clothes', 'background'], SCENE = ['sky', 'ground', 'plants', 'water', 'buildings', 'objects'];
const KINDS = { face: ['face', 'glasses'], hair: ['hair'], skin: ['face', 'arm', 'hand', 'leg', 'skin'], clothes: ['top', 'dress', 'clothes', 'pants', 'skirt', 'shoe', 'scarf', 'belt', 'hat', 'bag'], sky: ['sky'], ground: ['ground', 'road', 'floor'], plants: ['veg', 'vegetation'], water: ['water'], buildings: ['building', 'wall'], objects: ['thing'] };
const BASE = { on: true, op: 0, inv: false, grow: 0, soft: .12 }, EXTRA = { colour: { picks: [], tol: .07, fade: .035, shade: .55, tidy: .15 }, light: { lo: .6, hi: 1, fade: .06, tidy: .1 }, motion: { lo: 1.2, linger: 0, still: true, soft: .2 }, paint: { follow: true }, object: { pos: [], neg: [], soft: .08 }, part: { which: 'person' } };
const matteLike = (p) => p.kind === 'part' && (p.which === 'person' || p.which === 'background'), rgb = (c) => `rgb(${c.map((v) => Math.round(v * 255)).join(',')})`;

export class Selection {
  /* ui: { S, $, el, slider, seg, toast, status, fail, moment, analysis, quickAnalysis, matteFor, unpack, greyTo, tfKey, changed(), active() } */
  constructor(ui) { this.ui = ui; this.id = 1; this.tool = null; this.view = false; this.inv = false; this.brush = .07; this.wand = .14; this.rev = 0; this.greys = new Map(); this.flows = new Map(); this.tracker = null; this.person(); }
  person() { this.layers = [this.make('part', { auto: true })]; this.sel = this.layers[0]; }
  make(kind, x = {}) { return { ...BASE, ...structuredClone(EXTRA[kind]), ...x, id: this.id++, kind }; }
  get on() { return this.layers.filter((p) => p.on && !(p.kind === 'colour' && !p.picks.length)); }
  get own() { return !this.layers[0]?.auto || this.layers.length > 1; }
  /** The video with the selection in green, in place of the drawing: while a tool is in the hand, when asked for, or as long as nothing happens to the selection yet. The drawing has other colours, so picking is done on the video. */
  get showing() { return !this.quiet && !!(this.tool || (this.view && this.on.length) || (this.tabOpen && this.own && this.on.length && !this.ui.active())); }
  get followed() { return this.on.every((p) => p.kind !== 'object' || p.done === 1); }
  get wanted() { return this.on.length > 0 && (this.ui.active() || this.showing); }
  get needsMatte() { return this.wanted && this.on.some(matteLike); }
  get needsRegions() { return this.wanted && this.on.some((p) => p.kind === 'part' && !matteLike(p)); }
  sig() { return JSON.stringify([this.rev, this.inv, this.showing, !!this.tool, this.layers.map(({ cv, base, maps, path, job, done, clip, ...p }) => [p, clip?.id, maps?.size])]); }
  touch(draw = true) { this.rev++; if (draw) this.ui.changed(); }

  // ---- layers ----
  add(kind, x = {}) { if (!x.op && this.layers.length === 1 && this.layers[0].auto) this.layers = []; const p = this.make(kind, x); this.layers.push(p); this.sel = p; return p; }
  remove(p) { p.dead = true; p.stop?.(); this.layers = this.layers.filter((q) => q !== p); if (this.sel === p) this.sel = this.layers.at(-1) || null; this.redraw(); }
  clear() { for (const p of this.layers) { p.dead = true; p.stop?.(); } this.inv = this.view = this.minus = false; this.arm(null); this.layers = []; this.sel = null; this.redraw(); }
  reset() { this.clear(); this.person(); this.redraw(); }
  /** Painted and clicked areas belong to one clip as it was cut then. */
  clipsChanged(clips) { const gone = this.layers.filter((p) => p.clip && (!clips.includes(p.clip) || p.clip.rev !== p.cut)); if (gone.length) { for (const p of gone) { p.dead = true; p.stop?.(); } this.layers = this.layers.filter((p) => !gone.includes(p)); if (!this.layers.length) this.person(); if (!this.layers.includes(this.sel)) this.sel = this.layers.at(-1); this.ui.toast('Painted and clicked selections were cleared, because their clip changed.'); this.rev++; } this.greys.clear(); this.flows.clear(); this.panel(); }
  redraw() { this.panel(); this.touch(); }
  /** Put a layer in another place of the list. */
  place(p, to) { const from = this.layers.indexOf(p); to = clamp(to, 0, this.layers.length - 1); if (from < 0 || from === to) return false; this.layers.splice(from, 1); this.layers.splice(to, 0, p); return true; }
  /** Drag a row by its handle: the others make room, and the picture follows when it is let go. */
  drag(row, grip, p) {
    grip.onkeydown = (e) => { const d = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); if (!this.place(p, this.layers.indexOf(p) + d)) return; this.redraw(); this.ui.$('layers').children[this.layers.indexOf(p)]?.querySelector('.grip')?.focus(); };
    grip.onpointerdown = (e) => { if (e.button || this.layers.length < 2) return; e.preventDefault(); grip.setPointerCapture(e.pointerId); const rows = [...row.parentNode.children], from = this.layers.indexOf(p), y0 = e.clientY, step = rows[1].offsetTop - rows[0].offsetTop; let to = from; row.classList.add('lifted');
      grip.onpointermove = (m) => { const d = clamp(m.clientY - y0, -from * step, (rows.length - 1 - from) * step); to = from + Math.round(d / step); rows.forEach((q, i) => { q.style.transform = q === row ? `translateY(${d}px)` : i > from && i <= to ? `translateY(${-step}px)` : i < from && i >= to ? `translateY(${step}px)` : ''; }); };
      const end = (ok) => { grip.onpointermove = grip.onpointerup = grip.onpointercancel = null; row.classList.remove('lifted'); if (ok && this.place(p, to)) { p.auto = false; this.sel = p; this.redraw(); } else this.panel(); }; grip.onpointerup = () => end(true); grip.onpointercancel = () => end(false); };
  }

  // ---- masks for one moment ----
  async layersFor(m, w, h, fast) {
    const clip = m.at.shot.clip, i = m.at.frame, out = [], tf = m.tf, fit = (map) => map && this.ui.tfKey(tf) ? { data: this.ui.greyTo(map.data, map.w, map.h, w, h, tf), w, h } : map; let regions = null;
    for (const p of this.on) {
      if (p.kind === 'colour' || p.kind === 'light') { out.push(p); continue; } let map = null, rough = 0, inv = p.inv;
      if (matteLike(p)) { let g = await this.ui.matteFor(m, w, h); if (g) { try { const a = await (fast || !this.ui.drawn() ? this.ui.quickAnalysis(m) : this.ui.analysis(m)); g = whole(g, w, h, a.labels instanceof Uint8Array ? a.labels : await this.ui.unpack(a.labels), a.w, a.h, a.regions); } catch (e) { if (e?.cancelled) throw e; /* then without the extra parts */ } map = { data: g, w, h }; } if (p.which === 'background') inv = !inv; if (!g) return null; }
      else if (p.kind === 'part') { const a = regions ||= await (fast ? this.ui.quickAnalysis(m) : this.ui.analysis(m)), l = a.labels instanceof Uint8Array ? a.labels : await this.ui.unpack(a.labels), yes = new Uint8Array(256), want = KINDS[p.which]; for (const r of a.regions) if (want.includes(r.kind)) yes[r.id] = 255; const g = new Uint8Array(l.length); for (let k = 0; k < g.length; k++) g[k] = yes[l[k]]; map = { data: g, w: a.w, h: a.h }; rough = a.q > 0 ? 1.8 : 3.2; }
      else if (p.kind === 'motion') map = fit(await this.motionAt(clip, i, p));
      else if (p.clip === clip) { if (p.kind === 'paint') map = fit(await this.paintAt(p, i)); else map = fit(this.nearest(p, i)); }
      if (matteLike(p)) { out.push({ ...p, kind: 'map', map, inv, raw: true }); continue; }
      out.push({ ...p, kind: 'map', map, rough, inv });
    } return out;
  }
  async greyAt(clip, i) { const k = clip.id + '/' + clip.rev + '/' + i; let g = this.greys.get(k); if (!g) { g = clip.bitmap(i).then(grey); this.greys.set(k, g); if (this.greys.size > 90) this.greys.delete(this.greys.keys().next().value); } return g; }
  async flowAt(clip, i, j) { const k = [clip.id, clip.rev, i, j].join('/'); let f = this.flows.get(k); if (!f) { f = Promise.all([this.greyAt(clip, i), this.greyAt(clip, j)]).then(([a, b]) => flow(a, b)); this.flows.set(k, f); if (this.flows.size > 1200) this.flows.delete(this.flows.keys().next().value); } return f; }
  async motionAt(clip, i, p) {
    const s = Math.max(1, Math.round(clip.fps / 12)), one = async (k) => { const f = []; for (const j of [k - s, k + s]) if (j >= 0 && j < clip.count) f.push(await this.flowAt(clip, k, j)); return f.length ? moving(f, await this.greyAt(clip, k), p.lo, s / clip.fps, p.still) : null; }, now = await one(i); if (!now) return null;
    for (let n = 1, keep = p.linger; keep > .3 && n <= 12 && i - n * s >= 0; n++, keep *= p.linger) { const old = await one(i - n * s); if (old) for (let k = 0; k < old.data.length; k++) { const v = old.data[k] * keep; if (v > now.data[k]) now.data[k] = v; } } return now;
  }
  nearest(p, i) { let best = null, d = 1e9; for (const [k, v] of p.maps || []) if (Math.abs(k - i) < d) { d = Math.abs(k - i); best = v; } return best; }
  /** A painted area rides on what is under it: small steps through the clip, each one kept. */
  async paintAt(p, i) {
    const c = p.cv, w = c.width, h = c.height, g = c.getContext('2d', { willReadFrequently: true }), read = (x) => { const d = x.getImageData(0, 0, w, h).data, o = new Uint8Array(w * h); for (let k = 0; k < o.length; k++) o[k] = d[k * 4]; return o; };
    if (!p.base) { p.base = read(g); p.path = new Map([[0, { x: 0, y: 0, s: 1 }]]); } if (!p.follow || i === p.at) return { data: p.base, w, h };
    const st = Math.max(1, Math.round(p.clip.fps / 12)), dir = Math.sign(i - p.at), n = Math.round(Math.abs(i - p.at) / st), path = p.path, base = p.base; let k = n; while (k > 0 && !path.has(dir * k)) k--;
    for (; k < n; k++) { const a = path.get(dir * k), from = clamp(p.at + dir * k * st, 0, p.clip.count - 1), to = clamp(p.at + dir * (k + 1) * st, 0, p.clip.count - 1), f = follow(await this.flowAt(p.clip, from, to), (x, y) => { const u = (x - .5 - a.x) / a.s + .5, v = (y - .5 - a.y) / a.s + .5; return u < 0 || v < 0 || u >= 1 || v >= 1 ? 0 : base[(v * h | 0) * w + (u * w | 0)] / 255; }); const cx = (f.cx ?? .5) - .5, cy = (f.cy ?? .5) - .5; if (p.base !== base) return this.paintAt(p, i); path.set(dir * (k + 1), { s: a.s * f.s, x: (a.x - cx) * f.s + cx + f.x, y: (a.y - cy) * f.s + cy + f.y }); }
    const t = path.get(dir * n), q = makeCanvas(w, h).getContext('2d', { willReadFrequently: true }); q.fillStyle = '#000'; q.fillRect(0, 0, w, h); q.translate(w / 2 + t.x * w, h / 2 + t.y * h); q.scale(t.s, t.s); q.drawImage(c, -w / 2, -h / 2); return { data: read(q), w, h };
  }

  // ---- smart select ----
  async follow(p) {
    p.stop?.(); let dead = false; p.stop = () => { dead = true; }; const cancel = { check() { if (dead) throw Object.assign(new Error('stopped'), { cancelled: true }); } }, clip = p.clip, { ui } = this, step = Math.max(1, Math.round(clip.fps / Math.max(12, ui.rate()))), idx = new Set([p.at, clip.count - 1]); for (let i = 0; i < clip.count; i += step) idx.add(i);
    p.failed = false; p.done = 0; const job = p.job = (async () => {
      const t = this.tracker ||= new ObjectTracker(); await t.init((q) => ui.status(q.text, true)); cancel.check(); p.maps = new Map(); ui.status('finding it', true);
      const run = (indexes, onProgress) => t.track({ frames: async (i) => createImageBitmap(await clip.bitmap(i)), indexes, at: p.at, pos: p.pos, neg: p.neg, cancel, onProgress, onMask: (i, data, w, h) => { if (dead) return; p.maps.set(i, { data, w, h }); if (i === p.at || i === this.now?.i) this.touch(); } });
      // the clicked picture first; another click within a moment only changes that one
      await run([p.at]); ui.status(''); await sleep(1400); cancel.check(); await run([...idx].sort((a, b) => a - b), (d, n) => { if (!dead) { p.done = Math.min(.99, d / n); ui.status(`following it through the clip, ${Math.round(d / n * 100)}%`, true); } });
      p.done = 1; ui.status(''); this.touch();
    })(); job.catch((e) => { if (!e?.cancelled) { p.failed = true; ui.status(''); ui.fail(e); } }); return job;
  }
  /** Before a render: every followed thing has to be known in every frame. */
  async ready(cancel, busy) { for (const p of this.on) if (p.kind === 'object') { if (!p.job || p.failed) this.follow(p).catch(() => {}); let over = false; const tell = setInterval(() => { if (!over) { busy(`Following the selected thing, ${Math.round((p.done || 0) * 100)}%`, p.done || 0, cancel); } }, 250); try { await Promise.race([p.job, new Promise((_, no) => { const t = setInterval(() => { if (over) return clearInterval(t); try { cancel?.check(); } catch (e) { clearInterval(t); no(e); } }, 200); })]); } finally { over = true; clearInterval(tell); } } }

  // ---- the tab ----
  open(on) { if (this.tabOpen === on) return; const was = this.showing; this.tabOpen = on; if (!on && this.tool) this.arm(null); if (this.panelled) this.panel(); if (was !== this.showing) this.ui.refresh(); }
  arm(t) { const { ui } = this; this.tool = this.tool === t ? null : t; document.body.classList.toggle('selecting', !!this.tool); if (this.tool) ui.toast(HINT[this.tool]); this.overlay(); }
  /** Put the tool away, so that the drawing comes back. */
  done() { if (this.tool) { this.arm(null); this.panel(); } }
  use(t) { if (!this.ui.S.clips.length) return this.ui.toast('Open a video first.'); if (t === 'light' || t === 'motion') { this.arm(null); this.add(t); this.redraw(); } else if (t === 'person' || t === 'scene') { this.arm(null); this.add('part', { which: t === 'person' ? 'person' : 'sky' }); this.redraw(); } else { if (t === 'smart' && this.tool !== 'smart' && this.sel?.kind === 'object') this.sel = null; this.arm(t); this.panel(); this.ui.refresh(); } }
  panel() {
    this.panelled = true;
    const { $, el, slider } = this.ui, key = (n, tip, on, f) => { const b = el('button', { type: 'button', textContent: n, title: tip, className: on ? 'on' : '' }); b.setAttribute('aria-pressed', !!on); b.onclick = f; return b; };
    $('sel-tools').replaceChildren(...TOOLS.map(([k, n, tip]) => key(n, tip, this.tool === k, () => this.use(k))));
    $('sel-keys').replaceChildren(key('invert', 'Swap what is selected and what is not (I)', this.inv, () => this.flip()), key('show', 'Show the selection in green, on screen only (S)', this.view, () => this.show()), key('clear', 'Remove every selection', false, () => this.clear()), key('take away', 'The next touches remove, as Alt-click does with a mouse', !!this.minus, () => { this.minus = !this.minus; this.panel(); }));
    const knobs = $('sel-knobs'); knobs.replaceChildren(); if (this.tool === 'brush') slider(knobs, { id: 'brush', name: 'brush size', min: .01, max: .4, step: .005, value: .07, pct: 1 }, () => this.brush, (v) => { this.brush = v; }); if (this.tool === 'wand') slider(knobs, { id: 'wand', name: 'wand tolerance', min: .01, max: .6, step: .01, value: .14, pct: 1 }, () => this.wand, (v) => { this.wand = v; });
    $('sel-layers').hidden = !this.layers.length; $('layers').replaceChildren(...this.layers.map((p) => {
      const r = el('div', { className: 'layer' + (p === this.sel ? ' sel' : '') + (p.on ? ' live' : '') }), dot = el('button', { type: 'button', className: 'dot', title: 'On / off' }), n = el('button', { type: 'button', className: 'nm', textContent: p.kind === 'part' ? p.which : NAME[p.kind], title: 'Set up this layer' }), o = el('select'), x = el('button', { type: 'button', className: 'x', textContent: '\u00d7', title: 'Remove this layer' });
      dot.setAttribute('aria-label', 'Layer on or off'); x.setAttribute('aria-label', 'Remove this layer'); o.setAttribute('aria-label', 'How this layer combines'); OPS.forEach((t, i) => o.append(el('option', { value: i, textContent: t, title: OPTIPS[i] }))); o.value = p.op; dot.onclick = () => { p.on = !p.on; this.redraw(); }; n.onclick = () => { this.sel = p; this.panel(); }; o.onchange = () => { p.op = +o.value; p.auto = false; this.touch(); }; x.onclick = () => this.remove(p);
      if (this.layers.length > 1) { const grip = el('button', { type: 'button', className: 'grip', title: 'Drag to change the order (or arrow keys)' }); grip.setAttribute('aria-label', 'Move this layer'); this.drag(r, grip, p); r.append(grip); } r.append(dot, n); if (p.kind === 'colour') { const s = el('span', { className: 'sw' }); for (const c of p.picks.slice(0, 4)) { const i = el('i'); i.style.background = rgb(c); s.append(i); } r.append(s); } r.append(o, x); return r; }));
    const box = $('layer-set'); box.replaceChildren(); if (this.sel) this.settings(this.sel, box); this.stat();
  }
  settings(p, box) {
    const { el, slider, seg, toggle } = this.ui, def = { ...BASE, ...EXTRA[p.kind] }, s = (k, name, min, max, step, o = { pct: 1 }) => slider(box, { id: 'layer-' + k, name, min, max, step, value: def[k], ...o }, () => p[k], (v) => { p[k] = v; this.touch(); }), num = { show: (v) => v.toFixed(2) };
    const sw = (k, text, f) => { const b = el('button', { type: 'button', className: 'switch' }), l = el('label', { className: 'toggle' }, el('span', { textContent: text }), b); b.setAttribute('role', 'switch'); b.setAttribute('aria-label', text); box.append(l); toggle(b, () => p[k], (v) => { p[k] = v; f?.(); this.touch(); }, def[k]); };
    if (p.kind === 'part') for (const row of PEOPLE.includes(p.which) ? [PEOPLE.slice(0, 3), PEOPLE.slice(3)] : [SCENE.slice(0, 3), SCENE.slice(3)]) { const h = el('div', { className: 'seg' }); h.setAttribute('role', 'group'); h.setAttribute('aria-label', 'Which part'); box.append(h); seg(h, row.map((k) => [k, k]), () => p.which, (v) => { p.which = v; p.auto = false; this.redraw(); }); delete h._reset; }
    if (p.kind === 'colour') { box.append(el('div', { className: 'picks' }, ...p.picks.map((c, i) => { const b = el('button', { type: 'button', title: 'Remove this shade' }); b.style.background = rgb(c); b.setAttribute('aria-label', 'Remove this shade'); b.onclick = () => { p.picks.splice(i, 1); p.picks.length ? this.redraw() : this.remove(p); }; return b; }))); s('tol', 'tolerance', .005, .4, .005, num); s('fade', 'falloff', 0, .2, .005, num); s('shade', 'ignore light and shade', 0, 1, .01); s('tidy', 'tidy specks', 0, 1, .01); }
    if (p.kind === 'light') { s('lo', 'from', 0, 1, .01, num); s('hi', 'to', 0, 1, .01, num); s('fade', 'falloff', 0, .5, .01, num); s('tidy', 'tidy specks', 0, 1, .01); }
    if (p.kind === 'motion') { s('lo', 'faster than', .2, 14, .1, { show: (v) => v.toFixed(1) + ' px' }); s('linger', 'stay selected', 0, .9, .05); sw('still', 'ignore camera movement'); }
    if (p.kind === 'object') { const b = el('button', { type: 'button', className: 'wide', textContent: '+ another object' }); b.onclick = () => { this.sel = null; if (this.tool !== 'smart') this.arm('smart'); this.panel(); this.ui.toast('Click the next thing.'); }; box.append(b); }
    if (p.kind === 'paint') sw('follow', 'follow the motion', () => { p.path = new Map([[0, { x: 0, y: 0, s: 1 }]]); });
    s('grow', 'shrink / grow', -1, 1, .01, { show: (v) => (v > 0 ? '+' : '') + Math.round(v * 100) + '%' }); s('soft', 'feather', 0, 1, .01); sw('inv', 'invert this layer');
  }
  flip() { this.inv = !this.inv; this.redraw(); } show() { this.view = !this.view; this.redraw(); }
  size(k) { if (this.tool !== 'brush') return; this.brush = clamp(this.brush * k, .01, .4); this.panel(); this.overlay(); }
  stat(share) { const n = this.ui.$('sel-stat'); if (share !== undefined) this.share = share; const on = this.on.length; n.textContent = !on ? this.tool ? 'nothing selected yet' : 'nothing selected: pick a tool' : `${this.own || this.inv ? '' : 'people are selected to begin with. '}${this.wanted && this.share !== undefined ? `${Math.round(this.share * 100)}% of the picture selected. ` : ''}${!this.ui.active() ? 'Now choose what goes inside or behind.' : this.tool ? 'The drawing comes back when you put the tool away.' : ''}`; }

  // ---- pointer on the picture ----
  attach(stage, view) {
    this.stage = stage; this.canvas = view; const over = this.over = document.createElement('canvas'); over.id = 'overlay'; stage.append(over); let stroke = null; const { ui } = this;
    const at = (e) => { const b = this.box(); return [(e.clientX - b.x) / b.w, (e.clientY - b.y) / b.h]; };
    stage.addEventListener('pointerdown', async (e) => {
      if (!this.tool || e.button || e.target.closest('button') || !ui.S.clips.length || ui.locked()) return; const q = at(e); if (q[0] < 0 || q[1] < 0 || q[0] > 1 || q[1] > 1) return; e.preventDefault(); ui.stop(); const m = ui.moment(ui.S.t), clip = m.at.shot.clip, alt = e.altKey || !!this.minus, p = this.toClip(q, m.tf), tool = this.tool;
      if (tool === 'pick') { const c = await this.colourAt(clip, m.at.frame, p); if (!alt && this.sel?.kind === 'colour' && this.sel.op !== 1 && this.sel.picks.length < 6) this.sel.picks.push(c); else this.add('colour', { picks: [c], op: alt ? 1 : 0 }); return this.redraw(); }
      if (tool === 'wand') { await this.flood(clip, m.at.frame, p, alt); return this.redraw(); }
      if (tool === 'smart') { let s = this.sel; if (s?.kind === 'object' && s.clip === clip && s.at === m.at.frame) (alt ? s.neg : s.pos).push(p); else if (!alt) s = this.add('object', { pos: [p], clip, cut: clip.rev, at: m.at.frame }); else return ui.toast('Go back to the drawing where you clicked it first to take parts away.'); this.redraw(); return void this.follow(s).catch(() => {}); }
      stage.setPointerCapture(e.pointerId); stroke = { tool, alt, pts: [q], clip, i: m.at.frame, tf: m.tf }; if (tool === 'brush') this.ink(stroke, q, q); this.stroke = stroke; this.overlay();
    });
    stage.addEventListener('pointermove', (e) => { if (!this.tool) return; const q = at(e); this.hover = q; if (stroke) { if (stroke.tool === 'brush') this.ink(stroke, stroke.pts.at(-1), q); stroke.pts.push(q); } this.overlay(); });
    const lift = () => { if (!stroke) return; const s = stroke; stroke = this.stroke = null; if (s.tool !== 'brush' && s.pts.length > 1) this.shape(s); this.overlay(); this.redraw(); };
    stage.addEventListener('pointerup', lift); stage.addEventListener('pointercancel', lift); stage.addEventListener('pointerleave', () => { this.hover = null; this.overlay(); }); new ResizeObserver(() => this.overlay()).observe(view);
  }
  box() { const r = this.canvas.getBoundingClientRect(), k = Math.min(r.width / W, r.height / H), w = W * k, h = H * k; return { x: r.x + (r.width - w) / 2, y: r.y + (r.height - h) / 2, w, h }; }
  toClip([x, y], tf) { if (!this.ui.tfKey(tf)) return [x, y]; const X = x * W - W / 2 - tf.x, Y = y * H - H / 2 - tf.y, c = Math.cos(-tf.rot), s = Math.sin(-tf.rot); return [((X * c - Y * s) / tf.scale + W / 2) / W, ((X * s + Y * c) / tf.scale + H / 2) / H]; }
  async colourAt(clip, i, [x, y]) { const b = await clip.bitmap(i), n = 5, c = makeCanvas(n, n).getContext('2d', { willReadFrequently: true }); c.drawImage(b, clamp(x * b.width - n / 2, 0, b.width - n), clamp(y * b.height - n / 2, 0, b.height - n), n, n, 0, 0, n, n); const d = c.getImageData(0, 0, n, n).data, s = [0, 0, 0]; for (let k = 0; k < d.length; k += 4) for (let j = 0; j < 3; j++) s[j] += d[k + j] / 255 / (n * n); return s; }
  /** The painted layer that a stroke goes to: the chosen one if it was painted on this very frame, else a new one. */
  painted(clip, i, free, alt) { const s = this.sel; if (s?.kind === 'paint' && s.clip === clip && s.at === i) { s.base = null; return s; } const cv = makeCanvas(Math.ceil(W / 2), Math.ceil(H / 2)), g = cv.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, cv.width, cv.height); return this.add('paint', { cv, clip, cut: clip.rev, at: i, follow: free, ...(alt ? { op: 1 } : {}) }); }
  brushOn(s, free) { if (!s.part) { const cut = s.alt && !(this.sel?.kind === 'paint' && this.sel.clip === s.clip && this.sel.at === s.i); s.part = this.painted(s.clip, s.i, free, s.alt); s.white = !s.alt || cut; } s.part.base = null; const g = s.part.cv.getContext('2d'); g.fillStyle = g.strokeStyle = s.white ? '#fff' : '#000'; return g; }
  ink(s, a, b) { const g = this.brushOn(s, true), w = s.part.cv.width, h = s.part.cv.height, A = this.toClip(a, s.tf), Bq = this.toClip(b, s.tf); g.lineWidth = this.brush * h * 2 / (s.tf?.scale || 1); g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(A[0] * w, A[1] * h); g.lineTo(Bq[0] * w + .01, Bq[1] * h); g.stroke(); const n = performance.now(); if (n - (this.inked || 0) > 90) { this.inked = n; this.touch(); } }
  outline(s) { const a = s.pts[0], b = s.pts.at(-1); if (s.tool === 'box') return [a, [b[0], a[1]], b, [a[0], b[1]]]; if (s.tool === 'oval') return Array.from({ length: 72 }, (_, i) => [(a[0] + b[0]) / 2 + (b[0] - a[0]) / 2 * Math.cos(i * Math.PI / 36), (a[1] + b[1]) / 2 + (b[1] - a[1]) / 2 * Math.sin(i * Math.PI / 36)]); return s.pts; }
  shape(s) { const g = this.brushOn(s, s.tool === 'lasso'), w = s.part.cv.width, h = s.part.cv.height; g.beginPath(); this.outline(s).forEach((q, i) => { const [x, y] = this.toClip(q, s.tf); i ? g.lineTo(x * w, y * h) : g.moveTo(x * w, y * h); }); g.fill(); }
  async flood(clip, i, [px, py], alt) {
    const b = await clip.bitmap(i), s = { clip, i, alt }, g = this.brushOn(s, true), w = s.part.cv.width, h = s.part.cv.height, c = makeCanvas(w, h).getContext('2d', { willReadFrequently: true }); c.drawImage(b, 0, 0, w, h); const d = c.getImageData(0, 0, w, h).data, at = clamp(py * h | 0, 0, h - 1) * w + clamp(px * w | 0, 0, w - 1), T = this.wand * 255, [r, G, bl] = [d[at * 4], d[at * 4 + 1], d[at * 4 + 2]], seen = new Uint8Array(w * h), stack = [at];
    while (stack.length) { const k = stack.pop(), j = k * 4; if (seen[k] || Math.max(Math.abs(d[j] - r), Math.abs(d[j + 1] - G), Math.abs(d[j + 2] - bl)) > T) continue; seen[k] = 1; const x = k % w; if (x) stack.push(k - 1); if (x < w - 1) stack.push(k + 1); if (k >= w) stack.push(k - w); if (k < w * (h - 1)) stack.push(k + w); }
    // close the small holes that leaves and grain make
    const pass = (a, dx, on) => { const o = new Uint8Array(a.length); for (let k = 0; k < a.length; k++) { let v = on ? 0 : 1; for (let q = -2; q <= 2; q++) { const j = k + q * dx; if (j < 0 || j >= a.length || (dx === 1 && (j / w | 0) !== (k / w | 0))) continue; if (on ? a[j] : !a[j]) { v = on ? 1 : 0; break; } } o[k] = v; } return o; }; let full = seen; for (const on of [true, false]) full = pass(pass(full, 1, on), w, on);
    const t = makeCanvas(w, h), tg = t.getContext('2d'), im = tg.createImageData(w, h), v = s.white ? 255 : 0; for (let k = 0; k < full.length; k++) if (full[k]) im.data.set([v, v, v, 255], k * 4); tg.putImageData(im, 0, 0); g.drawImage(t, 0, 0);
  }
  overlay() {
    const o = this.over; if (!o) return; o.hidden = !this.tool; if (!this.tool) return; const b = this.box(), r = this.stage.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1), w = Math.round(b.w * d), h = Math.round(b.h * d); if (o.width !== w || o.height !== h) { o.width = w; o.height = h; } Object.assign(o.style, { left: b.x - r.x - this.stage.clientLeft + 'px', top: b.y - r.y - this.stage.clientTop + 'px', width: b.w + 'px', height: b.h + 'px' });
    const g = o.getContext('2d'), line = (f) => { for (const [c, n] of [['#0009', 3.5], ['#39ff88', 1.4]]) { g.strokeStyle = c; g.lineWidth = n * d; g.beginPath(); f(); g.stroke(); } }; g.clearRect(0, 0, w, h); if (this.hover && this.tool === 'brush') line(() => g.arc(this.hover[0] * w, this.hover[1] * h, this.brush * h, 0, 7)); if (this.stroke && this.stroke.tool !== 'brush') line(() => { this.outline(this.stroke).forEach((q, i) => i ? g.lineTo(q[0] * w, q[1] * h) : g.moveTo(q[0] * w, q[1] * h)); if (this.stroke.tool !== 'lasso') g.closePath(); });
    if (this.tool === 'smart' && this.sel?.kind === 'object' && this.now?.i === this.sel.at && !this.ui.tfKey(this.now.tf)) for (const [list, c] of [[this.sel.pos, '#39ff88'], [this.sel.neg, '#ff5a5a']]) for (const [x, y] of list) { g.fillStyle = c; g.strokeStyle = '#000a'; g.lineWidth = 1.5 * d; g.beginPath(); g.arc(x * w, y * h, 4 * d, 0, 7); g.fill(); g.stroke(); }
  }
}
