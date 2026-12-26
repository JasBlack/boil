/* track.js : smart select. Click a thing in one frame, get its mask in every frame.
   The network is EdgeTAM (Meta) in MediaPipe's MaskTracker, the same as in Mosh. It runs in js/track-worker.js, on the graphics card when there is a real one.
   It follows from the clicked frame to the end, then from the clicked frame back to the start. On the processor the two directions run side by side in two workers. */
const MODEL = ['models/edgetam_S512_m2_fp16.task', 36718439], WASM = ['vendor/mediapipe-track/wasm/mask_tracker_wasm_internal.wasm', 18425584], POINTS = 8; // bytes; the network takes 8 points at most
// ?track=cpu or ?track=webgpu on the page address forces a backend (webgpu: even on a software adapter).
const FORCE = globalThis.location ? new URL(location.href).searchParams.get('track') : null;

const stopped = () => Object.assign(new Error('cancelled'), { cancelled: true });

async function realGpu() {
  if (FORCE) return FORCE === 'webgpu';
  try {
    if (!WebAssembly.Suspending || !WebAssembly.promising) return false; // the library needs both for WebGPU
    const a = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }); if (!a) return false;
    const i = a.info || {}; return !(a.isFallbackAdapter || i.isFallbackAdapter || /swiftshader|llvmpipe|lavapipe|software/i.test(`${i.vendor} ${i.architecture} ${i.description} ${i.device}`));
  } catch { return false; }
}

async function download(files, onPart) {
  const total = files.reduce((s, f) => s + f[1], 0); let n = 0;
  return Promise.all(files.map(async ([path, size]) => {
    const r = await fetch(new URL('../' + path, import.meta.url)); if (!r.ok) throw new Error(`The object finder did not load (${r.status}). Check the connection and try again.`);
    const parts = [], rd = r.body.getReader(); let got = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onPart((n += value.length) / total); }
    if (got !== size) throw new Error('The object finder did not load completely. Try again.');
    return new Blob(parts);
  }));
}

class Lane { // one worker with one tracker in it
  constructor() { this.calls = new Map(); this.id = 0; }
  async open(backend, model, wasm) {
    this.w = new Worker(new URL('./track-worker.js', import.meta.url));
    this.w.onmessage = ({ data: m }) => { const c = this.calls.get(m.id); this.calls.delete(m.id); if (m.type === 'error') c?.bad(new Error(m.message)); else c?.ok(m); };
    this.w.onerror = (e) => { e.preventDefault?.(); this.close('The object finder stopped: ' + (e.message || 'worker error')); };
    try { await this.call({ type: 'init', backend, model, wasm }); } catch (e) { this.close(); throw e; }
    return this;
  }
  call(m, transfer = []) { return new Promise((ok, bad) => { if (this.dead) return bad(new Error(this.dead)); m.id = ++this.id; this.calls.set(m.id, { ok, bad }); this.w.postMessage(m, transfer); }); }
  close(why = 'The object finder was closed') { this.dead ||= why; this.w?.terminate(); for (const c of this.calls.values()) c.bad(new Error(this.dead)); this.calls.clear(); }
}

export class ObjectTracker {
  constructor() { this.lanes = []; this.queue = this.turn = Promise.resolve(); this.life = this.shut = 0; }

  /** Loads the library and the model. Resolves to {backend: 'webgpu' | 'wasm'}. After a failure it can simply be called again. */
  init(onProgress) {
    this.say = onProgress || this.say;
    return this.ready ||= this.#open().catch((e) => { this.ready = null; throw e; });
  }
  async #open() {
    const say = (text) => this.say?.({ text });
    if (!this.files) { let shown = -1; say('Loading the object finder'); this.files = await download([MODEL, WASM], (p) => { const n = Math.min(99, Math.floor(p * 100)); if (n > shown) { shown = n; say(`Loading the object finder, ${n}%`); } }); }
    say('Starting the object finder');
    if (!this.noGpu && await realGpu()) try { this.kind = FORCE ? 'gpu-any' : 'gpu'; await this.#lane(0); this.backend = 'webgpu'; return { backend: 'webgpu' }; } catch (e) { if (e.cancelled) throw e; console.warn('The object finder does not run on the graphics card, using the processor.', e); this.noGpu = true; }
    this.kind = 'cpu'; await this.#lane(0); this.backend = 'wasm'; return { backend: 'wasm' };
  }
  async #lane(i) { const l = this.lanes[i]; if (l && !l.dead) return l; const shut = this.shut, n = await new Lane().open(this.kind, ...this.files); if (shut !== this.shut) { n.close(); throw stopped(); } return this.lanes[i] = n; }

