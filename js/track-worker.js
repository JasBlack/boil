// Follows one clicked thing through frames, off the main thread: EdgeTAM in MediaPipe's MaskTracker. A classic worker, because MediaPipe loads its code with importScripts.
// in: {type:'init', backend, model, wasm}   backend 'gpu', 'gpu-any' (even a software adapter, for tests) or 'cpu'; model and wasm are Blobs   out: {type:'ready', id} | {type:'error', id, message}
// in: {type:'start', pos, neg}              forget everything, look for the thing under these points in the next frame   out: {type:'started', id} | error
// in: {type:'frame', bitmap}                out: {type:'mask', id, grey, w, h, empty} | error
// The page's Content-Security-Policy does not reach into a worker, so calls to any other server are refused here (MediaPipe would send usage statistics).
{ const real = self.fetch.bind(self), here = self.location.origin, no = () => Promise.reject(new TypeError('Boil does not call other servers')); self.fetch = (u, o) => new URL(u?.url || u, self.location.href).origin === here || /^(blob|data):/.test(String(u?.url || u)) ? real(u, o) : no(); self.XMLHttpRequest = undefined; self.WebSocket = undefined; }
// The library is built for browsers that can pause WebAssembly (JSPI). Only the graphics card path really pauses, so older browsers get stand-ins that never do.
if (!WebAssembly.Suspending || !WebAssembly.promising) { WebAssembly.Suspending = function (f) { return f; }; WebAssembly.promising = (f) => async (...a) => f(...a); }

const vendor = new URL('../vendor/mediapipe-track/', self.location.href), SIDE = 1024, OUT = 512;
let lib = null, tracker = null, ts = 0, thing = null; // thing: what is known about the followed object: points, at, speed, wide, lost
const surface = (w, h, o) => { const c = new OffscreenCanvas(w, h); return [c, c.getContext('2d', o)]; };
let eye, eyeCtx, small, smallCtx;

/* The network always looks at a square. A whole wide or tall frame squeezed into it loses fine parts, so a thing that fits is looked at through a square as large
   as the short side of the frame, which slides along with it. MediaPipe can do this by itself (enableRoiTracking), but it cuts through things that are large or quick. */
