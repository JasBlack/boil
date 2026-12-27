// Small shared helpers. Also imported by the matting worker, so nothing here may touch the DOM at import time.

// Working size of the project. Both sides are multiples of 16 (the matting model needs that). Live bindings: import { W, H } always reads the current size.
export let W = 1280, H = 720;
export function setSize(w, h) { W = w; H = h; }
/** Largest multiple-of-16 frame for an aspect ratio, about 1280 on the long side. */
export function frameFor(ratio) { let w = ratio >= 1 ? 1280 : 1280 * ratio, h = w / ratio; const k = Math.min(1, Math.sqrt(1000000 / (w * h))); const r = (v) => Math.max(256, Math.round(v * k / 16) * 16); return [r(w), r(h)]; }

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function fmtSeconds(s) {
  if (!isFinite(s)) return '?';
  if (s < 59.5) return `${Math.max(1, Math.round(s))} s`;
  s = Math.round(s); const m = Math.floor(s / 60), r = s - m * 60;
  return `${m} min ${String(r).padStart(2, '0')} s`;
}

export function fmtBytes(n) {
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function stamp() {
  const d = new Date(), p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** A cancel flag that long loops poll. */
export class Cancel {
  constructor() { this.cancelled = false; }
  cancel() { this.cancelled = true; }
  check() { if (this.cancelled) { const e = new Error('cancelled'); e.cancelled = true; throw e; } }
}

/** A canvas that works on the main thread and in workers. */
export function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
}

export function canvasToBlob(canvas, type, quality) {
  if (canvas.convertToBlob) return canvas.convertToBlob({ type, quality });
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('could not encode image'))), type, quality));
}
