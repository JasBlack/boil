import { W, H, setSize, frameFor, makeCanvas, clamp, fmtSeconds, fmtBytes, stamp, Cancel, sleep } from './util.js';
import { isPicture, openPicture, openVideo } from './video-io.js'; import { Clip, Sequence, Analyser, tfAt, tfKey, place, pack, unpack } from './project.js';
import { Matting } from './matting.js'; import { bytes } from './download.js'; import { initFaces, findFaces } from './faces.js'; import { encodeVideo, exportSupport, saveFile } from './export.js'; import { mixSound } from './sound.js';
import { Painter } from '../engine/engine.js'; import { compose } from '../engine/compose.js'; import { PIG } from '../engine/colour.js';
import { STYLES, PALETTES, CONTROLS, tune, bumps } from './styles.js'; import { BUILTIN, pick } from './fills.js'; import { MatchPanel } from './match-panel.js'; import { Selection } from './selection.js'; import { coverage } from '../engine/select.js';

// Without two special headers a page may use only one processor thread, and a plain web host cannot send them. A small service worker adds them; the page has to load once more for that.
if (!self.crossOriginIsolated && self.isSecureContext && navigator.serviceWorker && !new URLSearchParams(location.search).has('plain')) navigator.serviceWorker.register('threads.js').then(async () => { await navigator.serviceWorker.ready; const once = 'boil-threads'; try { if (sessionStorage.getItem(once)) return; sessionStorage.setItem(once, '1'); } catch { return; } if (!S.clips.length && !working && !document.hidden) location.reload(); }).catch(() => { /* one thread, then */ });

const $ = (id) => document.getElementById(id), el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } } };
const S = { clips: [], seq: new Sequence(), t: 0, playing: false, live: true, bypass: false, style: 'pastel', pal: 0, colours: 'new', take: 0, v: Object.fromEntries(CONTROLS.map((c) => [c.id, c.value])), seed: 1, sub: 'keep', back: 'keep', subLook: 'print', backLook: 'pencil', fillsA: ['static'], fillsB: ['cream'], swap: 1, feather: .4, shift: 0, cut: 0, aspect: 'auto', size: 1, sound: true, quality: 'normal', media: [], maxLen: 12, loop: 3, move: .15, wobP: .3, holdBy: {}, faceBy: {} };
/** How long a look keeps its colours: as it was made, or what the user set for that look. */
const holdOf = (id) => S.holdBy[id] ?? STYLES.find((s) => s.id === id)?.style?.hold ?? 1;
{ const k = store.get('boil-v1', {}); if (STYLES.some((s) => s.id === k.style)) S.style = k.style; if (PALETTES[k.pal]) S.pal = k.pal; if (k.colours === 'video') S.colours = 'video'; for (const c of CONTROLS) if (Number.isFinite(k.v?.[c.id])) S.v[c.id] = clamp(k.v[c.id], c.min, c.max); if (k.loop >= 1 && k.loop <= 20) S.loop = k.loop; if (k.wobP >= 0 && k.wobP <= 2.5) { S.wobP = k.wobP; if (k.move >= 0 && k.move <= 1) S.move = k.move; } /* settings from before 0.7 had a livelier start, which is not carried over */ if (k.holdBy && typeof k.holdBy === 'object') for (const s of STYLES) if (k.holdBy[s.id] >= 1 && k.holdBy[s.id] <= 25) S.holdBy[s.id] = k.holdBy[s.id]; S.v.hold = holdOf(S.style); for (const s of STYLES) if (s.style?.face && ['photo', 'drawn'].includes(k.faceBy?.[s.id])) S.faceBy[s.id] = k.faceBy[s.id]; for (const q of ['live', 'sound']) if (typeof k[q] === 'boolean') S[q] = k[q]; if (k.size === 1.5) S.size = 1.5; if (['draft', 'best'].includes(k.quality)) S.quality = k.quality; }
let keepT; const keep = () => { clearTimeout(keepT); keepT = setTimeout(() => store.set('boil-v1', { style: S.style, pal: S.pal, colours: S.colours, v: S.v, live: S.live, sound: S.sound, holdBy: S.holdBy, faceBy: S.faceBy, size: S.size, quality: S.quality, loop: S.loop, move: S.move, wobP: S.wobP }), 400); };
const analyser = new Analyser(), quick = new Analyser('./live-worker.js'), matting = new Matting(); let painter, thumbs, bin = 'fillsA', working = null, saved = null, exporting = null;

// ---- messages: short ones sit in the top bar, long jobs get a bar on the stage ----
let toastT, base = '', baseBusy = false; const T = $('toast');
function say(text, { bad = false, loading = false } = {}) { T.querySelector('.msg').textContent = text || ''; T.title = text || ''; T.classList.toggle('bad', bad); T.classList.toggle('loading', loading); T.classList.toggle('visible', !!text); }
export function toast(text, bad) { say(text, { bad }); clearTimeout(toastT); toastT = setTimeout(() => { toastT = 0; say(base, { loading: baseBusy }); }, bad ? 9000 : 4200); }
const status = (text, loading = false) => { base = text || ''; baseBusy = loading && !!text; if (!toastT) say(base, { loading: baseBusy }); };
const led = (id, on, kind = '') => { $(id).className = 'led' + (on ? kind && ' ' + kind : ' off'); };
function busy(text, p, cancel, close) { const b = $('busy'); if (!text && !close && b.classList.contains('note')) { working = null; led('ledRead', false); return; } b.classList.remove('bad', 'note'); b.hidden = !text; led('ledRead', !!text, 'p'); if (!text) { working = null; if (S.clips.length) thumbsLater(); return; } $('busy-text').textContent = text; $('busy-bar').style.width = `${Math.round(100 * (p || 0))}%`; $('busy-stop').textContent = 'cancel'; if (cancel) working = cancel; $('busy-stop').hidden = !working; }
$('busy-stop').onclick = () => { if ($('busy').classList.contains('note')) { const f = noteDo; busy(null, 0, null, true); f?.(); } else if ($('busy').classList.contains('bad')) busy(null); else working?.cancel(); };
/** A problem stays on the stage until it is closed: the top bar is too short for a whole sentence. */
/** Something to know that is not an error, with a key that does something about it. */
let noteDo = null, noteT = 0; const note = (text, key, act) => { if (working || exporting) return void setTimeout(() => coarse && note(text, key, act), 1500); const b = $('busy'); b.classList.remove('bad'); b.classList.add('note'); b.hidden = false; $('busy-text').textContent = text; $('busy-stop').hidden = false; $('busy-stop').textContent = key; noteDo = act; clearTimeout(noteT); noteT = setTimeout(() => { if (b.classList.contains('note')) busy(null, 0, null, true); }, 15000); };
const fail = (e) => { busy(null); if (e?.cancelled) return; console.error(e); $('busy').hidden = false; $('busy').classList.add('bad'); $('busy-text').textContent = e.message || String(e); $('busy-stop').hidden = false; $('busy-stop').textContent = 'close'; };

// ---- what a moment needs before it can be drawn ----
const plainLook = (id) => STYLES.find((s) => s.id === id)?.style || null, faceOf = (id) => S.faceBy[id] ?? plainLook(id)?.face, lookOf = (id) => { const s = plainLook(id); return s?.face ? { ...s, photoFace: faceOf(id) === 'photo' } : s; };
/** The looks in use now. A selection can have one inside and another behind it; the look on the left then draws only what is left 'as is'. */
const mainUsed = () => !sel.wanted || S.sub === 'keep' || S.back === 'keep';
const idsInUse = () => { if (S.bypass || sel.showing) return []; const o = new Set(); if (mainUsed()) o.add(S.style); if (sel.wanted && S.sub === 'look') o.add(S.subLook); if (sel.wanted && S.back === 'look') o.add(S.backLook); return [...o]; }, looksInUse = () => idsInUse().map(lookOf).filter(Boolean);
const styleOf = () => looksInUse()[0] || null, needDepth = () => looksInUse().some((s) => s.depth);
// What the cut-out works on: a person to begin with, or anything picked with the selection tools.
const sel = new Selection({ S, $, el, slider, seg, toggle, toast, fail, moment, analysis, quickAnalysis, matteFor, unpack, greyTo, tfKey, status: (t, l) => status(t, l), stop: () => stop(), refresh: () => refresh(), changed: () => settingsChanged(), rate: () => tick(), active: () => S.sub !== 'keep' || S.back !== 'keep' || S.cut > 0, locked: () => !!(exporting || recutting), drawn: () => !!styleOf() });
const needMask = () => !S.bypass && sel.wanted, needMatte = () => !S.bypass && sel.needsMatte, needRead = () => !!styleOf() || (!S.bypass && sel.needsRegions);
const drawTime = (t) => styleOf() ? Math.floor(t * S.v.dps + 1e-4) / S.v.dps : t;
/** The project frame for a moment: { at, tf, key } */
function moment(t) { const at = S.seq.at(drawTime(t)); if (!at) return null; const tf = tfAt(at.shot, at.local); return { at, tf, key: `${at.frame}|${tfKey(tf)}` }; }
async function picture(m, w = W, h = H) { const c = makeCanvas(w, h); place(c.getContext('2d', { alpha: false }), await m.at.shot.clip.bitmap(m.at.frame), w, h, m.tf); return c; }

