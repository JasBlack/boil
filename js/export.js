// Video export and file saving.
// First choice: WebCodecs H.264 into an MP4 written by mp4-muxer (exact frame count and timing, faster than real time).
// Fallback: MediaRecorder on the canvas, which records WebM in real time.

import { Muxer, ArrayBufferTarget } from '../vendor/mp4-muxer/mp4-muxer.mjs';
import { sleep } from './util.js';

// Level 4 (28) ends at 2.1 million pixels, which is a 16:9 full hd picture. Squarer shapes go over it and need level 5 or up (32, 33, 34).
const H264 = ['avc1.640028', 'avc1.640032', 'avc1.640033', 'avc1.640034', 'avc1.4d0028', 'avc1.4d0032', 'avc1.42E01F', 'avc1.42001f', 'avc1.420032'];

/** Which export route this browser has: { kind:'mp4'|'webm'|'none', codec, label }. */
export async function exportSupport(width, height, fps, bitrate = 10_000_000) {
  if (typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined') {
    const base = { width, height, bitrate, framerate: fps };
    for (const codec of H264) {
      for (const extra of [{ avc: { format: 'avc' } }, { avc: { format: 'avc' }, hardwareAcceleration: 'prefer-software' }]) {
        try {
          const cfg = { ...base, codec, ...extra };
          const r = await VideoEncoder.isConfigSupported(cfg);
          if (r.supported) return { kind: 'mp4', muxCodec: 'avc', config: cfg, label: 'MP4 (H.264)' };
        } catch { /* try the next one */ }
      }
    }
    try {
      const cfg = { ...base, codec: 'vp09.00.40.08' };
      if ((await VideoEncoder.isConfigSupported(cfg)).supported) return { kind: 'mp4', muxCodec: 'vp9', config: cfg, label: 'MP4 (VP9: plays in browsers and VLC, not in Mac previews or QuickTime)' };
    } catch { /* fall through */ }
  }
  if (typeof MediaRecorder !== 'undefined' && HTMLCanvasElement.prototype.captureStream) {
    for (const mime of ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']) {
      if (MediaRecorder.isTypeSupported(mime)) return { kind: 'webm', mime, label: 'WebM (this browser cannot write MP4 here)' };
    }
  }
  return { kind: 'none', label: 'This browser cannot record video.' };
}

/**
 * Encode `count` frames. drawFrame(j) must leave frame j on `canvas` before it resolves.
 * Resolves with { blob, ext, label, frames }.
 */
export async function encodeVideo({ canvas, fps, count, drawFrame, onProgress, cancel, support, audio }) {
  support = support || await exportSupport(canvas.width, canvas.height, fps);
  if (support.kind === 'mp4') return encodeMp4({ canvas, fps, count, drawFrame, onProgress, cancel, support, audio });
  if (support.kind === 'webm') return recordWebm({ canvas, fps, count, drawFrame, onProgress, cancel, support });
  throw new Error(support.label);
}

// AAC where the browser can write it (Chrome and Safari on a Mac), otherwise Opus.
const SOUNDS = [['aac', 'mp4a.40.2'], ['opus', 'opus']];
async function soundSupport(audio) {
  if (typeof AudioEncoder === 'undefined') return null;
  for (const [mux, codec] of SOUNDS) { const config = { codec, sampleRate: audio.rate, numberOfChannels: 2, bitrate: 160_000 }; try { if ((await AudioEncoder.isConfigSupported(config)).supported) return { mux, config }; } catch { /* try the next one */ } }
  return null;
}
async function encodeSound(muxer, audio, config) {
  let failure = null;
  const enc = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: (e) => { failure = failure || e; } }); enc.configure(config); const n = audio.channels[0].length, step = 4800;
  for (let i = 0; i < n; i += step) { const k = Math.min(step, n - i), d = new Float32Array(k * 2); d.set(audio.channels[0].subarray(i, i + k), 0); d.set(audio.channels[1].subarray(i, i + k), k); const a = new AudioData({ format: 'f32-planar', sampleRate: audio.rate, numberOfFrames: k, numberOfChannels: 2, timestamp: Math.round(i / audio.rate * 1e6), data: d }); enc.encode(a); a.close(); }
  await enc.flush(); if (enc.state !== 'closed') enc.close(); if (failure) throw failure;
}