  /** frames(i) is never called again before its last answer has come. Calls wait for each other; one that was cancelled gives way at once. */
  track(o) { const r = this.queue.then(() => this.#track(o)); this.queue = r.catch(() => {}); return r; }

  async #track({ frames, indexes, at, pos = [], neg = [], cancel, onMask, onProgress }) {
    const k = indexes.indexOf(at); if (k < 0) throw new Error('The clicked frame is not among the frames asked for'); if (!pos.length) throw new Error('Click the thing to select first');
    neg = neg.slice(1 - POINTS); pos = pos.slice(neg.length - POINTS); // the newest clicks count
    const life = this.life, check = () => { if (life !== this.life) throw stopped(); cancel?.check(); };
    check();
    // a frame on the processor takes a second, so waiting for one is cut short as soon as the user stops
    let timer, halt; const stop = new Promise((_, bad) => { halt = bad; }); stop.catch(() => {}); timer = setInterval(() => { try { check(); } catch (e) { halt(e); } }, 60);
    const wait = (p) => { p.catch(() => {}); return Promise.race([p, stop]); }, fail = (e) => { halt(e); throw e; };
    const done = new Set(); let first; const clicked = new Promise((ok) => { first = ok; });
    const picture = (i) => this.turn = this.turn.catch(() => {}).then(() => { check(); return frames(i); }), unused = (p) => p?.then((b) => b.close(), () => {});
    const give = (i, m) => { check(); if (done.has(i)) return; done.add(i); onMask(i, m.grey, m.w, m.h); onProgress?.(done.size, indexes.length); if (i === at) first(); };

    // one direction: list[0] is always the clicked frame. The next picture is fetched while the network works.
    const walk = async (lane, list) => {
      let next = null; const get = (i) => { const p = picture(i); p.catch(() => {}); return p; };
      try {
        await wait(lane.call({ type: 'start', pos, neg })); next = get(list[0]);
        for (let n = 0; n < list.length; n++) {
          const bitmap = await wait(next); next = null; check(); const answer = lane.call({ type: 'frame', bitmap }, [bitmap]); if (n + 1 < list.length) next = get(list[n + 1]);
          const m = await wait(answer);
          if (m.empty && list[n] === at && this.backend === 'webgpu' && !this.proven) throw new Error('the graphics card found nothing under the click'); // wrong numbers rather than a miss: see to it on the processor
          this.proven = true; if (list[n] !== at) await wait(clicked); give(list[n], m);
        }
      } finally { unused(next); }
    };
    const back = indexes.slice(0, k).reverse(), on = indexes.slice(k + 1), run = async () => {
      const lane = await wait(this.#lane(0)), two = this.backend === 'wasm' && back.length > 1 && on.length > 1 && roomForTwo();
      if (!on.length || !back.length) return walk(lane, [at, ...(on.length ? on : back)]);
      if (!two) { await walk(lane, [at, ...on]); return walk(lane, [at, ...back]); }
      const other = (async () => { const l = await wait(this.#lane(1).catch((e) => { check(); console.warn('Only one worker for the object finder.', e); return null; })); if (l) await walk(l, [at, ...back]); return !!l; })();
      const r = await Promise.allSettled([walk(lane, [at, ...on]).catch(fail), other.catch(fail)]), bad = r.find((x) => x.status === 'rejected'); if (bad) throw bad.reason;
      if (!r[1].value) await walk(lane, [at, ...back]);
    };
    try {
      await wait(this.init());
      try { await run(); } catch (e) {
        if (e?.cancelled || this.backend !== 'webgpu') throw e; check();
        console.warn('The object finder stopped on the graphics card, going on with the processor.', e); this.#drop(); this.noGpu = true; await wait(this.init()); await run();
      }
      onProgress?.(indexes.length, indexes.length);
    } catch (e) { if (!e?.cancelled) this.lanes = this.lanes.filter((l) => !l.dead); throw e; } finally { clearInterval(timer); }
  }
  #drop() { for (const l of this.lanes) l?.close(); this.lanes = []; this.ready = null; }

  /** Stops what is running (it ends as cancelled). The model stays loaded. */
  reset() { this.life++; }
  /** Like reset, and gives the memory back. The next init or track starts the workers again, without downloading. */
  close() { this.life++; this.shut++; this.#drop(); }
}

// A worker takes some 400 MB, so phones and small machines keep to one.
const roomForTwo = () => (navigator.hardwareConcurrency || 2) >= 4 && (navigator.deviceMemory || 8) >= 8 && !globalThis.matchMedia?.('(pointer: coarse)').matches;