const analysed = (m) => { const a = m.at.shot.clip.an.get(m.key), q = rank(); return !!a && a.q >= q && (!!a.depth || !q || !needDepth()); };
const KEYPART = { hair: 3, face: 3, hand: 3, arm: 1.6, top: 1.5, dress: 1.4, pants: 1.2, leg: 1.2, shoe: 2.4, bag: 2, hat: 2, glasses: 0, sky: 0, ground: 0, road: 0, water: 0, wall: 0, building: .5 };
function partsOf(labels, regions, w, h) { const a = new Float64Array(256 * 3); for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += 3) { const i = labels[y * w + x] * 3; a[i]++; a[i + 1] += x; a[i + 2] += y; } return regions.map((r) => ({ key: r.kind.length * 7 + (r.person ?? 9) * 31 + r.kind.charCodeAt(0), kind: r.kind, weight: KEYPART[r.kind] ?? 1, area: a[r.id * 3] * 9 / (w * h), x: a[r.id * 3 + 1] / (a[r.id * 3] || 1), y: a[r.id * 3 + 2] / (a[r.id * 3] || 1) })).filter((p) => p.weight > 0); }

// Reading a drawing (which part is what) takes far longer than drawing it, so several are read at the same time, each in a worker of its own.
let coarse = false; // the fine region finder did not load, so the quick one reads the drawings until it does
const RANK = { draft: 0, normal: 1, best: 2 }, rank = () => coarse ? 0 : RANK[S.quality], cores = navigator.hardwareConcurrency || 4, pool = [{ a: analyser, on: true }], queueing = [];
let draftChain = Promise.resolve(), poolReady = null; const inflight = new Map();
const freeWorker = () => { const p = pool.find((x) => x.on && !x.busy); if (p) { p.busy = true; return p; } return new Promise((r) => queueing.push(r)); }, release = (p) => { const n = queueing.shift(); if (n) n(p); else p.busy = false; };
/** How many workers read a clip. On the graphics card two or three keep it busy; without one, it is about one for every processor core that can be spared. */
const poolSize = () => { const q = new URLSearchParams(location.search).get('workers'); if (q) return +q; const room = Math.max(1, Math.floor((navigator.deviceMemory || 8) / 2)); return Math.max(1, Math.min(room, analyser.info?.backend === 'webgpu' ? (cores >= 8 ? 3 : 2) : Math.min(5, cores - 1))); };
const morePool = () => poolReady ||= (async () => { await analyser.init((p) => status(p.text, true)); const n = poolSize(); status(''); for (let i = pool.length; i < n; i++) { const p = { a: new Analyser('./seg-worker.js?threads=1'), on: false }; pool.push(p); p.a.init().then(() => { p.on = true; p.busy = true; release(p); }).catch(() => { /* the others carry on without it */ }); } })().catch((e) => { poolReady = null; if (rank()) goCoarse(e); });
function goCoarse(e) { if (coarse) return; console.warn(e); coarse = true; note(`This is the quick version. For finer edges Boil needs a bigger file, and ${/download stopped/.test(e.message) ? e.message.replace(/^.*?the download/, 'the download') : 'it did not load.'}`, 'try again', () => { coarse = false; poolReady = null; for (const c of S.clips) for (const [k, a] of c.an) if (!a.q) c.an.delete(k); refresh(); }); }
/** Regions, faces and parts of a moment, as good as the quality switch asks for; worked out once, kept packed. */
async function analysis(m, q = rank()) {
  const { clip } = m.at.shot, deep = needDepth() && q > 0, good = () => { const a = clip.an.get(m.key); return a && a.q >= q && (a.depth || !deep) ? a : null; }; if (good()) return good(); const k = [clip.id, clip.rev, m.key, deep, q].join('#'), rev = clip.rev; if (inflight.has(k)) return inflight.get(k);
  const keepIt = async (labels, regions, faces, depth, level = q) => { const a = { q: level, labels: await pack(labels), w: W, h: H, regions, faces, depth: depth ? await pack(depth) : null, parts: partsOf(labels, regions, W, H) }; if (clip.rev === rev) { clip.an.set(m.key, a); drawScrub(); } return a; };
  const draft = async () => { const w = Math.round(Math.min(1, 640 / Math.max(W, H)) * W / 2) * 2, h = Math.round(w * H / W / 2) * 2, a = await quickAnalysis(m, { w, h }), k = W / w; return keepIt(up(a.labels, w, h, W, H), a.regions, a.faces.map((f) => f.map(([x, y]) => [x * k, y * k])), null, 0); };
  const inTurn = () => draftChain = draftChain.catch(() => {}).then(draft);   // the quick finder follows the motion, so it takes the drawings in order
  const full = async () => { try { await analyser.init((p) => status(p.text, true)); await initFaces(); } catch (e) { goCoarse(e); return inTurn(); } const p = await freeWorker(); let r, c; try { if (good()) return good(); c = await picture(m); r = await p.a.segment(await createImageBitmap(c), { depth: deep, quick: q < 2 }); } finally { release(p); } const l = up(r.labels, r.w, r.h, W, H), d = r.depth && up(r.depth, r.w, r.h, W, H); return keepIt(l, r.regions, findFaces(c, l, r.regions, W, H), d); };
  const job = q ? full() : inTurn();
  inflight.set(k, job); try { return await job; } finally { inflight.delete(k); }
}

// Live preview: a small picture and a fast, rough region finder, so that it keeps up with the clip.
const LIVE = [480, 416, 352, 288]; let liveStep = 0, quickLast = null;
const liveSize = () => { const k = Math.min(1, LIVE[liveStep] / Math.max(W, H)); return { w: Math.round(W * k / 2) * 2, h: Math.round(H * k / 2) * 2 }; };
// Face points for the live preview come from a worker, because finding them would hold up the drawing.
const quickFaces = { id: 0, wait: new Map(), init() { return this.ready ||= new Promise((ok, bad) => { const w = this.w = new Worker(new URL('./face-worker.js', import.meta.url)); w.onerror = (e) => bad(new Error('The face finder could not start: ' + (e.message || 'worker error'))); w.onmessage = ({ data: m }) => { if (m.type === 'ready') return ok(); if (m.id == null) return bad(new Error(m.message)); this.wait.get(m.id)?.(m.faces || []); this.wait.delete(m.id); }; w.postMessage({ type: 'init' }); }).catch((e) => { this.ready = null; this.w?.terminate(); throw e; }); }, find(bitmap, labels, regions) { if (!regions.some((r) => r.kind === 'face')) { bitmap.close(); return []; } return new Promise((ok) => { const id = ++this.id; this.wait.set(id, ok); this.w.postMessage({ type: 'faces', id, bitmap, labels, regions }, [bitmap]); }); } };
let quickReady = null; const startQuick = () => quickReady ||= (async () => { status('getting the live preview ready', true); await Promise.all([quick.init(), quickFaces.init()]); status(''); })().catch((e) => { quickReady = null; status(''); throw e; });
function quickAnalysis(m, size = null) { // size: larger than the preview, for a draft render
  const { clip } = m.at.shot, key = m.key + (size ? '/' + size.w : ''); let p = clip.quick.get(key); if (p) return p;
  p = (async () => { await startQuick(); const { w, h } = size || liveSize(), c = await picture(m, w, h), reset = quickLast?.clip !== clip || quickLast.w !== w || Math.abs(quickLast.frame - m.at.frame) > 8; quickLast = { clip, w, frame: m.at.frame }; const r = await quick.segment(await createImageBitmap(c), { reset, exact: !S.playing && !size }); return { labels: r.labels, w, h, regions: r.regions, faces: await quickFaces.find(await createImageBitmap(c), r.labels, r.regions), parts: partsOf(r.labels, r.regions, w, h) }; })();
  clip.quick.set(key, p); p.catch(() => clip.quick.delete(key)); if (clip.quick.size > 420) clip.quick.delete(clip.quick.keys().next().value); return p;
}

/** Person mattes are worked out for a whole clip in order, because the model remembers the frames before. */
let matteJob = null; async function ensureMattes(clip, cancel, note = '') {
  while (matteJob) { matteJob.cancels.push(cancel); await matteJob.run; } if (clip.mattes?.length === clip.count) return; const j = matteJob = { cancels: [cancel] }; j.run = findPeople(clip, j.cancels, note).finally(() => { matteJob = null; }); return j.run; }
