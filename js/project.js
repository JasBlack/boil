// Clips, the sequence made from them, and everything that is worked out per frame (person matte, regions, faces). No DOM here.
import { W, H, makeCanvas } from './util.js';
import { cameraAt } from './match.js';
import { openVideo, openReader, estimateFps, extractFrames, stepOf, coverRect, isPicture, openPicture, pictureFrame } from './video-io.js';

/** Small lossless packing for mattes and region maps: a frame of 0.9 MB becomes roughly 10 to 30 KB. */
export async function pack(u8) { if (typeof CompressionStream === 'undefined') return { raw: u8.slice() }; return { z: await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate-raw'))).blob() }; }
export async function unpack(p) { if (p.raw) return p.raw; return new Uint8Array(await new Response(p.z.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); }

class Lru { constructor(n, drop) { this.n = n; this.m = new Map(); this.drop = drop; } get(k) { const v = this.m.get(k); if (v !== undefined) { this.m.delete(k); this.m.set(k, v); } return v; } set(k, v) { this.m.set(k, v); while (this.m.size > this.n) { const [a, b] = this.m.entries().next().value; this.m.delete(a); this.drop?.(b); } } clear() { for (const v of this.m.values()) this.drop?.(v); this.m.clear(); } }

let nextId = 1;
export class Clip {
  constructor(file) { this.id = nextId++; this.file = file; this.name = (file.name || 'clip').replace(/\.[^.]+$/, ''); this.blobs = []; this.fps = 24; this.mattes = null; this.an = new Map(); this.quick = new Map(); this.bitmaps = new Lru(24, (p) => p.then((b) => b?.close?.())); this.thumb = null; this.match = null; this.still = isPicture(file); this.move = 0; }
  get count() { return this.blobs.length; }
  /** A still picture is one frame that lasts as long as its loop. It is read once; the movement is made while drawing. */
  get duration() { return this.still ? this.len : this.count / this.fps; }
  async load({ length, start = 0, onProgress, cancel }) {
    let r = null; if (this.still) { const p = await openPicture(this.file); try { this.srcW = p.width; this.srcH = p.height; this.blobs = [await pictureFrame(p)]; } finally { p.close(); } }
    else { const v = await openVideo(this.file), reader = await openReader(this.file); try { this.srcW = v.width; this.srcH = v.height; this.srcDuration = v.duration; this.srcFps ||= reader?.fps || await estimateFps(v.video); const kind = `${W}x${H}/${stepOf(this.srcFps)}`; if (this.kind !== kind) { this.kind = kind; this.store = new Map(); } r = await extractFrames(v.video, { start, length, srcFps: this.srcFps, reader, store: this.store, onProgress, cancel }); } finally { reader?.close(); v.close(); } }
    // From here on nothing waits until the clip is whole again. What was read about frames that are still in it stays.
    if (r) { const d = this.cut?.kind === this.kind ? (r.k0 - this.cut.k0) / r.step : null, n = r.blobs.length, move = (m) => { const old = [...m]; m.clear(); if (d !== null) for (const [k, v] of old) { const [, f, rest] = /^(\d+)(.*)$/s.exec(k), i = f - d; if (i >= 0 && i < n) m.set(i + rest, v); } }; move(this.an); move(this.quick); this.mattes = d !== null && d >= 0 && this.mattes?.length >= d + n ? this.mattes.slice(d, d + n) : null; this.blobs = r.blobs; this.fps = r.fps; this.cut = { kind: this.kind, k0: r.k0 }; for (const k of [...this.store.keys()]) if (k < r.k0 || k >= r.k0 + n * r.step) this.store.delete(k); } else { this.mattes = null; this.an.clear(); this.quick.clear(); }
    this.bitmaps.clear(); this.match = null; this.rev = (this.rev || 0) + 1; this.w = W; this.h = H; const c = makeCanvas(224, 132), b = await this.bitmap(Math.floor(this.count / 3)), [sx, sy, sw, sh] = coverRect(b.width, b.height, 224, 132); c.getContext('2d').drawImage(b, sx, sy, sw, sh, 0, 0, 224, 132); this.thumb = URL.createObjectURL(await c.convertToBlob({ type: 'image/jpeg', quality: .8 }));
  }
  bitmap(i) { i = Math.max(0, Math.min(this.count - 1, i)); let p = this.bitmaps.get(i); if (!p) { p = createImageBitmap(this.blobs[i]); this.bitmaps.set(i, p); } return p; }
}

/** A sequence is a list of shots: { clip, in, out (seconds), tf: {scale, x, y, rot} | null, ease: seconds over which tf relaxes }. */
export class Sequence {
  constructor() { this.shots = []; this.custom = false; }
  reset(clips) { this.custom = false; this.shots = clips.map((clip) => ({ clip, in: 0, out: clip.duration, tf: null, ease: 0 })); }
  get duration() { return this.shots.reduce((n, s) => n + s.out - s.in, 0); }
  at(t) { let a = 0; for (let k = 0; k < this.shots.length; k++) { const s = this.shots[k], d = s.out - s.in; if (t < a + d - 1e-6 || k === this.shots.length - 1) { const local = Math.max(0, Math.min(d - 1e-4, t - a)); return { shot: s, k, start: a, local, frame: Math.min(s.clip.count - 1, Math.floor((s.in + local) * s.clip.fps + 1e-4)) }; } a += d; } return null; }
  cuts() { const o = []; let a = 0; for (const s of this.shots.slice(0, -1)) { a += s.out - s.in; o.push(a); } return o; }
}
/** How far a shot's alignment still applies, 1 at the cut and 0 once it has relaxed. */
export const tfFromCam = (c) => ({ scale: 1 / c.h, rot: c.r, x: -(Math.cos(c.r) * c.x - Math.sin(c.r) * c.y) / c.h * H, y: -(Math.sin(c.r) * c.x + Math.cos(c.r) * c.y) / c.h * H });
export function tfAt(shot, local) { if (shot.seg) return tfFromCam(cameraAt(shot.seg, Math.floor((shot.in + local) * shot.segFps * 2 + .02) / 2)); const t = shot.tf; if (!t) return null; const k = shot.ease ? 1 - Math.min(1, local / shot.ease) : 1, e = k * k * (3 - 2 * k); return { scale: 1 + (t.scale - 1) * e, x: t.x * e, y: t.y * e, rot: (t.rot || 0) * e }; }
const same = (t) => !t || (Math.abs(t.scale - 1) < 1e-3 && Math.abs(t.x) < .3 && Math.abs(t.y) < .3 && Math.abs(t.rot) < 1e-3);
export const tfKey = (t) => same(t) ? '' : [t.scale.toFixed(3), t.x.toFixed(1), t.y.toFixed(1), t.rot.toFixed(3)].join('/');
/** Draw a source picture through an alignment (scale about the centre, then move; pixels of the project frame). */
export function place(ctx, src, w, h, t, smooth = true) { ctx.save(); ctx.imageSmoothingEnabled = smooth; ctx.imageSmoothingQuality = 'high'; if (!same(t)) { ctx.translate(w / 2 + t.x * w / W, h / 2 + t.y * h / H); ctx.rotate(t.rot); ctx.scale(t.scale, t.scale); ctx.translate(-w / 2, -h / 2); } ctx.drawImage(src, 0, 0, w, h); ctx.restore(); }

/** Runs the segmenter in a worker, one frame at a time, newest request first in line when asked with front = true. */
export class Analyser {
  constructor(file = './seg-worker.js') { this.file = file; this.id = 1; this.wait = new Map(); this.info = null; }
  init(onProgress) { return this.ready ||= new Promise((ok, bad) => { const w = this.worker = new Worker(new URL(this.file, import.meta.url), { type: 'module' }); w.onerror = (e) => bad(new Error('The region finder could not start: ' + (e.message || 'worker error'))); w.onmessage = ({ data: m }) => { if (m.type === 'ready') { this.info = m; ok(m); } else if (m.type === 'progress') onProgress?.(m); else if (m.type === 'result') { this.wait.get(m.id)?.ok(m); this.wait.delete(m.id); } else if (m.type === 'error') { if (m.id == null) bad(new Error(m.message)); else { this.wait.get(m.id)?.bad(new Error(m.message)); this.wait.delete(m.id); } } }; w.postMessage({ type: 'init' }); }).catch((e) => { this.ready = null; this.worker?.terminate(); throw e; }); }
  segment(bitmap, extra = {}) { return new Promise((ok, bad) => { const id = this.id++; this.wait.set(id, { ok, bad }); this.worker.postMessage({ type: 'segment', id, bitmap, ...extra }, [bitmap]); }); }
}