async function encodeMp4({ canvas, fps, count, drawFrame, onProgress, cancel, support, audio }) {
  const snd = audio ? await soundSupport(audio) : null;
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: support.muxCodec, width: canvas.width, height: canvas.height, frameRate: fps },
    ...(snd ? { audio: { codec: snd.mux, numberOfChannels: 2, sampleRate: audio.rate } } : {}),
    fastStart: 'in-memory', firstTimestampBehavior: 'offset',
  });
  let failure = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => { try { muxer.addVideoChunk(chunk, meta); } catch (e) { failure = failure || e; } },
    error: (e) => { failure = failure || e; },
  });
  encoder.configure(support.config);
  const gop = Math.max(1, Math.round(fps * 2));
  try {
    for (let j = 0; j < count; j++) {
      cancel?.check();
      if (failure) throw failure;
      await drawFrame(j);
      const frame = new VideoFrame(canvas, { timestamp: Math.round((j * 1e6) / fps), duration: Math.round(1e6 / fps) });
      encoder.encode(frame, { keyFrame: j % gop === 0 });
      frame.close();
      while (encoder.encodeQueueSize > 3 && !failure) await Promise.race([new Promise((r) => encoder.addEventListener('dequeue', r, { once: true })), sleep(200)]); // not a timer alone: those nearly stop while the page is behind another window
      onProgress?.(j + 1, count);
    }
    await encoder.flush();
    if (failure) throw failure;
    if (snd) await encodeSound(muxer, audio, snd.config);
    muxer.finalize();
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  return { blob: new Blob([muxer.target.buffer], { type: 'video/mp4' }), ext: 'mp4', label: support.label, frames: count, sound: snd ? snd.mux : null };
}

async function recordWebm({ canvas, fps, count, drawFrame, onProgress, cancel, support }) {
  const stream = canvas.captureStream(0);
  const track = stream.getVideoTracks()[0];
  const rec = new MediaRecorder(stream, { mimeType: support.mime, videoBitsPerSecond: 10_000_000 });
  const parts = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) parts.push(e.data); };
  const stopped = new Promise((res, rej) => { rec.onstop = res; rec.onerror = (e) => rej(e.error || new Error('recording failed')); });
  rec.start();
  try {
    const t0 = performance.now();
    for (let j = 0; j < count; j++) {
      cancel?.check();
      await drawFrame(j);
      if (track.requestFrame) track.requestFrame();
      onProgress?.(j + 1, count);
      const due = t0 + ((j + 1) * 1000) / fps; // the recorder works in real time, so keep to the clock
      const wait = due - performance.now();
      if (wait > 0) await sleep(wait);
    }
    await sleep(120);
  } finally {
    if (rec.state !== 'inactive') rec.stop();
    track.stop();
  }
  await stopped;
  return { blob: new Blob(parts, { type: 'video/webm' }), ext: 'webm', label: support.label, frames: count };
}

// ---- saving ----

let downloads; // promise of the artifact downloads capability, or of null outside an artifact

function getDownloads() {
  if (downloads === undefined) {
    const use = window.claude && window.claude.use;
    downloads = use ? Promise.resolve().then(() => window.claude.use('downloads')).catch(() => null) : Promise.resolve(null);
  }
  return downloads;
}

/** Ask for the capability early so the save itself is quick. Safe to call anywhere. */
export function warmDownloads() { getDownloads(); }

/**
 * Save a blob as a file. Inside a claude.ai artifact this goes through the downloads capability;
 * anywhere else it is an ordinary download link. Resolves with 'saved' | 'declined' | 'link'.
 */
export async function saveFile(blob, filename) {
  const d = await getDownloads();
  if (d && d.save) {
    try { await d.save({ filename, data: blob }); return 'saved'; }
    catch (e) {
      const code = e && e.code;
      if (code === 'declined') return 'declined';
      if (code === 'rate_limited') throw new Error('Too many saves in a short time. Wait a moment and press Save file again.');
      throw new Error('The file could not be saved here' + (code ? ` (${code})` : '') + '. The result is still playable below.');
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.style.display = 'none';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return 'link';
}