async function findPeople(clip, cancels, note) { let cancel = cancels[0]; busy(`Loading the person finder${note}`, 0, cancel); const r = await matting.init(); status(r.backend === 'webgpu' ? '' : 'no graphics acceleration for cut-outs, so this is slow here'); matting.reset(W, H); const out = []; const t0 = performance.now();
  for (let i = 0; i < clip.count; i++) { for (const c of cancels) c?.check(); cancel = cancels.at(-1); const b = await createImageBitmap(await clip.bitmap(i)); let m = await matting.run(b); if (clip.still) for (let n = 0; n < 3; n++) m = await matting.run(await createImageBitmap(await clip.bitmap(i))); /* it settles over a few frames */ out.push(await pack(new Uint8Array(m.grey))); const left = (performance.now() - t0) / (i + 1) * (clip.count - i - 1) / 1000; busy(`Cutting out people${note}, ${i + 1} of ${clip.count}, ${fmtSeconds(left)} left`, (i + 1) / clip.count, cancel); } clip.mattes = out; status(''); }
/** A grey picture of gw x gh, moved like the shot and resized smoothly. */
function greyTo(g, gw, gh, w, h, tf) { if (!tfKey(tf) && w === gw && h === gh) return g; const s = makeCanvas(gw, gh), d = new ImageData(gw, gh); for (let i = 0, j = 0; i < g.length; i++, j += 4) { d.data[j] = d.data[j + 1] = d.data[j + 2] = g[i]; d.data[j + 3] = 255; } s.getContext('2d').putImageData(d, 0, 0); const c = makeCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true, alpha: false }); place(x, s, w, h, tf); const p = x.getImageData(0, 0, w, h).data, o = new Uint8Array(w * h); for (let i = 0; i < o.length; i++) o[i] = p[i * 4]; return o; }
async function matteFor(m, w, h) {
  const { clip } = m.at.shot; if (clip.mattes) return greyTo(await unpack(clip.mattes[m.at.frame]), W, H, w, h, m.tf);
  if (!S.live) return null; const a = await quickAnalysis(m), who = new Uint8Array(256), g = new Uint8Array(a.labels.length); for (const r of a.regions) if (r.person !== undefined && r.person !== null) who[r.id] = 255; for (let i = 0; i < g.length; i++) g[i] = who[a.labels[i]]; return greyTo(g, a.w, a.h, w, h, null); // the rough one: the shot's move is already in it
}

const fillDef = async (id, t) => { const b = BUILTIN.find((f) => f.id === id); if (b) return b; const m = S.media.find((f) => f.id === id); if (!m) return BUILTIN[0]; const bmp = m.still || await m.clip.bitmap(Math.floor(t * m.clip.fps) % m.clip.count); return { kind: 'media', media: bmp, w: bmp.width, h: bmp.height }; };
const up = (l, w, h, w2, h2) => { if (w === w2 && h === h2) return l; const o = new Uint8Array(w2 * h2), X = new Int32Array(w2), F = new Float32Array(w2); for (let x = 0; x < w2; x++) { const q = Math.max(0, (x + .5) * w / w2 - .5); X[x] = Math.min(w - 1, q | 0); F[x] = q - X[x]; }
  for (let y = 0, i = 0; y < h2; y++) { const q = Math.max(0, (y + .5) * h / h2 - .5), y0 = Math.min(h - 1, q | 0), v = q - y0, r0 = y0 * w, r1 = Math.min(h - 1, y0 + 1) * w; for (let x = 0; x < w2; x++, i++) { const x0 = X[x], x1 = Math.min(w - 1, x0 + 1), a = l[r0 + x0], b = l[r0 + x1], c = l[r1 + x0], d = l[r1 + x1]; if (a === b && a === c && a === d) { o[i] = a; continue; }
    const u = F[x], wa = (1 - u) * (1 - v), wb = u * (1 - v), wc = (1 - u) * v, wd = u * v, sa = wa + (b === a ? wb : 0) + (c === a ? wc : 0) + (d === a ? wd : 0), sb = wb + (c === b ? wc : 0) + (d === b ? wd : 0), sc = wc + (d === c ? wd : 0); o[i] = sa >= sb && sa >= sc && sa >= wd ? a : sb >= sc && sb >= wd ? b : sc >= wd ? c : d; } } return o; };
/** Finish one moment on a painter. quick = from the fast region finder. */
async function render(P, t, { w = W, h = H, styleId = S.style, plainCut = false, quick: fast = false } = {}) {
  const m = moment(t); if (!m) return; const base = S.bypass || (sel.showing && !plainCut) ? null : lookOf(styleId), image = await picture(m, w, h), frame = { w, h, image, labels: null, regions: [], faces: [] };
  const n = Math.floor(t * S.v.dps + 1e-4), seed = S.seed * 1000 + n + S.take * 389; // take: which time round the loop
  const inUse = plainCut ? [base] : looksInUse(), clip = m.at.shot.clip, mk = {}; let common = null; for (const s of inUse) await s?.ready?.(); // the magazine waits for its typefaces, so that the first drawing is like the rest
  if (inUse.some(Boolean)) { const a = await (fast ? quickAnalysis(m) : analysis(m)), k = w / a.w; frame.labels = up(fast ? a.labels : await unpack(a.labels), a.w, a.h, w, h); frame.regions = a.regions; frame.faces = k === 1 ? a.faces : a.faces.map((f) => f.map(([x, y]) => [x * k, y * k])); if (a.depth) frame.depth = up(await unpack(a.depth), a.w, a.h, w, h); common = { original: S.colours === 'video' ? { vivid: S.v.vivid } : null, seed, wobble: wobbleOf(clip), palette: PALETTES[S.pal][1], bumps: bumps(a.parts.map((p) => ({ ...p, x: p.x * k, y: p.y * k })), S.v.reshape, seed, w, h, wobbleOf(clip)) }; }
  // A picture comes back to where it began at the end of its loop. While something is being selected it holds still.
  const turn = clip.still && clip.move > 0 && !S.bypass && !sel.showing ? m.at.local / clip.len * 2 * Math.PI : null, sway = turn === null ? null : [Math.cos(turn), Math.sin(turn), clip.move, (clip.id * 13.37) % 97];
  /** What the painter needs for one look. Each look keeps its colours for as long as was set for that look. */
  const look = (id, main) => mk[id] ||= (() => { const b = common && lookOf(id); if (!b) return { style: null, opt: { seed }, key: null }; const hold = main ? S.v.hold : holdOf(id), opt = { ...common, colourSeed: hold > 1 ? S.seed * 1000 + (hold > 24 ? 0 : Math.floor(n / hold)) : undefined, shuffle: S.v.shuffle * (b.shuffle ?? 1) }; return { style: tune(b, S.v), opt, key: [id, faceOf(id), S.quality, m.key, clip.id, clip.rev, w, h, fast, seed, hold, S.pal, S.colours, sway, JSON.stringify(S.v)].join() }; })();
  if (P === painter) sel.now = { i: m.at.frame, tf: m.tf }; const layers = needMask() && !plainCut ? await sel.layersFor(m, w, h, fast) : null, ft = drawTime(t);
  const part = async (mode, id, list) => ({ mode, look: mode === 'look' ? look(id) : null, fill: mode === 'fill' ? await fillDef(pick(list, ft, S.swap), t) : null });
  return compose(P, { frame, look: look(base ? styleId : 'none', true), sway, select: layers ? { layers, flip: sel.inv, show: sel.showing } : null, time: styleOf() ? ft : Math.floor(t * 24) / 24, subject: await part(S.sub, S.subLook, S.fillsA), back: await part(S.back, S.backLook, S.fillsB), feather: S.feather, shift: S.shift, cut: S.cut });
}

// Finished drawings are kept as pictures, so that a second pass through the clip plays at full speed.
const kept = new Map(); let keptFor = '';
const signature = () => JSON.stringify([coarse, S.bypass || S.style, S.subLook, S.backLook, S.faceBy, S.pal, S.colours, S.take, S.v, S.wobP, S.seed, S.quality, S.sub, S.back, S.fillsA, S.fillsB, S.swap, S.feather, S.shift, S.cut, sel.sig(), W, H, S.seq.shots.map((s) => [s.clip.id, s.clip.rev, !!s.clip.mattes, s.in, s.out, s.tf, s.ease, s.clip.move])]);
async function showKept(sig, i) { if (sig !== keptFor) { keptFor = sig; kept.clear(); } const b = kept.get(i); if (!b) return false; const bmp = await createImageBitmap(b); painter.size(bmp.width, bmp.height); const x = painter.tex(bmp.width, bmp.height, { data: bmp }); painter.present(painter.pass('copy', painter.target('kept'), { uA: x })); painter.gl.deleteTexture(x); bmp.close(); return true; }
function keepDrawing(sig, i, w, h) { if (kept.size >= 700) return; const c = makeCanvas(w, h); c.getContext('2d').drawImage(painter.canvas, 0, 0, w, h); c.convertToBlob({ type: 'image/jpeg', quality: .93 }).then((q) => { if (sig === keptFor) kept.set(i, q); }); }
async function renderKept(t, i) { if (!styleOf() || S.sub === 'fill' || S.back === 'fill') return render(painter, t); const sig = signature(); if (await showKept(sig, i)) return; const t0 = performance.now(); await render(painter, t); painter.gl.flush(); if (performance.now() - t0 > 30) keepDrawing(sig, i, W, H); }

