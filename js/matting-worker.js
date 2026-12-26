// Person matting with Robust Video Matting (mobilenetv3) in onnxruntime-web. Module worker.
// in:  {type:'init'}                      out: {type:'ready', backend, threads} | {type:'error', message}
// in:  {type:'reset'}                     (w, h: start of a new clip, clears the recurrent state)
// in:  {type:'frame', id, bitmap}         out: {type:'matte', id, grey (w*h bytes), stats, ms} | {type:'error', id, message}
// The frame goes in at the full working size with downsample_ratio 0.5 (internal size divisible by 8 as the
// WebGPU-safe model needs); thin limbs drop out of the matte at lower internal sizes.

import * as ort from '../vendor/ort/ort.min.mjs';
import { W, H, setSize } from './util.js';

const base = new URL('..', import.meta.url);
ort.env.wasm.wasmPaths = new URL('vendor/ort/', base).href;
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1;
ort.env.wasm.proxy = false;
ort.env.logLevel = 'error';

// ?matting=wasm or ?matting=webgpu on the page address forces a backend (webgpu: even on a software adapter).
const FORCE = new URL(self.location.href).searchParams.get('matting');
const RATIO = 0.5;
const REC = ['r1', 'r2', 'r3', 'r4'];
let session = null, backend = 'wasm', rec = null, gpuStates = false;
let canvas, ctx, src;
function allocate(w, h) { setSize(w, h); canvas = new OffscreenCanvas(w, h); ctx = canvas.getContext('2d', { willReadFrequently: true, alpha: false }); src = new Float32Array(3 * w * h); }
allocate(720, 1280);
const ratio = new ort.Tensor('float32', new Float32Array([RATIO]), [1]);

async function fetchModel(name) {
  const res = await fetch(new URL('models/' + name, base));
  if (!res.ok) throw new Error(`could not load ${name} (${res.status})`);
  return new Uint8Array(await res.arrayBuffer());
}

async function realGpu() {
  try {
    if (!navigator.gpu) return false;
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) return false;
    const info = adapter.info || {};
    // a software adapter (SwiftShader) is slower than wasm, so it does not count
    return !(adapter.isFallbackAdapter || info.isFallbackAdapter || /swiftshader|llvmpipe|software/i.test(`${info.architecture} ${info.description} ${info.device}`));
  } catch { return false; }
}

async function createSession(kind, statesOnGpu) {
  if (kind === 'webgpu') {
    const opts = { executionProviders: ['webgpu'], graphOptimizationLevel: 'all', logSeverityLevel: 3 };
    if (statesOnGpu) opts.preferredOutputLocation = { r1o: 'gpu-buffer', r2o: 'gpu-buffer', r3o: 'gpu-buffer', r4o: 'gpu-buffer' };
    return ort.InferenceSession.create(await fetchModel('rvm_mobilenetv3_fp32_noceil.onnx'), opts);
  }
  return ort.InferenceSession.create(await fetchModel('rvm_mobilenetv3_fp32.onnx'), { executionProviders: ['wasm'], graphOptimizationLevel: 'all', logSeverityLevel: 3 });
}

function resetState() {
  if (rec) for (const t of rec) { try { t.dispose?.(); } catch { /* cpu tensor */ } }
  rec = REC.map(() => new ort.Tensor('float32', new Float32Array(1), [1, 1, 1, 1]));
}

async function runOnce() {
  const feeds = { src: new ort.Tensor('float32', src, [1, 3, H, W]), downsample_ratio: ratio };
  REC.forEach((n, i) => { feeds[n + 'i'] = rec[i]; });
  const out = await session.run(feeds, ['pha', 'r1o', 'r2o', 'r3o', 'r4o']);
  const old = rec;
  rec = REC.map((n) => out[n + 'o']);
  for (const t of old) { try { if (t.location && t.location !== 'cpu') t.dispose(); } catch { /* ignore */ } }
  return out.pha.data; // Float32Array, H*W
}

/** Try WebGPU (states on the GPU, then states on the CPU), then wasm. Each candidate must survive a test frame. */
async function init() {
  const tries = [];
  if (FORCE !== 'wasm' && (FORCE === 'webgpu' ? !!navigator.gpu : await realGpu())) tries.push(['webgpu', true], ['webgpu', false]);
  tries.push(['wasm', false]);
  let lastError = null;
  for (const [kind, onGpu] of tries) {
    try {
      session = await createSession(kind, onGpu); backend = kind; gpuStates = onGpu;
      resetState();
      src.fill(0.5);
      const pha = await runOnce();
      if (!pha || pha.length !== W * H || !Number.isFinite(pha[0])) throw new Error('model gave no usable output');
      resetState();
      return;
    } catch (e) { lastError = e; try { await session?.release(); } catch { /* ignore */ } session = null; }
  }
  throw lastError || new Error('no matting backend could start');
}

function loadPixels(bitmap) {
  ctx.drawImage(bitmap, 0, 0, W, H);
  const px = ctx.getImageData(0, 0, W, H).data, n = W * H, k = 1 / 255;
  for (let i = 0, j = 0; i < n; i++, j += 4) { src[i] = px[j] * k; src[n + i] = px[j + 1] * k; src[2 * n + i] = px[j + 2] * k; }
}

function toMatte(pha) {
  const n = W * H, grey = new Uint8Array(n);
  let area = 0, x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0, i = 0; y < H; y++) {
    for (let x = 0; x < W; x++, i++) {
      const v = pha[i]; const a = v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0;
      grey[i] = a;
      if (a > 127) { area++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
  }
  // Where the top of the figure is: centre of the matte in the band just under its highest point (used to find the head).
  let top = null;
  if (x1 >= 0) {
    const bandEnd = Math.min(y1, y0 + Math.max(8, Math.round((y1 - y0) * 0.12)));
    let sx = 0, c = 0;
    for (let y = y0; y <= bandEnd; y++) for (let x = x0, i = y * W + x0; x <= x1; x++, i++) if (grey[i] > 127) { sx += x; c++; }
    if (c) top = { x: sx / c, y: y0, size: (y1 - y0) * 0.24 };
  }
  return { grey, stats: { area: area / n, box: x1 >= 0 ? [x0, y0, x1, y1] : null, top } };
}

self.onmessage = async (ev) => {
  const m = ev.data;
  try {
    if (m.type === 'init') {
      await init();
      self.postMessage({ type: 'ready', backend, threads: ort.env.wasm.numThreads, gpuStates });
    } else if (m.type === 'reset') {
      if (m.w && (m.w !== W || m.h !== H)) allocate(m.w, m.h);
      resetState();
    } else if (m.type === 'frame') {
      const t0 = performance.now();
      loadPixels(m.bitmap); m.bitmap.close();
      const { grey, stats } = toMatte(await runOnce());
      const ms = performance.now() - t0;
      self.postMessage({ type: 'matte', id: m.id, grey: grey.buffer, stats, ms }, [grey.buffer]);
    }
  } catch (e) {
    self.postMessage({ type: 'error', id: m.id, message: String(e && e.message || e) });
  }
};
