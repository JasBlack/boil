// Face points (478 per face, MediaPipe) for every face region the segmenter found. Each face is cropped and enlarged first,
// because the detector misses small faces in a wide shot.
import { FaceLandmarker } from '../vendor/mediapipe/vision_bundle.mjs';
import { makeCanvas } from './util.js'; import { bytes } from './download.js';
const SURE = [.5, .95]; // measured: faces of people pass at .98, dogs, cats and apes stop well below. A face missed here is still drawn from the picture, a wrong one puts a human face on a dog
const N = 384, root = new URL('..', import.meta.url);
let ready = null, lm = null; const crop = makeCanvas(N, N), ctx = crop.getContext('2d', { alpha: false });
export function initFaces() {
  let url; return ready ||= Promise.all([bytes(new URL('models/face_landmarker.task', root)), bytes(new URL('vendor/mediapipe/wasm/vision_wasm_internal.wasm', root))]).then(([model, wasm]) => FaceLandmarker.createFromOptions({ wasmLoaderPath: new URL('vendor/mediapipe/wasm/vision_wasm_internal.js', root).href, wasmBinaryPath: url = URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' })) },
    { baseOptions: { modelAssetBuffer: model, delegate: 'CPU' }, runningMode: 'IMAGE', numFaces: 1, minFaceDetectionConfidence: SURE[0], minFacePresenceConfidence: SURE[1] })).then((f) => { lm = f; }).catch((e) => { ready = null; throw e; }).finally(() => url && URL.revokeObjectURL(url));
}
/** image: canvas or bitmap; labels, regions: segmentation of the same frame. quick: at most three faces. Returns [[[x, y] x 478], ...] in pixels. */
export function findFaces(image, labels, regions, w, h, quick = false) {
  const out = []; if (!lm) return out; const boxes = new Map();
  for (const r of regions) if (r.kind === 'face') boxes.set(r.id, [w, h, 0, 0, 0]);
  if (!boxes.size) return out;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const b = boxes.get(labels[y * w + x]); if (b) { if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; b[4]++; } }
  const min = Math.min(w, h) * .045;
  for (const [x0, y0, x1, y1, n] of [...boxes.values()].sort((a, b) => b[4] - a[4]).slice(0, quick ? 3 : 5)) {
    const s = Math.max(x1 - x0, y1 - y0); if (n < 60 || s < min) continue; const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    for (const k of quick ? [2.1, 2.8] : [1.9, 2.8]) { const S = s * k, ox = cx - S / 2, oy = cy - S / 2; ctx.fillStyle = '#777'; ctx.fillRect(0, 0, N, N); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(image, ox, oy, S, S, 0, 0, N, N);
      const f = lm.detect(crop).faceLandmarks?.[0]; if (!f || f.length < 478) continue; const P = f.map((p) => [ox + p.x * S, oy + p.y * S]);
      if (!out.some((q) => Math.hypot(q[1][0] - P[1][0], q[1][1] - P[1][1]) < s * .25)) out.push(P); break; }
  }
  return out;
}