// ---- stage ----
// Paused in live mode, the quick drawing shows at once and is replaced by the full one when that is ready.
let want = 0, showing = false, wake = null, fresh = true;
function refresh() { want++; wake?.(); if (!showing) loop(); }
const changed = (at) => new Promise((r) => { if (at !== want) r(true); else wake = () => r(true); });
async function loop() {
  showing = true; let at = -1;
  while (at !== want && !S.playing && !exporting) {
    at = want; if (!S.clips.length) break;
    try {
      const m = moment(S.t); if (fresh) { fresh = false; await render(painter, S.t, { styleId: 'none', plainCut: true }); } // the video frame itself, until the first drawing is there
      if (!S.live && needMatte()) for (const c of new Set(S.seq.shots.map((s) => s.clip))) if (!c.mattes) { const cancel = new Cancel(); await ensureMattes(c, cancel); busy(null); } if (at !== want) continue;
      if (needRead() && !analysed(m)) {
        if (S.live) { led('ledLive', true); await render(painter, S.t, { quick: true, ...liveSize() }); thumbsLater(); if (at !== want || await Promise.race([sleep(450).then(() => false), changed(at)])) continue; status('sharpening this drawing', true); } else busy('Reading the picture', .5);
        if (await Promise.race([analysis(m).then(() => false), changed(at)])) continue; if (S.playing || exporting) break;
      }
      await render(painter, S.t); if (sel.tabOpen && painter.mask) sel.stat(coverage(painter, painter.mask)); led('ledLive', false); status(''); if (!working) busy(null);
    } catch (e) { fail(e); status(''); break; }
  }
  showing = false; if (!S.playing) thumbsLater();
}
const settingsChanged = () => { keep(); knobs.face?.(); refresh(); };
function setTime(t) { const d = S.seq.duration; S.t = d ? clamp(t, 0, d - 1e-3) : 0; $('clock').textContent = S.t.toFixed(1); $('duration').textContent = `${d.toFixed(1)} s`; $('scrub').setAttribute('aria-valuetext', `${S.t.toFixed(1)} seconds`); drawScrub(); if (d && still() !== wobKnob) { wobKnob = still(); knobs.wobble?.(); } }
function drawScrub() { const c = $('scrub-c'), r = c.getBoundingClientRect(), k = devicePixelRatio || 1; if (!r.width) return; if (c.width !== Math.round(r.width * k)) { c.width = Math.round(r.width * k); c.height = Math.round(r.height * k); } const g = c.getContext('2d'), d = S.seq.duration, light = document.body.dataset.ui === 'light'; g.clearRect(0, 0, c.width, c.height); if (!d) return; const n = Math.max(1, Math.round(d * S.v.dps)), w = c.width / n;
  if (styleOf()) for (let i = 0; i < n; i++) { const m = moment((i + .01) / S.v.dps); g.fillStyle = m && analysed(m) ? (light ? '#4fae7a' : '#2f7a52') : light ? '#c4c4bf' : '#2e2f33'; g.fillRect(i * w, c.height * .36, Math.max(1, w - Math.min(2, w * .3)), c.height * .28); }
  g.fillStyle = '#8b6cff'; for (const x of S.seq.cuts()) g.fillRect(x / d * c.width - k, 0, 2 * k, c.height); g.fillStyle = light ? '#1b1b1d' : '#39ff88'; g.fillRect(clamp(S.t / d * c.width - k, 0, c.width - 2 * k), 0, 2 * k, c.height); }
{ const s = $('scrub'); const go = (e) => { const r = s.getBoundingClientRect(); setTime((e.clientX - r.left) / r.width * S.seq.duration); refresh(); }; s.onpointerdown = (e) => { s.setPointerCapture(e.pointerId); stop(); go(e); s.onpointermove = go; }; s.onpointerup = s.onpointercancel = () => { s.onpointermove = null; }; }
const tick = () => styleOf() ? S.v.dps : 24; const step = (n) => { stop(); setTime((Math.floor(S.t * tick() + 1e-4) + n + .01) / tick()); refresh(); };
$('btn-prev').onclick = () => step(-1); $('btn-next').onclick = () => step(1);
const playIcon = (on) => { $('btn-play').textContent = on ? '\u275a\u275a' : '\u25b6\ufe0e'; $('btn-play').setAttribute('aria-label', on ? 'Pause' : 'Play'); };
const stop = () => { if (!S.playing) return; S.playing = false; playIcon(false); led('ledLive', false); status(''); };
const drawings = () => { const r = tick(), n = Math.round(S.seq.duration * r), o = []; for (let i = 0; i < n; i++) { const m = moment((i + .01) / r); if (m) o.push(m); } return o; };
const allRead = () => (!needMatte() || S.seq.shots.every((s) => s.clip.mattes)) && (!needMask() || sel.followed) && (!needRead() || drawings().every(analysed));
async function prepare(cancel) { if (needMatte()) for (const c of new Set(S.seq.shots.map((s) => s.clip))) await ensureMattes(c, cancel); if (needMask()) await sel.ready(cancel, busy); if (!needRead()) return; const todo = drawings().filter((m) => !analysed(m)); if (!todo.length) return; if (rank() && todo.length > 2) await morePool(); let at = 0, done = 0, bad = null; const from = performance.now();
  const lane = async () => { while (at < todo.length && !bad) { const m = todo[at++]; try { cancel?.check(); await analysis(m); } catch (e) { bad ||= e; return; } done++; busy(`Reading the picture, ${done} of ${todo.length} drawings, ${fmtSeconds((performance.now() - from) / done * (todo.length - done) / 1000)} left`, done / todo.length, cancel); } };
  await Promise.all(Array.from({ length: rank() ? Math.max(pool.length, 1) + 1 : 1 }, lane)); if (bad) throw bad; busy(null); status(''); }
const nextFrame = () => new Promise((r) => { const k = setTimeout(r, 120); requestAnimationFrame(() => { clearTimeout(k); r(); }); });
async function play() {
  if (S.playing) { stop(); return refresh(); } if (!S.clips.length || exporting) return; const live = S.live && !allRead(), cancel = new Cancel();
  try { if (live) await startQuick(); else { busy('Getting ready', 0, cancel); await prepare(cancel); busy(null); } } catch (e) { return fail(e); }
  if (S.playing) return; S.playing = true; wake?.(); playIcon(true); led('ledLive', live); let last = performance.now(), shown = -1, cost = 0, slow = 0, told = last, count = 0, look = ''; const px = new Uint8Array(4);
  while (S.playing) {
    const now = performance.now(); let t = S.t + Math.min(live ? .6 : .2, (now - last) / 1000); last = now; if (t >= S.seq.duration) { t = 0; if (live && cost && cost < 700 / S.v.dps) S.take++; } setTime(t);
    const rate = !styleOf() || (!live && S.sub === 'fill') ? 24 : S.v.dps, i = Math.floor(t * rate);
    if (i !== shown) { shown = i; try {
      if (!live || (!needRead() && !needMatte())) await renderKept(S.t, i);
      else if (await showKept(signature() + 'live', i)) count++; else {
        // the next two drawings are read in the workers while this one is being drawn
        const gap = Math.max(1, Math.ceil(cost * rate / 1000)), ahead = [1, 2].map((n) => moment(((i + n * gap + .01) / rate) % S.seq.duration)).filter(Boolean); await quickAnalysis(moment(S.t)); for (const m of ahead) quickAnalysis(m).catch(() => {});
        const t0 = performance.now(), z = liveSize(), sig = keptFor, looks = [S.style, S.sub, S.subLook, S.back, S.backLook].join(); await render(painter, S.t, { quick: true, ...z }); painter.gl.readPixels(0, 0, 1, 1, painter.gl.RGBA, painter.gl.UNSIGNED_BYTE, px); // waits for the graphics card, so the time is the real one
        const ms = performance.now() - t0; count++; if (ms > 700 / rate && sig === signature() + 'live') keepDrawing(sig, i, z.w, z.h); if (look !== looks) { look = looks; cost = slow = 0; } else cost = cost ? cost * .7 + ms * .3 : ms; // the first drawing of a look also builds its shaders, so it does not count
         if (cost > 900 / rate) { if (++slow > 3 && liveStep < LIVE.length - 1) { liveStep++; slow = 0; cost = 0; } } else slow = 0;
      }
      if (live && now - told > 1000) { const { w, h } = liveSize(); status(`live preview · ${w} × ${h} · ${Math.max(1, Math.round(count * 1000 / (now - told)))} drawings a second`); told = now; count = 0; }
    } catch (e) { stop(); fail(e); } }
    await nextFrame();
  }
}
$('btn-play').onclick = play;

