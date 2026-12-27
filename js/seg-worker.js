// Finds the regions of a frame (people split into hair, skin and garments; sky, road, buildings, objects) and, on request, its depth. Module worker.
// in:  {type:'init'}                          out: {type:'progress', text} ... {type:'ready', backend} | {type:'error', message}
// in:  {type:'segment', id, bitmap, depth?}   out: {type:'result', id, labels, regions, depth?, w, h, ms, times} | {type:'error', id, message}
// labels: Uint8Array w*h, region ids from 1 (at most 245). regions: [{id, kind, name, area, person?}]. depth: Uint8Array w*h, white = near.
// ?seg=wasm or ?seg=webgpu on the worker address forces a backend.
import * as ort from '../vendor/ort/ort.min.mjs';
import { Segmenter } from './seg.js'; import { engine } from './download.js';

// ?threads=n sets how many processor threads this worker may use (several workers share the processor when a whole clip is read).
const base = new URL('..', import.meta.url), ASK = new URL(self.location.href).searchParams, FORCE = ASK.get('seg');
ort.env.wasm.wasmPaths = new URL('vendor/ort/', base).href;
ort.env.wasm.numThreads = self.crossOriginIsolated ? +ASK.get('threads') || Math.max(1, Math.min(4, Math.ceil((navigator.hardwareConcurrency || 2) / 2))) : 1;
ort.env.wasm.proxy = false; ort.env.logLevel = 'error';

let told = '', S = null, backend = 'wasm', queue = Promise.resolve(), canvas = null, ctx = null;
const say = (text) => self.postMessage({ type: 'progress', text });

async function realGpu() { // a software adapter is slower than wasm, so it does not count
  try { const a = await navigator.gpu?.requestAdapter(); if (!a) return false; const i = a.info || {}; return !(a.isFallbackAdapter || i.isFallbackAdapter || /swiftshader|llvmpipe|software/i.test(`${i.architecture} ${i.description} ${i.device}`)); } catch { return false; }
}
const open = (ep) => Segmenter.load({ ort, base: new URL('models/', base).href, ep: [ep], onProgress: (k, n, all) => { const t = `Loading ${{ eomt: 'the region finder', selfie: 'the people finder', depth: 'the depth finder' }[k]}, ${Math.round(n / 1e6)}${all ? ` of ${Math.round(all / 1e6)}` : ''} MB`; if (t !== told) say(told = t); } });

async function init() {
  const tries = []; if (FORCE !== 'wasm' && (FORCE === 'webgpu' ? !!navigator.gpu : await realGpu())) tries.push('webgpu'); tries.push('wasm'); let last = null; say('Loading the region finder'); await engine(ort, base);
  for (const ep of tries) {
    try { S = await open(ep); backend = ep; say('Warming up'); await S.selfTest(); self.postMessage({ type: 'ready', backend }); return; }
    catch (e) { last = e; S?.release(); S = null; }
  }
  throw last || new Error('no backend worked');
}

async function run({ id, bitmap, depth, quick }) { // quick: a smaller picture, and close looks at two people instead of four
  const t = performance.now(), k = quick ? .75 : 1, w = Math.round(bitmap.width * k / 2) * 2, h = Math.round(bitmap.height * k / 2) * 2; const tune = () => { S.tokens = quick ? 576 : 960; S.close = quick ? 336 : 784; S.maxPeople = quick ? 2 : 4; }; if (!canvas || canvas.width !== w || canvas.height !== h) { canvas = new OffscreenCanvas(w, h); ctx = canvas.getContext('2d', { willReadFrequently: true }); }
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(bitmap, 0, 0, w, h); bitmap.close(); const img = ctx.getImageData(0, 0, w, h);
  const go = async () => { tune(); const r = await S.segment(img), d = depth ? await S.depth(img) : null; return { r, d }; }; let o;
  try { o = await go(); } catch (e) { if (backend !== 'webgpu') throw e; say('The graphics card gave up, going on with the processor'); S.release(); S = await open('wasm'); backend = 'wasm'; o = await go(); }
  const m = { type: 'result', id, labels: o.r.labels, regions: o.r.regions, w, h, backend, ms: Math.round(performance.now() - t), times: S.times }, tr = [m.labels.buffer]; if (o.d) { m.depth = new Uint8Array(o.d.data.buffer); tr.push(m.depth.buffer); } self.postMessage(m, tr);
}

self.onmessage = ({ data: m }) => {
  if (m.type === 'init') queue = queue.then(init).catch((e) => self.postMessage({ type: 'error', message: 'The region finder could not start: ' + (e?.message || e) }));
  else if (m.type === 'segment') queue = queue.then(() => { if (!S) throw new Error('The region finder is not ready.'); return run(m); }).catch((e) => self.postMessage({ type: 'error', id: m.id, message: String(e?.message || e) }));
};
