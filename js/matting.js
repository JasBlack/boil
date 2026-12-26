// Main-thread side of the matting worker.

export class Matting {
  constructor() {
    this.worker = null; this.backend = null; this.pending = new Map(); this.nextId = 1; this.ready = null;
  }

  /** Starts the worker and loads the model once. Resolves with { backend, threads }. */
  init() {
    if (this.ready) return this.ready;
    this.ready = new Promise((resolve, reject) => {
      let worker;
      try {
        const url = new URL('./matting-worker.js', import.meta.url);
        const force = new URLSearchParams(location.search).get('matting'); // wasm | webgpu, for troubleshooting
        if (force) url.searchParams.set('matting', force);
        worker = new Worker(url, { type: 'module' });
      }
      catch (e) { return reject(new Error('This browser cannot start the matting worker.')); }
      this.worker = worker;
      worker.onerror = (e) => { const err = new Error('Matting failed to load: ' + (e.message || 'worker error')); reject(err); this._failAll(err); };
      worker.onmessage = (ev) => {
        const m = ev.data;
        if (m.type === 'ready') { this.backend = m.backend; resolve(m); }
        else if (m.type === 'matte') { const p = this.pending.get(m.id); this.pending.delete(m.id); p?.resolve(m); }
        else if (m.type === 'error') {
          const err = new Error(m.message);
          if (m.id == null) { reject(err); this._failAll(err); } else { const p = this.pending.get(m.id); this.pending.delete(m.id); p?.reject(err); }
        }
      };
      worker.postMessage({ type: 'init' });
    });
    this.ready.catch(() => { this.ready = null; this.worker?.terminate(); this.worker = null; });
    return this.ready;
  }

  _failAll(err) { for (const p of this.pending.values()) p.reject(err); this.pending.clear(); }

  reset(w, h) { this.worker?.postMessage({ type: 'reset', w, h }); }

  /** bitmap is transferred to the worker. Resolves with { grey: ArrayBuffer (w*h, 255 = person), stats, ms }. */
  run(bitmap) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ type: 'frame', id, bitmap }, [bitmap]);
    });
  }
}