// ---- look thumbnails: every look drawn from the frame on the stage ----
let thumbT = 0, thumbRun = 0; function thumbsLater() { clearTimeout(thumbT); thumbT = setTimeout(drawThumbs, 350); }
let thumbKey = ''; const thumbBox = () => $('styles').offsetParent !== null;
async function drawThumbs() { if (!S.clips.length || S.playing || working || exporting || S.bypass || !thumbBox()) return; const m = moment(S.t), full = m.at.shot.clip.an.has(m.key), key = [m.at.shot.clip.id, m.at.shot.clip.rev, m.key, S.pal, S.colours, S.v.vivid, S.v.detail, S.seed, S.v.shuffle, JSON.stringify(S.faceBy)].join(); if (key === thumbKey || !(full || S.live)) return; const run = ++thumbRun; if (!full) try { await quickAnalysis(m); } catch { return; } const k = 360 / Math.max(W, H), w = Math.round(W * k), h = Math.round(H * k);
  for (const s of STYLES) { if (run !== thumbRun || S.playing || working || exporting) return; try { await render(thumbs, S.t, { w, h, styleId: s.id, plainCut: true, quick: !full || (!!s.style?.depth && S.live) }); if (run !== thumbRun) return; const r = Math.max(180 / w, 180 / h); for (const c of document.querySelectorAll(`[data-id="${s.id}"] canvas`)) c.getContext('2d').drawImage(thumbs.canvas, (180 - w * r) / 2, (180 - h * r) * .3, w * r, h * r); } catch (e) { console.warn('thumbnail', s.id, e.message); } await sleep(0); } thumbKey = key; }

// ---- clips ----
const picker = el('input', { type: 'file', accept: 'video/*,image/*', multiple: true, hidden: true }), picker2 = el('input', { type: 'file', accept: 'video/*,image/*', multiple: true, hidden: true }); document.body.append(picker, picker2);
$('btn-open').onclick = $('btn-add').onclick = () => picker.click(); picker.onchange = () => { addFiles([...picker.files]); picker.value = ''; };
let demoing = false; $('btn-demo').onclick = async () => { if (demoing) return; demoing = true; try { const r = await bytes(new URL('media/demo.mp4', location.href)).catch(() => { throw new Error('The demo clip did not load. Check the connection and try again.'); }); await addFiles([new File([r], 'demo mask.mp4', { type: 'video/mp4' })], true); } catch (e) { fail(e); } demoing = false; };
let dragT; const dragEnd = () => document.body.classList.remove('drag');
addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('drag'); clearTimeout(dragT); dragT = setTimeout(dragEnd, 600); });
addEventListener('drop', (e) => { e.preventDefault(); dragEnd(); const all = [...e.dataTransfer.files], v = all.filter((f) => f.type.startsWith('video') || /\.(mp4|mov|webm|m4v)$/i.test(f.name) || isPicture(f)); if (v.length) addFiles(v); else if (all.length) toast('That is not a video or a picture.', true); });
const RATIOS = { '9:16': 9 / 16, '4:5': 4 / 5, '1:1': 1, '4:3': 4 / 3, '16:9': 16 / 9 };
const outSize = () => { $('outSize').textContent = `${Math.round(W * S.size / 2) * 2} × ${Math.round(H * S.size / 2) * 2}`; $('monitor').style.setProperty('--ar', W / H); };
// 'clip shape' takes the shape of the first clip, or of the one the user picked. The others are cropped to fill it, and the source panel says so.
let shapeFrom = null; const ratioOf = (c) => clamp(c.srcW / c.srcH, 9 / 16, 16 / 9), shapeClip = () => S.clips.includes(shapeFrom) ? shapeFrom : S.clips[0];
const autoSize = () => frameFor(S.clips.length ? ratioOf(shapeClip()) : 16 / 9);
let recutting = null; // while the frames are cut again nothing else may change the clips
function reload() { return recutting ||= (async () => { stop(); busy('Fitting the clips to the new shape', 0); try { for (const c of [...S.clips, ...S.media.map((m) => m.clip).filter(Boolean)]) if (c.w !== W || c.h !== H) await loadClip(c); busy(null); } catch (e) { fail(e); } recutting = null; clipsChanged(); })(); }
/** After a clip has gone or another one sets the shape: cut the frames again if the shape is a new one. */
async function reshape() { if (S.aspect === 'auto' && S.clips.length) { const [w, h] = autoSize(); if (w !== W || h !== H) { stop(); setSize(w, h); return reload(); } } clipsChanged(); }
async function addFiles(files, demo = false) { if (!files.length || exporting) return; coarse = false; await recutting; stop(); if (!demo && S.clips.length && S.clips.every((c) => c.demo)) S.clips = []; // the demo makes room for the user's own video
  let last = null; const cancel = new Cancel(); if (S.live) startQuick().catch(() => {}); try { for (const f of files) { const c = new Clip(f); c.demo = demo; if (c.still) { c.len = S.loop; c.move = S.move; last = c; } if (!S.clips.length && S.aspect === 'auto') { const v = await (c.still ? openPicture : openVideo)(f); setSize(...frameFor(clamp(v.width / v.height, 9 / 16, 16 / 9))); v.close(); } await loadClip(c, cancel); S.clips.push(c); } } catch (e) { fail(e); if (!S.clips.length) return clipsChanged(); clipsChanged(); return; } busy(null); if (last) { chosen = last; trimRow(last); } clipsChanged(); } // a new picture shows its loop slider straight away
