// Fetches a big file so that a weak connection does not matter: it goes on where it stopped, and keeps the file for the next visit.
const STORE = 'boil-models-1'; // raise the number when a file in models/ or vendor/ is replaced under the same name
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
/** @returns {Promise<Uint8Array>} onPart(got, total) is told about the progress, in bytes. */
export async function bytes(url, onPart) {
  url = String(url); let box = null; try { box = await caches.open(STORE); const r = await box.match(url); if (r) return new Uint8Array(await r.arrayBuffer()); } catch { /* private window or no room: then without */ }
  let parts = [], got = 0, total = 0, tag = null, idle = 0;
  for (let n = 0; ; n++) {
    const stop = new AbortController(); let timer; const awake = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), 20000); }; const before = got;
    try {
      awake(); const r = await fetch(url, { signal: stop.signal, ...(got ? { cache: 'no-store', headers: { Range: `bytes=${got}-`, ...(tag ? { 'If-Range': tag } : {}) } } : {}) });
      if (!r.ok) { const e = new Error(`${url.split('/').pop()} is not there (${r.status}).`); e.final = r.status < 500 && r.status !== 408 && r.status !== 416 && r.status !== 429; if (r.status === 416) { parts = []; got = 0; } throw e; }
      if (r.status !== 206) { parts = []; got = 0; } const zip = r.headers.get('content-encoding'); tag = r.headers.get('etag'); if (tag?.startsWith('W/')) tag = null;
      total = r.status === 206 ? +(r.headers.get('content-range')?.split('/')[1]) || 0 : zip ? 0 : +r.headers.get('content-length') || 0;
      const rd = r.body.getReader(); for (;;) { const { done, value } = await rd.read(); if (done) break; awake(); parts.push(value); got += value.length; onPart?.(got, total); }
      clearTimeout(timer); if (total && got !== total) { if (got > total) { parts = []; got = 0; } throw new Error('The download stopped early.'); } break;
    } catch (e) {
      clearTimeout(timer); idle = got > before ? 0 : idle + 1; if (e.final || idle > 4 || n > 40) throw new Error(e.final ? e.message : `the download stopped${total ? ` at ${Math.round(got / 1e6)} of ${Math.round(total / 1e6)} MB` : ''}. Check the connection.`);
      await nap(Math.min(8000, 500 * 2 ** idle));
    }
  }
  const all = new Uint8Array(got); let i = 0; for (const p of parts) { all.set(p, i); i += p.length; } parts = [];
  box?.put(url, new Response(all, { headers: { 'content-type': 'application/octet-stream' } })).catch(() => { /* no room */ }); return all;
}
/** onnxruntime's own engine file (30 MB), fetched the same way. Call it before the first session. */
export const engine = async (ort, base, onPart) => { ort.env.wasm.wasmBinary ||= (await bytes(new URL('vendor/ort/ort-wasm-simd-threaded.jsep.wasm', base), onPart)).buffer; };
