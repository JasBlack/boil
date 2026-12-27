// Loading a video file and pulling exact frames out of it as JPEG blobs at the project size.
// Frames are taken by seeking a <video> element to the middle of each source frame, which is slower than
// a streaming decode but works in every browser and never skips or repeats a frame on constant-rate video.

import { W, H, makeCanvas, canvasToBlob, sleep } from './util.js';

const HAS_RVFC = typeof HTMLVideoElement !== 'undefined' && 'requestVideoFrameCallback' in HTMLVideoElement.prototype;

/** Open a file in a detached <video>. Rejects with a readable message when the browser cannot decode it. */
export function openVideo(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true; video.playsInline = true; video.preload = 'auto';
    const fail = (why) => { URL.revokeObjectURL(url); reject(new Error(why)); };
    const timer = setTimeout(() => fail('The video took too long to open.'), 20000);
    video.addEventListener('error', () => { clearTimeout(timer); fail('This browser cannot play that file. Try an MP4 (H.264) or WebM video.'); }, { once: true });
    video.addEventListener('loadeddata', () => {
      clearTimeout(timer);
      if (!video.videoWidth || !isFinite(video.duration) || video.duration <= 0) return fail('That file has no video track this browser can read.');
      resolve({ video, url, duration: video.duration, width: video.videoWidth, height: video.videoHeight, close: () => { video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url); } });
    }, { once: true });
    video.src = url;
  });
}

const COMMON = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 120];

/** Measure the source frame rate by playing a moment of it muted. Falls back to 30. */
export async function estimateFps(video) {
  if (!HAS_RVFC) return 30;
  const times = [];
  let handle = 0, stop = false;
  const onFrame = (_now, meta) => { times.push(meta.mediaTime); if (!stop) handle = video.requestVideoFrameCallback(onFrame); };
  try {
    video.currentTime = 0;
    handle = video.requestVideoFrameCallback(onFrame);
    await video.play();
    const t0 = performance.now();
    while (times.length < 14 && performance.now() - t0 < 1500 && !video.ended) await sleep(30);
  } catch { /* autoplay refused: fall through */ }
  stop = true; video.pause();
  try { video.cancelVideoFrameCallback(handle); } catch { /* not supported */ }
  const deltas = [];
  for (let i = 1; i < times.length; i++) { const d = times[i] - times[i - 1]; if (d > 0.002) deltas.push(d); }
  if (deltas.length < 4) return 30;
  deltas.sort((a, b) => a - b);
  const fps = 1 / deltas[deltas.length >> 1];
  let best = null;
  for (const c of COMMON) if (Math.abs(fps - c) / c < 0.03 && (best === null || Math.abs(fps - c) < Math.abs(fps - best))) best = c;
  if (best !== null) return best;
  return Math.min(120, Math.max(5, fps));
}

/** Seek and wait until the new frame is really on the element. */
function seek(video, t) {
  return new Promise((resolve, reject) => {
    if (Math.abs(video.currentTime - t) < 1e-4 && video.readyState >= 2) return resolve(video.currentTime);
    let mediaTime = null, seeked = false, settled = false, rvfc = 0;
    const finish = () => {
      if (settled) return; settled = true; clearTimeout(guard); clearTimeout(soft);
      if (rvfc) { try { video.cancelVideoFrameCallback(rvfc); } catch { /* fine */ } }
      resolve(mediaTime ?? video.currentTime);
    };
    let soft = 0;
    const guard = setTimeout(() => { if (!settled) { settled = true; reject(new Error('The video stopped responding while stepping through frames.')); } }, 8000);
    if (HAS_RVFC) rvfc = video.requestVideoFrameCallback((_n, meta) => { rvfc = 0; mediaTime = meta.mediaTime; if (seeked) finish(); });
    video.addEventListener('seeked', () => {
      seeked = true;
      if (!HAS_RVFC || mediaTime !== null) finish(); else soft = setTimeout(finish, 120); // frame callback may not fire for an identical frame
    }, { once: true });
    video.currentTime = t;
  });
}

/** Source rectangle that cover-crops a w x h picture to the project frame. */
export function coverRect(w, h, tw = W, th = H) {
  const target = tw / th;
  if (w / h > target) { const sw = h * target; return [(w - sw) / 2, 0, sw, h]; }
  const sh = w / target; return [0, (h - sh) / 2, w, sh];
}

/**
 * Extract frames [start, start+length) as JPEG blobs at the project size.
 * Returns { blobs, fps, count, repeats } where repeats counts frames whose media time equalled the previous one.
 */
export async function extractFrames(video, { start = 0, length = 10, srcFps = 30, onProgress, cancel }) {
  // Work at the source rate up to 30 fps; faster sources are thinned by a whole factor (60 -> 30, 50 -> 25).
  const step = Math.max(1, Math.ceil(srcFps / 30 - 0.02));
  const fps = srcFps / step;
  const k0 = Math.max(0, Math.round(start * srcFps));
  const lastSrc = Math.floor((video.duration - 0.5 / srcFps) * srcFps);
  const count = Math.max(1, Math.min(Math.round(length * fps), Math.floor((lastSrc - k0) / step) + 1));
  const [sx, sy, sw, sh] = coverRect(video.videoWidth, video.videoHeight);
  const canvas = makeCanvas(W, H), ctx = canvas.getContext('2d', { alpha: false });
  ctx.imageSmoothingQuality = 'high';
  const blobs = [];
  let repeats = 0, last = -1;
  video.pause();
  for (let i = 0; i < count; i++) {
    cancel?.check();
    const t = Math.min(video.duration - 1e-3, (k0 + i * step + 0.5) / srcFps);
    const mt = await seek(video, t);
    if (HAS_RVFC && i > 0 && Math.abs(mt - last) < 1e-4) repeats++;
    last = mt;
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, W, H);
    blobs.push(await canvasToBlob(canvas, 'image/jpeg', 0.92));
    onProgress?.(i + 1, count);
  }
  return { blobs, fps, count, repeats };
}

export const isPicture = (f) => f.type ? f.type.startsWith('image/') : /\.(jpe?g|png|webp|avif|gif|bmp|svg|heic|heif)$/i.test(f.name || '');

/** Open a still picture. The second way in is for files createImageBitmap refuses, such as SVG. */
export async function openPicture(file) {
  try { const b = await createImageBitmap(file); return { pic: b, width: b.width, height: b.height, close: () => b.close() }; } catch { /* try an <img> */ }
  const url = URL.createObjectURL(file), img = new Image(); img.src = url;
  try { await img.decode(); } catch { URL.revokeObjectURL(url); throw new Error(`This browser cannot open ${file.name || 'that picture'}. Try a JPEG, PNG or WebP.`); }
  const k = /svg/.test(file.type) ? 1600 / Math.max(img.naturalWidth || 1600, img.naturalHeight || 1600) : 1; img.width = (img.naturalWidth || 1600) * k; img.height = (img.naturalHeight || 1600) * k;
  const c = makeCanvas(Math.round(img.width), Math.round(img.height)); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); return { pic: c, width: c.width, height: c.height, close() {} };
}

/** One picture at the project size (cover), on white where it is see-through. */
export async function pictureFrame({ pic, width, height }) {
  const [sx, sy, sw, sh] = coverRect(width, height), c = makeCanvas(W, H), g = c.getContext('2d', { alpha: false });
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.imageSmoothingQuality = 'high'; g.drawImage(pic, sx, sy, sw, sh, 0, 0, W, H); return canvasToBlob(c, 'image/jpeg', 0.95);
}