const loadClip = (c, cancel) => c.load({ length: c.len || S.maxLen, start: c.from || 0, cancel, onProgress: (i, n) => busy(`Loading ${c.name}, frame ${i} of ${n}`, i / n, cancel) });
let chosen = null;
function clipsChanged(same) {
  if (!same) S.seq.reset(S.clips); const on = S.clips.length > 0; $('drop').hidden = on; on ? $('welcomeV').pause() : playWelcome(); $('view').hidden = !on; if (!S.clips.includes(chosen)) { chosen = null; $('trim').hidden = true; } $('btn-add').hidden = !on; outSize();
  for (const id of ['btn-play', 'btn-prev', 'btn-next', 'btn-render', 'btn-still']) $(id).disabled = !on;
  $('bin').replaceChildren(...S.clips.map((c) => { const pic = el('span', { className: 'pic' }); pic.style.backgroundImage = `url(${c.thumb})`; const n = el('button', { className: 'qn' + (c === chosen ? ' on' : ''), title: c.still ? `${c.name}: how long the loop is, and how much it moves` : `${c.name}: choose which part is used` }, pic, el('span', { className: 'nm', textContent: c.name }), el('output', { textContent: `${c.duration.toFixed(1)} s` })), x = el('button', { className: 'x', textContent: '\u00d7', title: `Remove ${c.name}` }); x.setAttribute('aria-label', x.title); c.told = n.lastChild; if (c === chosen) n.classList.add('on');
    x.onclick = () => { stop(); if (exporting || recutting) return; working?.cancel(); S.clips = S.clips.filter((q) => q !== c); reshape(); }; n.onclick = () => { if (chosen === c) { chosen = null; $('trim').hidden = true; } else { chosen = c; trimRow(c); let a = 0; for (const s of S.seq.shots) { if (s.clip === c) break; a += s.out - s.in; } setTime(a); refresh(); } for (const q of document.querySelectorAll('.qn')) q.classList.toggle('on', q === n && chosen === c); }; return el('div', { className: 'qrow' }, n, x); }));
  const cut = S.clips.find((c) => Math.abs(Math.log(ratioOf(c) / (W / H))) > .12), note = $('cropped'); note.hidden = !cut; if (cut) { note.firstChild.textContent = `${cut.name} is cropped to fit this shape`; note.lastChild.onclick = () => { if (exporting || recutting) return; shapeFrom = cut; S.aspect = 'auto'; $('aspect').value = 'auto'; reshape(); }; }
  if (S.clips.some((c) => !c.len && c.srcDuration > S.maxLen + .5)) toast(`Long clips start with their first ${S.maxLen} seconds, to keep things quick. Press the clip under clips to use up to ${LONGEST / 60} minutes.`);
  setTime(Math.min(S.t, S.seq.duration)); sel.clipsChanged(S.clips); match.update(); thumbKey = ''; fresh = !same; refresh();
}
// A still picture: how long its loop is and how much it moves. Neither needs the picture to be read again.
function loopRow(h, c) {
  const many = S.clips.filter((q) => q.still).length > 1, all = el('button', { className: 'wide', type: 'button', textContent: 'use for all pictures', hidden: !many });
  const put = (list) => { if (exporting) return; for (const q of list) { q.len = S.loop; q.move = S.move; if (q.told) q.told.textContent = `${q.duration.toFixed(1)} s`; } if (!S.seq.custom) S.seq.reset(S.clips); setTime(Math.min(S.t, S.seq.duration)); settingsChanged(); };
  h.replaceChildren(el('span', { className: 'eyebrow', textContent: 'loop of the picture' })); S.loop = c.len; S.move = c.move;
  slider(h, { id: 'loop', name: 'length', min: 1, max: 20, step: .5, value: 3, unit: ' s' }, () => c.len, (v) => { S.loop = v; put([c]); });
  slider(h, { id: 'move', name: 'movement', min: 0, max: 1, step: .05, value: .15, pct: 1 }, () => c.move, (v) => { S.move = v; put([c]); });
  all.onclick = () => { put(S.clips.filter((q) => q.still)); toast('All pictures have this loop now.'); }; h.append(all);
}
// Which part of a clip is used. Shown under the clips when one is pressed.
const LONGEST = matchMedia('(pointer: coarse) and (hover: none)').matches ? 120 : 300; // seconds of one clip. Frames are kept packed, about 160 MB a minute: a computer has room for five minutes, a phone for two
function trimRow(c) { const h = $('trim'); h.hidden = false; if (c.still) return loopRow(h, c); h.replaceChildren(el('span', { className: 'eyebrow', textContent: 'part of the clip' })); let from = c.from || 0, len = c.len || Math.min(S.maxLen, c.srcDuration), t; const apply = () => { clearTimeout(t); t = setTimeout(async () => { stop(); c.from = Math.min(from, Math.max(0, c.srcDuration - .5)); c.len = Math.min(len, c.srcDuration - c.from); const cancel = new Cancel(); try { await loadClip(c, cancel); busy(null); } catch (e) { fail(e); } clipsChanged(); }, 700); }; slider(h, { id: 'from', name: 'start', min: 0, max: Math.max(.1, c.srcDuration - .5).toFixed(1), step: .1, value: 0, unit: ' s' }, () => from, (v) => { from = v; apply(); }); slider(h, { id: 'len', name: 'length', min: .5, max: Math.min(LONGEST, Math.max(.6, c.srcDuration)).toFixed(1), step: c.srcDuration > 60 ? .5 : .1, value: Math.min(S.maxLen, c.srcDuration), unit: ' s' }, () => len.toFixed(1), (v) => { len = v; apply(); }); }

// ---- controls. Each one carries _reset, which a right-click calls ----
const knobs = {};
function seg(host, items, get, set, def = items[0][0]) { const paint = () => { for (const b of host.children) b.setAttribute('aria-pressed', get() === b._id); }; host.replaceChildren(...items.map(([id, name]) => { const k = el('button', { type: 'button', textContent: name }); k._id = id; k.onclick = () => { if (get() !== id) { set(id); paint(); } }; return k; })); host._reset = () => { if (get() !== def) { set(def); paint(); } }; paint(); return paint; }
let wobKnob = null; const clipNow = () => S.clips.length ? moment(S.t)?.at.shot.clip : null, still = () => !!clipNow()?.still, wobbleOf = (clip) => clip?.still ? S.wobP : S.v.wobble; // a picture starts calmer than a video, and each keeps its own setting
function slider(host, c, get, set) {
  const show = (v) => c.show ? c.show(+v) : c.pct ? `${Math.round(v * 100)}%` : `${+(+v).toFixed(2)}${c.unit || ''}`, i = el('input', { type: 'range', autocomplete: 'off', min: c.min, max: c.max, step: c.step }), o = el('output'), w = el('label', { className: 'control' }, el('span', { className: 'control-top' }, el('span', { textContent: c.name }), o), i), def = c.value ?? get();
  const paint = () => { o.textContent = show(i.value); i.style.setProperty('--pct', `${(i.value - c.min) / ((c.max - c.min) || 1) * 100}%`); }; i.value = get(); i.setAttribute('aria-label', c.name); i.oninput = () => { paint(); set(+i.value); }; w._reset = () => { i.value = c.def ? c.def() : def; i.oninput(); }; knobs[c.id] = () => { i.value = get(); paint(); }; paint(); host.append(w); return i;
}
function choice(sel, items, get, set, def = items[0][0]) { sel.replaceChildren(...items.map(([v, n]) => el('option', { value: v, textContent: n }))); sel.value = get(); sel.onchange = () => set(sel.value); sel._reset = () => { if (sel.value === String(def)) return; sel.value = def; sel.onchange(); }; }
function toggle(b, get, set, def) { const paint = () => b.setAttribute('aria-checked', !!get()), put = (v) => { set(v); paint(); }; b.onclick = (e) => { e.preventDefault(); put(!get()); }; b.closest('label').onclick = (e) => { if (e.target !== b) b.click(); }; b._reset = b.closest('label')._reset = () => put(def); paint(); }
addEventListener('pageshow', () => { const all = () => { for (const k of Object.values(knobs)) k?.(); }; all(); setTimeout(all); }); // a browser that comes back to the page moves the sliders to where they were; the settings win
document.addEventListener('contextmenu', (e) => { if (e.pointerType === 'touch' && e.target.type === 'range') return; for (let n = e.target; n instanceof Element; n = n.parentElement) if (n._reset) { e.preventDefault(); n._reset(); return; } });

