// Finds the regions of a small frame quickly, for the live preview. Module worker, same messages as seg-worker.js.
// in:  {type:'init'}                                  out: {type:'progress', text} ... {type:'ready', backend} | {type:'error', message}
// in:  {type:'segment', id, bitmap, reset?, exact?}   out: {type:'result', id, labels, regions, w, h, backend, ms, times, age} | {type:'error', id, message}
// reset: a jump or a new clip, nothing is carried over. exact: wait for the people network on this very frame (a still, a step) instead of following its last answer.
// labels: Uint8Array w*h. regions: [{id, kind, name, area, mean_colour, person?}]; ids are 1..90, with gaps, and mean the same thing from frame to frame.
// age: how many frames old the network's answer is (0 = this frame). ?seg=wasm or ?seg=webgpu on the worker address forces a backend.
// The network runs in a second worker (this same file with ?net) so that a slow processor never holds up the frames.
import { engine } from './download.js';
import { LiveSeg, PeopleNet } from './live-seg.js';

const url = new URL(self.location.href), FORCE = url.searchParams.get('seg');
async function realGpu() { // a software adapter is slower than wasm, so it does not count
  try { const a = await navigator.gpu?.requestAdapter(); if (!a) return false; const i = a.info || {}; return !(a.isFallbackAdapter || i.isFallbackAdapter || /swiftshader|llvmpipe|software/i.test(`${i.architecture} ${i.description} ${i.device}`)); } catch { return false; }
}
// ---------- the network's side
function netSide(post) {
  const base = new URL('..', import.meta.url); let net = null, backend = 'wasm', queue = Promise.resolve();
  const open = async (ep) => { const ort = await import('../vendor/ort/ort.min.mjs'); ort.env.wasm.wasmPaths = new URL('vendor/ort/', base).href; ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false; ort.env.logLevel = 'error'; await engine(ort, base); return PeopleNet.load({ ort, base: new URL('models/', base).href, ep }); };
  const init = async () => { const tries = []; if (FORCE !== 'wasm' && (FORCE === 'webgpu' ? !!navigator.gpu : await realGpu())) tries.push('webgpu'); tries.push('wasm'); let last; for (const ep of tries) try { net = await open(ep); backend = ep; post({ type: 'ready', backend }); await net.session(...net.size(9, 16)); return; } catch (e) { last = e; } throw last; };
  const run = async (m) => { const t = performance.now(); let P; try { P = await net.run(m.rgba, m.W, m.H, m.gw, m.gh, m.box); } catch (e) { if (backend !== 'webgpu') throw e; net = await open('wasm'); backend = 'wasm'; return post({ type: 'again', n: m.n, backend }); } post({ type: 'people', P, n: m.n, run: m.run, look: m.look, ms: performance.now() - t, backend }, [P.buffer]); };
  return (m) => { queue = queue.then(() => m.type === 'init' ? init() : run(m)).catch((e) => post({ type: 'error', message: String(e?.message || e), n: m.n })); };
}
// ---------- the frames' side
function frameSide() {
  const live = new LiveSeg(), now = () => performance.now(); let send, ready = null, backend = 'wasm', netMs = 0, busy = false, wait = null, run = 0, keyAt = 0, turn = 0, queue = Promise.resolve(), canvas, ctx, small, sctx;
  const got = (m) => {
    if (m.backend) backend = m.backend; if (ready && (m.type === 'ready' || m.type === 'error')) { m.type === 'ready' ? ready.yes() : ready.no(new Error(m.message)); return; }
    busy = false; if (m.type === 'people') { netMs = netMs ? netMs * .7 + m.ms * .3 : m.ms; if (m.run === run && live.key(m.P, m.n, m.look)) keyAt = m.n; } const w = wait; wait = null; w?.(m);
  };
  // a few made-up frames, so that the first real ones already run compiled code
  const warm = () => { const w = 480, h = 272, p = new Uint8ClampedArray(w * h * 4), L = new LiveSeg(); for (let f = 0; f < 8; f++) { for (let i = 0, j = 0; j < w * h; i += 4, j++) { const x = j % w + f * 3, y = j / w | 0; p[i] = x * 5 & 224; p[i + 1] = y * 4 & 192; p[i + 2] = (x + y) & 128; } if (L.frame(p, w, h) || f === 4) { const P = new Uint8Array(L.N * 6); for (let i = 0; i < L.N; i++) { const x = i % L.gw, y = i / L.gw | 0, c = x > 50 && x < 100 && y > 10 ? (y < 30 ? 3 : 4) : 0; P[i * 6 + c] = 200; P[i * 6 + 1] = 55; } L.key(P, L.n); } L.finish(p); } };
  const init = async () => {
    self.postMessage({ type: 'progress', text: 'Loading the quick people finder (about 4 MB)' }); const up = () => new Promise((yes, no) => { ready = { yes, no }; send({ type: 'init' }); });
    try { const u = new URL(url); u.searchParams.set('net', '1'); const w = new Worker(u, { type: 'module' }); w.onmessage = (e) => got(e.data); w.onerror = (e) => { e.preventDefault?.(); const x = { type: 'error', message: e.message || 'The people finder stopped' }; got(x); }; send = (m, t) => w.postMessage(m, t || []); await up(); }
    catch { send = netSide(got); await up(); } // no worker inside a worker here: run it in this one
    ready = null; warm(); self.postMessage({ type: 'ready', backend });
  };
  // mostly a close picture of the people, every fourth time the whole frame, in case somebody walks in
  const ask = (bitmap, w, h) => {
    const whole = [0, 0, live.gw, live.gh], near = live.P ? live.box() : whole, look = near[2] - near[0] + near[3] - near[1] < live.gw + live.gh && ++turn % 4 === 0, box = look ? whole : near, s = live.s, bw = Math.min(w, box[2] * s) - box[0] * s, bh = Math.min(h, box[3] * s) - box[1] * s;
    const [a, b] = backend === 'webgpu' ? [256, 192] : [192, 128], W = bw >= bh ? a : b, H = bw >= bh ? b : a; if (!small || small.width !== W || small.height !== H) { small = new OffscreenCanvas(W, H); sctx = small.getContext('2d', { willReadFrequently: true, alpha: false }); sctx.imageSmoothingQuality = 'medium'; } sctx.drawImage(bitmap, box[0] * s, box[1] * s, bw, bh, 0, 0, W, H);
    const rgba = sctx.getImageData(0, 0, W, H).data; busy = true; send({ type: 'run', rgba, W, H, gw: live.gw, gh: live.gh, box, look, n: live.n, run }, [rgba.buffer]);
  };
  const segment = async ({ id, bitmap, reset, exact }) => {
    if (!send) throw new Error('The quick region finder is not ready.'); const t = now(), w = bitmap.width, h = bitmap.height; if (!canvas || canvas.width !== w || canvas.height !== h) { canvas = new OffscreenCanvas(w, h); ctx = canvas.getContext('2d', { willReadFrequently: true, alpha: false }); } ctx.drawImage(bitmap, 0, 0); const px = ctx.getImageData(0, 0, w, h).data, read = now() - t; let waited = 0;
    live.size(w, h); if (reset) live.reset(); if (live.frame(px, w, h)) run++;
    // a network that keeps up is asked about every frame; a slow one works in the background and its answer is carried along
    if (!live.P || exact || (netMs && netMs < 28)) { const t2 = now(); for (let k = 0; k < 4 && keyAt !== live.n; k++) { if (!busy) ask(bitmap, w, h); const m = await new Promise((r) => { wait = r; }); if (m.type === 'error') throw new Error(m.message); } waited = now() - t2; }
    else { if (busy && live.n - keyAt > 7) { const t2 = now(); await new Promise((r) => { wait = r; }); waited = now() - t2; } if (!busy) ask(bitmap, w, h); } // frames asked for faster than they play: do not run too far ahead of the network
    bitmap.close(); const r = live.finish(px), ms = now() - t; self.postMessage({ type: 'result', id, labels: r.labels, regions: r.regions, w, h, backend, ms: +ms.toFixed(1), times: { read, wait: waited, js: ms - waited, net: netMs, ...live.times }, age: live.n - keyAt }, [r.labels.buffer]);
  };
  self.onmessage = ({ data: m }) => { if (m.type === 'init') queue = queue.then(init).catch((e) => self.postMessage({ type: 'error', message: 'The quick region finder could not start: ' + (e?.message || e) })); else if (m.type === 'segment') queue = queue.then(() => segment(m)).catch((e) => { m.bitmap.close(); self.postMessage({ type: 'error', id: m.id, message: String(e?.message || e) }); }); };
}
if (url.searchParams.has('net')) { const go = netSide((m, t) => self.postMessage(m, t || [])); self.onmessage = ({ data }) => go(data); } else frameSide();