const point = (p, from, size, tall) => tall ? { x: p[0], y: (p[1] - from) / size } : { x: (p[0] - from) / size, y: p[1] };
function select(from, size, tall) { const { pos, neg } = thing, xy = (list) => list.map((p) => point(p, from, size, tall)), inside = (p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1; tracker.reset(); tracker.addObject(1, { positivePoints: xy(pos), negativePoints: xy(neg).filter(inside) }); }

// One look at the part of the frame that starts at `from` and is `size` long (both 0..1 along the long side). Returns the mask of that part and where the thing starts and ends.
async function look(bitmap, from, size, tall) {
  const W = bitmap.width, H = bitmap.height; if (!eye) [eye, eyeCtx] = surface(SIDE, SIDE, { alpha: false, willReadFrequently: true }); eyeCtx.imageSmoothingQuality = 'high';
  if (tall) eyeCtx.drawImage(bitmap, 0, from * H, W, size * H, 0, 0, SIDE, SIDE); else eyeCtx.drawImage(bitmap, from * W, 0, size * W, H, 0, 0, SIDE, SIDE);
  const r = await tracker.trackForVideo(eye, ts += 33), mask = r.objects.find((o) => o.id === 1)?.mask; if (!mask) return { empty: true };
  if (mask.width !== SIDE || mask.height !== SIDE) throw new Error('The selection came back in an unexpected size');
  const d = mask.data; let a = SIDE, b = -1; for (let y = 0; y < SIDE; y += 4) for (let x = 0; x < SIDE; x += 4) if (d[(y * SIDE + x) * 4]) { const v = tall ? y : x; if (v < a) a = v; if (v > b) b = v; }
  const cut = size < 1 && b >= 0 && ((a < 8 && from > 0) || (b > SIDE - 12 && from + size < .9999)); // it runs on outside of the square
  return { mask, from, size, empty: b < 0, cut, a: from + a / SIDE * size, b: from + (b + 4) / SIDE * size };
}

const answer = {
  async init({ backend, model, wasm }) {
    lib ||= await import(new URL('vision_bundle.mjs', vendor).href);
    const url = URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' }));
    let gpuOptions; if (backend === 'gpu-any') { const a = await navigator.gpu.requestAdapter(), requiredLimits = {}; for (const k of ['maxBufferSize', 'maxStorageBufferBindingSize', 'maxStorageBuffersPerShaderStage', 'maxComputeWorkgroupStorageSize', 'maxTextureDimension2D']) requiredLimits[k] = a.limits[k]; gpuOptions = { device: await a.requestDevice({ requiredFeatures: ['shader-f16', 'subgroups'].filter((f) => a.features.has(f)), requiredLimits }) }; }
    try { tracker = await lib.MaskTracker.createFromOptions({ wasmLoaderPath: new URL('wasm/mask_tracker_wasm_internal.js', vendor).href, wasmBinaryPath: url }, { baseOptions: { modelAssetBuffer: new Uint8Array(await model.arrayBuffer()), delegate: backend === 'cpu' ? 'CPU' : 'GPU' }, gpuOptions, enableRoiTracking: false, maskType: 'OBJECT_MASKS' }); }
    finally { URL.revokeObjectURL(url); }
    return { type: 'ready' };
  },
  start({ pos, neg }) { thing = { pos, neg, fresh: true }; return { type: 'started' }; },
  async frame({ bitmap }) {
    const W = bitmap.width, H = bitmap.height, tall = H > W, S = Math.min(W, H) / Math.max(W, H), t = thing, slide = (c) => Math.min(1 - S, Math.max(0, c - S / 2)), LARGE = .75 * S; let r;
    if (t.fresh) {
      const v = t.pos.map((p) => p[tall ? 1 : 0]), a = Math.min(...v), b = Math.max(...v); r = null; t.wide = S > .9 || b - a > LARGE;
      if (!t.wide) { const f = slide((a + b) / 2); select(f, S, tall); r = await look(bitmap, f, S, tall); t.wide = r.empty || r.cut || r.b - r.a > LARGE; }
      if (t.wide) { select(0, 1, tall); r = await look(bitmap, 0, 1, tall); }
      t.fresh = false; t.speed = 0;
    } else {
      const zoom = !t.wide && !t.lost; r = zoom ? await look(bitmap, slide(t.at + t.speed), S, tall) : null;
      if (!zoom || r.empty || r.cut) r = await look(bitmap, 0, 1, tall); // gone, or it slipped out of the square: look everywhere
    }
    if (!r.empty) { const at = (r.a + r.b) / 2, long = r.b - r.a; t.speed = t.at === undefined || t.lost ? 0 : at - t.at; t.at = at; t.wide = S > .9 || long > (t.wide ? .8 : 1) * LARGE; } t.lost = r.empty;
    bitmap.close();

    const k = OUT / Math.max(W, H), w = Math.max(1, Math.round(W * k)), h = Math.max(1, Math.round(H * k)), grey = new Uint8Array(w * h);
    if (!r.empty) { // the mask is black or white and larger than what is asked for: shrinking it gives soft edges
      if (small?.width !== w || small.height !== h) [small, smallCtx] = surface(w, h, { alpha: false, willReadFrequently: true });
      smallCtx.fillStyle = '#000'; smallCtx.fillRect(0, 0, w, h); smallCtx.imageSmoothingQuality = 'high'; eyeCtx.putImageData(r.mask, 0, 0);
      if (tall) smallCtx.drawImage(eye, 0, r.from * h, w, r.size * h); else smallCtx.drawImage(eye, r.from * w, 0, r.size * w, h);
      const d = smallCtx.getImageData(0, 0, w, h).data; for (let i = 0; i < grey.length; i++) grey[i] = d[i * 4];
    }
    return { type: 'mask', grey, w, h, empty: r.empty };
  },
};
let queue = Promise.resolve();
self.onmessage = ({ data: m }) => { queue = queue.then(async () => { const a = await answer[m.type](m); self.postMessage({ ...a, id: m.id }, a.grey ? [a.grey.buffer] : []); }).catch((e) => { m.bitmap?.close(); self.postMessage({ type: 'error', id: m.id, message: String(e?.message || e) }); }); };