const palPaint = () => { for (const b of $('pal').children) b.setAttribute('aria-pressed', b._id === S.pal); };
const deal = () => { S.seed = 1 + Math.floor(Math.random() * 9000); settingsChanged(); };
function ui() {
  const LET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  $('styles').replaceChildren(...STYLES.map((s, i) => { const th = el('span', { className: 'thumb' }, el('canvas', { width: 180, height: 180 }), el('span', { className: 'num', textContent: LET[i] })); th.style.backgroundImage = 'url(media/looks.webp)'; th.style.backgroundSize = `${STYLES.length * 100}% 100%`; th.style.backgroundPosition = `${i / (STYLES.length - 1) * 100}% 0`; const b = el('button', { className: 'preset', type: 'button', title: s.name }, th, el('span', { className: 'caption' }, el('strong', { textContent: s.name }))); b.dataset.id = s.id; const on = () => { for (const n of $('styles').children) { n.classList.toggle('selected', n.dataset.id === S.style); n.setAttribute('aria-pressed', n.dataset.id === S.style); } }; b.onclick = () => { S.style = s.id; if (S.bypass) bypass(); if (s.style) { S.v.hold = holdOf(s.id); knobs.hold?.(); } on(); if (S.clips.length && !mainUsed()) toast('Both sides of the selection have a look of their own. Change them in the cut out tab.'); drawScrub(); settingsChanged(); if (!S.clips.length) $('btn-demo').click(); }; if (s.id === S.style) { b.classList.add('selected'); b.setAttribute('aria-pressed', true); } else b.setAttribute('aria-pressed', false); return b; }));
  const by = (id) => CONTROLS.find((c) => c.id === id), put = (host, ids) => { for (const id of ids) slider($(host), id === 'hold' ? { ...by(id), def: () => STYLES.find((s) => s.id === S.style)?.style?.hold ?? 1 } : id === 'wobble' ? { ...by(id), def: () => still() ? .3 : 1 } : by(id), () => id === 'wobble' ? wobbleOf(clipNow()) : S.v[id], (v) => { if (id === 'wobble' && still()) S.wobP = v; else S.v[id] = v; if (id === 'hold') S.holdBy[S.style] = v; drawScrub(); settingsChanged(); }); };
  // the way a face is drawn, for the looks that have two; it goes with the look, like how long colours are held
  { const both = () => (S.bypass ? [S.style] : idsInUse()).filter((id) => plainLook(id)?.face), first = () => both()[0] || S.style, host = $('faces'), paint = seg(host, [['photo', 'from the video'], ['drawn', 'simple drawn']], () => faceOf(first()), (v) => { for (const id of both()) S.faceBy[id] = v; settingsChanged(); }); host._reset = () => { for (const id of both()) delete S.faceBy[id]; settingsChanged(); };
    host.children[0].title = 'Eyes, nose and mouth are drawn from the light and dark of the video, so it looks like the person'; host.children[1].title = 'Simple eyes, brows and a mouth, like a cartoon'; knobs.face = () => { $('g-face').hidden = !both().length; paint(); }; knobs.face(); }
  put('g-time', ['dps']); put('g-hand', ['detail', 'wobble', 'line', 'mark', 'reshape']); put('g-vivid', ['vivid']); put('g-colour', ['shuffle', 'hold']); const colourUi = () => { const v = S.colours === 'video'; $('g-vivid').hidden = !v; $('g-new').hidden = $('crayons').hidden = v; $('colour-note').textContent = v ? 'The shadow, middle and light colours of every piece come from your video, mixed again by eye for each drawing. Pencil, charcoal and brush ink keep their own ink.' : 'Every piece gets a colour from a small box of crayons. Colour change sets how far it goes from the video, hold for how many drawings it stays.'; };
  const paintColours = seg($('colours'), [['new', 'new colours'], ['video', 'video colours']], () => S.colours, (v) => { S.colours = v; colourUi(); settingsChanged(); }); knobs.colours = () => { paintColours(); colourUi(); }; colourUi(); $('btn-deal').onclick = deal;
  $('pal').replaceChildren(...PALETTES.map(([name, list], i) => { const sw = el('span', { className: 'sw' }, ...(list || []).slice(0, 9).map((k) => { const s = el('i'); s.style.background = PIG[k]; return s; })), b = el('button', { className: 'pal', type: 'button' }, el('span', { textContent: name }), list ? sw : el('em', { textContent: 'new for every drawing' })); b._id = i; b.onclick = () => { S.pal = i; palPaint(); settingsChanged(); }; return b; })); $('pal')._reset = () => { S.pal = 0; palPaint(); settingsChanged(); }; palPaint();
  const cutUi = () => { $('sub-fills').hidden = S.sub !== 'fill'; $('back-fills').hidden = S.back !== 'fill'; $('sub-looks').hidden = S.sub !== 'look'; $('back-looks').hidden = S.back !== 'look'; drawScrub(); if (S.sub !== 'keep' || S.back !== 'keep') sel.done(); sel.stat(); settingsChanged(); }; sel.attach($('monitor'), $('view')); sel.panel();
  knobs.sub = seg($('sub-mode'), [['keep', 'as is'], ['look', 'look'], ['fill', 'fill'], ['hide', 'remove']], () => S.sub, (v) => { S.sub = v; cutUi(); }); knobs.back = seg($('back-mode'), [['keep', 'as is'], ['look', 'look'], ['fill', 'replace']], () => S.back, (v) => { S.back = v; cutUi(); });
  const lookTiles = (hostId, key, def) => { const h = $(hostId), paint = () => { for (const b of h.children) b.setAttribute('aria-pressed', b.dataset.id === S[key]); }, set = (id) => { S[key] = id; paint(); sel.done(); drawScrub(); settingsChanged(); }; h.replaceChildren(...STYLES.map((s, i) => { const b = el('button', { className: 'fill', type: 'button', title: s.name }, el('canvas', { width: 180, height: 180 }), el('span', { textContent: s.name })); b.dataset.id = s.id; b.style.background = `${i / (STYLES.length - 1) * 100}% 0 / ${STYLES.length * 100}% 100% url(media/looks.webp)`; b.onclick = () => set(s.id); return b; })); h._reset = () => set(def); paint(); };
  lookTiles('sub-looks', 'subLook', 'print'); lookTiles('back-looks', 'backLook', 'pencil');
  const fills = (hostId, key) => { const paint = () => { const all = [...BUILTIN, ...S.media]; $(hostId).replaceChildren(...all.map((f) => { const b = el('button', { className: 'fill', type: 'button', title: f.name }, el('span', { textContent: f.name })); b.style.background = f.thumb ? `center / cover url(${f.thumb})` : f.id === 'static' ? 'repeating-linear-gradient(0deg,#ddd 0 1px,#333 1px 3px)' : f.id === 'ink' ? 'linear-gradient(135deg,#0b2a7a,#e0406b,#f7b63f)' : f.kind === 'dots' ? 'radial-gradient(#1e223c 34%,#fac94b 36%) 0 0/14px 14px' : f.kind === 'stripes' ? 'repeating-linear-gradient(135deg,#e2503c 0 8px,#f8e9cd 8px 16px)' : `rgb(${f.c1})`; b.setAttribute('aria-pressed', S[key].includes(f.id)); b.onclick = () => { const has = S[key].includes(f.id); if (has && S[key].length === 1) return; S[key] = has ? S[key].filter((x) => x !== f.id) : [...S[key], f.id]; paint(); sel.done(); settingsChanged(); }; return b; }), (() => { const a = el('button', { className: 'fill', type: 'button', textContent: '+ clip or photo' }); a.onclick = () => { bin = key; picker2.click(); }; return a; })()); }; paint(); return paint; };
  const pa = fills('fills-a', 'fillsA'), pb = fills('fills-b', 'fillsB'); picker2.onchange = async () => { const files = [...picker2.files]; picker2.value = ''; const cancel = new Cancel(); try { for (const f of files) { const id = 'm' + Date.now() + Math.random(); if (f.type.startsWith('image')) { const b = await createImageBitmap(f); S.media.push({ id, name: f.name, still: b, thumb: URL.createObjectURL(f) }); } else { const c = new Clip(f); await loadClip(c, cancel); S.media.push({ id, name: c.name, clip: c, thumb: c.thumb }); } S[bin] = [...S[bin], id]; } busy(null); } catch (e) { fail(e); } pa(); pb(); settingsChanged(); };
  slider($('g-swap'), { id: 'swap', name: 'swap every', min: .2, max: 4, step: .1, value: 1, unit: ' s' }, () => S.swap, (v) => { S.swap = v; settingsChanged(); });
  const cc = $('cut-controls'); slider(cc, { id: 'feather', name: 'softness', min: .05, max: 1, step: .05, value: .4 }, () => S.feather, (v) => { S.feather = v; sel.done(); settingsChanged(); }); slider(cc, { id: 'shift', name: 'grow or shrink', min: -.4, max: .4, step: .05, value: 0 }, () => S.shift, (v) => { S.shift = v; sel.done(); settingsChanged(); }); slider(cc, { id: 'cutw', name: 'paper border', min: 0, max: 14, step: 1, value: 0, unit: ' px' }, () => S.cut, (v) => { S.cut = v; sel.done(); sel.stat(); settingsChanged(); });
  $('sub-fills').hidden = $('back-fills').hidden = true;
  choice($('aspect'), [['auto', 'clip shape'], ...Object.keys(RATIOS).map((k) => [k, k])], () => S.aspect, async (v) => { S.aspect = v; await recutting; if (S.aspect !== v) return; const c0 = S.clips[0], size = v === 'auto' ? autoSize() : frameFor(RATIOS[v]); setSize(...size); outSize(); if (!c0) return; stop(); await reload(); });
  choice($('size'), [[1, 'standard'], [1.5, 'full hd']], () => S.size, (v) => { S.size = +v; outSize(); keep(); });
  knobs.quality = seg($('quality'), [['draft', 'draft'], ['normal', 'normal'], ['best', 'best']], () => S.quality, (v) => { S.quality = v; keep(); drawScrub(); refresh(); }, 'normal'); ['The quickest. Rough edges, as in the live preview', 'Good edges, several times quicker than best', 'The cleanest edges, and the slowest'].forEach((t, i) => { $('quality').children[i].title = t; });
  toggle($('sound'), () => S.sound, (v) => { S.sound = v; keep(); }, true);
  knobs.preview = seg($('preview'), [[true, 'live'], [false, 'full']], () => S.live, setLive, true); $('preview').children[0].title = 'Plays straight away: small and rough, but it keeps up (L)'; $('preview').children[1].title = 'Reads every drawing first, then plays the finished picture (L)';
  for (const b of $('tabs').children) b.onclick = () => tab(b.dataset.tab);
  $('reset').onclick = () => { for (const n of $('p-' + tabNow).querySelectorAll('*')) n._reset?.(); if (tabNow === 'cut') sel.reset(); };
}
let tabNow = 'draw'; function tab(id) { tabNow = id; for (const b of $('tabs').children) { b.classList.toggle('selected', b.dataset.tab === id); b.setAttribute('aria-selected', b.dataset.tab === id); } for (const k of ['draw', 'colour', 'cut', 'match']) $('p-' + k).hidden = k !== id; sel.open(id === 'cut'); }
async function setLive(v) { S.live = v; keep(); const was = S.playing; stop(); knobs.preview?.(); if (was) { while (S.playing) await sleep(20); await sleep(30); play(); } else refresh(); }
function bypass() { S.bypass = !S.bypass; $('bypass').classList.toggle('on', S.bypass); $('bypass').setAttribute('aria-pressed', S.bypass); drawScrub(); refresh(); }
$('bypass').onclick = bypass;

// ---- saving ----
$('btn-render').onclick = async () => {
  if (exporting) return exporting.cancel(); if (!S.clips.length || recutting) return; stop(); if (S.bypass) bypass(); const cancel = exporting = new Cancel(), key = $('btn-render'); sel.arm(null); sel.quiet = true; wake?.(); key.classList.add('recording'); key.lastChild.textContent = 'stop'; led('ledRec', true, 'r'); let ok = false;
  try { busy('Getting ready', 0, cancel); await prepare(cancel); const w = Math.round(W * S.size / 2) * 2, h = Math.round(H * S.size / 2) * 2, fps = 24, count = Math.max(1, Math.round(S.seq.duration * fps)); const moving = !styleOf() || S.sub === 'fill' || S.back === 'fill'; let last = -1; const t0 = performance.now(); const sup = await exportSupport(w, h, fps); const audio = S.sound ? await mixSound(S.seq).catch(() => null) : null; painter.size(w, h);
    const r = await encodeVideo({ canvas: painter.canvas, fps, count, cancel, support: sup, audio, onProgress: (i) => busy(`Rendering frame ${i} of ${count}, ${fmtSeconds((performance.now() - t0) / i * (count - i) / 1000)} left`, i / count, cancel), drawFrame: async (j) => { const t = (j + .01) / fps, k = moving ? j : Math.floor(t * S.v.dps + 1e-4) + '/' + S.seq.at(drawTime(t)).k; if (k === last) return; last = k; await render(painter, t, { w, h }); } });
    saved = { blob: r.blob, name: `boil_${S.style}_${stamp()}.${r.ext}` }; const v = $('result-v'); if (v.src) URL.revokeObjectURL(v.src); v.src = URL.createObjectURL(r.blob); $('result-note').textContent = `${r.label}, ${w} x ${h}, ${fmtBytes(r.blob.size)}${!audio ? '' : r.sound === 'aac' ? ', with sound' : r.sound ? ', with sound (Opus, some apps cannot play it)' : '. This browser cannot write the sound, so the video is silent'}`; ok = true; busy(null); } catch (e) { fail(e); }
  exporting = null; sel.quiet = false; sel.panel(); key.classList.remove('recording'); key.lastChild.textContent = 'render video'; led('ledRec', false); if (ok) $('viewer').showModal(); refresh();
};
$('btn-save').onclick = () => saved && saveFile(saved.blob, saved.name).then(() => window.jbAfterExport?.()).catch(fail);
$('btn-still').onclick = async () => { if (!S.clips.length || exporting) return; stop(); try { sel.quiet = true; const m = moment(S.t); if (needMatte()) { await ensureMattes(m.at.shot.clip, new Cancel()); busy(null); } if (needMask()) { await sel.ready(null, busy); busy(null); } if (needRead() && !analysed(m)) { busy('Drawing this one', .5); await analysis(m); busy(null); } await render(painter, S.t); const b = await new Promise((r) => painter.canvas.toBlob(r, 'image/png')); await saveFile(b, `boil_${S.style}_${stamp()}.png`); window.jbAfterExport?.(); } catch (e) { fail(e); } sel.quiet = false; refresh(); };
const closeViewer = () => { $('viewer').close(); $('result-v').pause(); }; $('closeViewer').onclick = $('viewerBack').onclick = closeViewer;

// ---- the page: guide, theme, full screen, keys ----
$('help').onclick = () => { $('guide').showModal(); $('guide').scrollTop = 0; }; $('closeGuide').onclick = () => $('guide').close(); for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
document.body.dataset.ui = store.get('boil-ui', 'dark') === 'light' ? 'light' : 'dark'; $('theme').onclick = () => { const t = document.body.dataset.ui === 'light' ? 'dark' : 'light'; document.body.dataset.ui = t; store.set('boil-ui', t); drawScrub(); };
const full = () => document.fullscreenElement ? document.exitFullscreen() : $('monitor').requestFullscreen?.(); $('fullscreen').onclick = full; addEventListener('resize', drawScrub);
const KEYS = { ' ': play, arrowleft: () => step(-1), arrowright: () => step(1), l: () => setLive(!S.live), b: bypass, c: () => { S.colours = S.colours === 'video' ? 'new' : 'video'; knobs.colours(); toast(S.colours === 'video' ? 'Colours from the video' : 'New colours'); settingsChanged(); }, d: () => { if (S.colours === 'video') { S.colours = 'new'; knobs.colours(); } deal(); }, p: () => $('btn-still').click(), r: () => $('btn-render').click(), f: full, i: () => sel.flip(), s: () => sel.show(), '[': () => sel.size(1 / 1.15), ']': () => sel.size(1.15), escape: () => { if (sel.tool) { sel.done(); refresh(); } } };
addEventListener('keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('.jb-menu-wrap,dialog') || /^(SELECT|TEXTAREA)$/.test(e.target.tagName) || (e.target.tagName === 'INPUT' && (e.target.type !== 'range' || e.key.startsWith('Arrow')))) return; const k = e.key.toLowerCase(), f = KEYS[k]; if (!f || (k === ' ' && e.target.tagName === 'BUTTON') || (e.repeat && !k.startsWith('arrow'))) return; if (!S.clips.length && k !== 'f') return; e.preventDefault(); f(); });

// ---- phones: the panels move into a pull-up sheet with one tab per section (as in Mosh and Fault) ----
const mq = matchMedia('(max-width:700px),(orientation:landscape) and (max-height:520px)'); let sheet = null; const q = (s) => document.querySelector(s);
function sheetOn() {
  const left = q('.source-column'), ctl = $('controls'), secs = [['look', '.looks-panel'], ['clips', '.source-panel'], ['draw'], ['colour'], ['cut'], ['match'], ['save', '.capture-panel']];
  if (mq.matches && !sheet) {
    sheet = el('section', { id: 'sheet' }); const grab = el('div', { className: 'sheet-grab' }), tabs = el('div', { className: 'sheet-tabs' }), body = el('div', { id: 'sheetBody' }); sheet.append(grab, tabs, body); q('main').append(sheet); body.append(q('.looks-panel'), q('.source-panel'), ctl, q('.capture-panel'));
    const go = (i) => { [...tabs.children].forEach((b, k) => b.classList.toggle('on', k === i)); for (const c of body.children) c.classList.remove('sec-on'); const [n, s] = secs[i]; sel.open(n === 'cut'); if (s) q(s).classList.add('sec-on'); else { tab(n); ctl.classList.add('sec-on'); } body.scrollTop = 0; if (i === 0) thumbsLater(); };
    secs.forEach(([n], i) => { const b = el('button', { type: 'button', textContent: n }); b.onclick = () => go(i); tabs.append(b); }); go(0);
    let y0 = 0, h0 = 0; grab.onpointerdown = (e) => { grab.setPointerCapture(e.pointerId); y0 = e.clientY; h0 = sheet.offsetHeight; sheet.classList.add('dragging'); }; grab.onpointermove = (e) => { if (h0) document.documentElement.style.setProperty('--sheet', clamp(h0 + y0 - e.clientY, 62, innerHeight * .8) + 'px'); }; grab.onpointerup = grab.onpointercancel = () => { h0 = 0; sheet.classList.remove('dragging'); };
    document.body.classList.add('sheet-on');
  } else if (!mq.matches && sheet) { left.append(q('.source-panel'), q('.looks-panel'), q('.capture-panel')); q('.control-column').append(ctl); sheet.remove(); sheet = null; document.body.classList.remove('sheet-on'); }
  drawScrub();
}
mq.addEventListener('change', sheetOn);

// ---- start ----
const calm = matchMedia('(prefers-reduced-motion:reduce)'), playWelcome = () => { const v = $('welcomeV'); if (calm.matches) { v.removeAttribute('autoplay'); v.pause(); } else v.play().catch(() => {}); }; calm.addEventListener('change', playWelcome); playWelcome();
const match = new MatchPanel({ S, $, el, seg, slider, analysis, ensureMattes, busy, fail, toast, setTime, refresh, clipsChanged: () => clipsChanged(true), restore: () => clipsChanged(), Cancel });
sheetOn(); outSize(); $('btn-add').hidden = true;
try { painter = new Painter($('view')); thumbs = new Painter(document.createElement('canvas')); ui(); } catch (e) { fail(new Error('Boil needs a browser with WebGL2. Try a recent Chrome or Edge.')); console.error(e); }
window.__boil = { S, sel, warmPool: async () => { await morePool(); await Promise.all(pool.map((p) => p.a.ready)); }, addFiles, render, refresh, setTime, prepare, analysis, quickAnalysis, moment, play, stop, get painter() { return painter; }, get liveSize() { return liveSize(); } };
