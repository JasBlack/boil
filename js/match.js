// match.js: match cuts between video clips. Dependency-free ES module, no DOM, runs in a page, a Worker or Node.
//
// Coordinates
//   source units  x from -ar/2 to ar/2, y from -0.5 to 0.5, y down, frame height = 1 (ar = width / height)
//   fit units     source units times the clip's cover-fit factor for the output aspect, so output height = 1
//   A `transform` {scale, rotate, tx, ty} maps B's fit units to A's:  a = scale * R(rotate) * b + (tx, ty)
//   A `camera` {x, y, h, r} is the window of a clip that fills the output: centre, height (1 = plain cover fit,
//   smaller = zoomed in) and rotation of the picture. Use cameraMatrix() to get canvas setTransform values.

const MAP = 80;            // long side of the per-frame maps used for overlays
const FLOW = 128;          // long side of the picture used for block matching
const CH = 8;              // map channels: mask, mask gradient x y, edge double-angle x y, L, a, b
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ramp = (v, a, b) => clamp((v - a) / (b - a), 0, 1);
const smooth = (t) => t * t * (3 - 2 * t);

// MediaPipe pose points that are used, with their weight in the pose score. Order matters for JOINT below.
const JOINTS = [0, 2, 5, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
const JWEIGHT = [1.6, 0.7, 0.7, 0.7, 0.7, 1.4, 1.4, 1.2, 1.2, 1.4, 1.4, 1, 1, 1, 1, 0.8, 0.8];
const NJ = JOINTS.length;

/** Mode weights. Any of these can be overridden with options.weights. */
export const MODES = {
  shape: { shape: 0.50, pose: 0.16, position: 0.10, movement: 0.08, composition: 0.08, colour: 0.08 },
  pose: { shape: 0.16, pose: 0.54, position: 0.10, movement: 0.10, composition: 0.04, colour: 0.06 },
  movement: { shape: 0.22, pose: 0.18, position: 0.10, movement: 0.40, composition: 0.04, colour: 0.06 },
  composition: { shape: 0.12, pose: 0.04, position: 0.10, movement: 0.08, composition: 0.52, colour: 0.14 },
};
const PARTS = Object.keys(MODES.shape);

export const DEFAULTS = {
  mode: 'shape', weights: null, outputAspect: 9 / 16,
  scale: [0.7, 1.6], rotate: 6 * Math.PI / 180, maxZoom: 1.7,
  lead: 0.5, tail: 0.5,          // seconds of footage A must have before the cut and B after it
  step: null,                    // coarse search step in frames; null = 4 for movement and sequences, 6 otherwise
  max: 24, perPair: 2, minScore: 0.5, spacing: 0.6, bothWays: false, budget: 360,
};

// ------------------------------------------------------------------ small image helpers

/** Box-average a plane-interleaved image down (or up) to dw x dh. Returns Float32Array dw*dh*ch. */
function resample(src, w, h, stride, ch, dw, dh) {
  const out = new Float32Array(dw * dh * ch);
  for (let y = 0; y < dh; y++) {
    const y0 = Math.min(h - 1, Math.floor(y * h / dh)), y1 = Math.max(y0 + 1, Math.min(h, Math.floor((y + 1) * h / dh)));
    for (let x = 0; x < dw; x++) {
      const x0 = Math.min(w - 1, Math.floor(x * w / dw)), x1 = Math.max(x0 + 1, Math.min(w, Math.floor((x + 1) * w / dw)));
      const n = (y1 - y0) * (x1 - x0), o = (y * dw + x) * ch;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0, i = (yy * w + x0) * stride; xx < x1; xx++, i += stride) for (let c = 0; c < ch; c++) out[o + c] += src[i + c];
      for (let c = 0; c < ch; c++) out[o + c] /= n;
    }
  }
  return out;
}

/** 1-2-1 blur, `passes` times, edges repeated. */
function blur(a, w, h, passes) {
  let s = Float32Array.from(a), d = new Float32Array(a.length);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) d[i] = 0.25 * s[x ? i - 1 : i] + 0.5 * s[i] + 0.25 * s[x < w - 1 ? i + 1 : i];
    for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) s[i] = 0.25 * d[y ? i - w : i] + 0.5 * d[i] + 0.25 * d[y < h - 1 ? i + w : i];
  }
  return s;
}

const LIN = new Float32Array(256).map((_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const labf = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
function toLab(rgb, n) {
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = LIN[rgb[i * 3] | 0], g = LIN[rgb[i * 3 + 1] | 0], b = LIN[rgb[i * 3 + 2] | 0];
    const x = labf((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), y = labf(0.2126 * r + 0.7152 * g + 0.0722 * b), z = labf((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
    out[i * 3] = 116 * y - 16; out[i * 3 + 1] = 500 * (x - y); out[i * 3 + 2] = 200 * (y - z);
  }
  return out;
}

/** Connected parts of a map above a threshold. Returns {label: Int16Array, sizes: number[]} (label 0 = outside). */
function components(a, w, h, thr) {
  const label = new Int16Array(w * h), sizes = [0], stack = [];
  for (let i = 0; i < a.length; i++) {
    if (label[i] || a[i] <= thr) continue;
    const id = sizes.length; let n = 0; stack.push(i); label[i] = id;
    while (stack.length) {
      const j = stack.pop(), x = j % w, y = (j / w) | 0; n++;
      if (x > 0 && !label[j - 1] && a[j - 1] > thr) { label[j - 1] = id; stack.push(j - 1); }
      if (x < w - 1 && !label[j + 1] && a[j + 1] > thr) { label[j + 1] = id; stack.push(j + 1); }
      if (y > 0 && !label[j - w] && a[j - w] > thr) { label[j - w] = id; stack.push(j - w); }
      if (y < h - 1 && !label[j + w] && a[j + w] > thr) { label[j + w] = id; stack.push(j + w); }
    }
    sizes.push(n);
  }
  return { label, sizes };
}

function weightedMedian(v, w) {
  const idx = v.map((_, i) => i).sort((a, b) => v[a] - v[b]); let tot = 0, s = 0;
  for (const x of w) tot += x;
  for (const i of idx) { s += w[i]; if (s >= tot / 2) return v[i]; }
  return 0;
}

// ------------------------------------------------------------------ describe

/**
 * Landmarks in pixels (x, y, visibility or z triples) to the 0..1 form describe() expects.
 */
export function normaliseLandmarks(points, width, height) {
  if (!points) return null;
  const out = Float32Array.from(points);
  for (let i = 0; i < out.length; i += 3) { out[i] /= width; out[i + 1] /= height; }
  return out;
}

function readPose(p, ar) {
  if (!p || p.length < 99 || !Number.isFinite(p[0])) return null;
  const j = new Float32Array(NJ * 3); let vis = 0;
  for (let k = 0; k < NJ; k++) {
    const i = JOINTS[k] * 3, x = p[i], y = p[i + 1];
    let v = p[i + 2]; v = Number.isFinite(v) ? v : 0;
    if (x < 0 || x > 1 || y < 0 || y > 1) v = 0;   // outside the picture: a guess, not a sighting
    j[k * 3] = (x - 0.5) * ar; j[k * 3 + 1] = y - 0.5; j[k * 3 + 2] = v; vis += v;
  }
  const at = (k) => [j[k * 3], j[k * 3 + 1]], d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const sh = [(j[15] + j[18]) / 2, (j[16] + j[19]) / 2], hip = [(j[33] + j[36]) / 2, (j[34] + j[37]) / 2];
  const body = Math.max(d(at(5), at(6)), 1.3 * d(at(0), sh), j[35] + j[38] > 1 ? 0.7 * d(sh, hip) : 0);
  // which way the head points on screen (-1 left .. 1 right), and whether we see the front (1) or the back (-1)
  const head = 0.6 * d(at(0), sh) + 1e-4;
  const ears = (j[9] + j[12]) / 2, yaw = Math.tanh(2.2 * (j[0] - ears) / head * 0.6);
  const front = clamp((j[15] - j[18]) / (0.5 * body + 1e-4), -1, 1);
  return { joints: j, vis: vis / NJ, body, sh, yaw, front, cx: (sh[0] + j[0]) / 2, cy: (sh[1] + j[1]) / 2 };
}

function readFace(f, ar) {
  if (!f) return null;
  if (f.length === undefined) return f.w > 0 ? { x: (f.x + f.w / 2 - 0.5) * ar, y: f.y + f.h / 2 - 0.5, size: f.h, roll: 0, yaw: f.yaw ?? null } : null;
  if (f.length < 468 * 3 || !Number.isFinite(f[0])) return null;
  const P = (i) => [(f[i * 3] - 0.5) * ar, f[i * 3 + 1] - 0.5];
  const top = P(10), chin = P(152), l = P(234), r = P(454), nose = P(1), e1 = P(33), e2 = P(263);
  const half = Math.hypot(r[0] - l[0], r[1] - l[1]) / 2 + 1e-6, mx = (l[0] + r[0]) / 2;
  const ey = [(e1[0] + e2[0]) / 2, (e1[1] + e2[1]) / 2];
  return { x: ey[0], y: ey[1], size: Math.hypot(top[0] - chin[0], top[1] - chin[1]), roll: Math.atan2(e2[1] - e1[1], e2[0] - e1[0]), yaw: clamp((nose[0] - mx) / half, -1, 1) };
}

/** Frequency-tuned saliency plus motion contrast: something to treat as the subject when nobody is in shot. */
function salientObject(lab, w, h) {
  const n = w * h; const m = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) m[c] += lab[i * 3 + c] / n;
  const s = new Float32Array(n);
  for (let i = 0; i < n; i++) s[i] = Math.hypot(0.8 * (lab[i * 3] - m[0]), 1.3 * (lab[i * 3 + 1] - m[1]), 1.3 * (lab[i * 3 + 2] - m[2]));
  const b = blur(s, w, h, 2); let mean = 0, sq = 0;
  for (const v of b) { mean += v / n; sq += v * v / n; }
  const sd = Math.sqrt(Math.max(1e-6, sq - mean * mean)), thr = mean + sd;
  const { label, sizes } = components(b, w, h, thr);
  let best = 0, bestV = 0, total = 0;
  const cx = new Float32Array(sizes.length), cy = new Float32Array(sizes.length), edge = new Float32Array(sizes.length);
  for (let i = 0; i < n; i++) { const l = label[i], x = i % w, y = (i / w) | 0; cx[l] += x; cy[l] += y; if (l) total++; if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge[l]++; }
  for (let l = 1; l < sizes.length; l++) {
    const px = cx[l] / sizes[l] / w - 0.5, py = cy[l] / sizes[l] / h - 0.5;
    const v = sizes[l] * Math.exp(-3 * (px * px + py * py)) / (1 + 4 * edge[l] / Math.sqrt(sizes[l]));
    if (v > bestV) { bestV = v; best = l; }
  }
  const out = new Float32Array(n); if (!best) return { mask: out, conf: 0 };
  let inside = 0; for (let i = 0; i < n; i++) if (label[i] === best) { out[i] = 1; inside += b[i]; }
  // trust it when it is one clear blob of a sensible size that stands out and does not run off the frame
  const area = sizes[best] / n, alone = sizes[best] / total, stand = inside / sizes[best] / (mean + 1e-3);
  const conf = ramp(area, 0.008, 0.03) * ramp(0.6, area, area + 0.2) * ramp(alone, 0.4, 0.85) * ramp(stand, 1.6, 3) * (1 - ramp(edge[best] / Math.sqrt(sizes[best]), 0.3, 1.2));
  return { mask: out, conf };
}

/** The largest thing that moves against the background (a tram, a ball), from the block motion. */
function movingObject(flow, fw, fh, w, h, dt) {
  const B = 8, gw = Math.floor(fw / B), gh = Math.floor(fh / B), on = new Float32Array(gw * gh), cu = weightedMedian(flow.map((b) => b.u), flow.map((b) => b.w)), cv = weightedMedian(flow.map((b) => b.v), flow.map((b) => b.w));
  for (const b of flow) if (Math.hypot(b.u - cu, b.v - cv) > Math.max(1, 0.15 * dt * fh) && b.w > 0.15) on[Math.floor(b.y / B) * gw + Math.floor(b.x / B)] = 1;
  const closed = Float32Array.from(on);   // plain areas inside it have no motion of their own: fill gaps between moving blocks
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) if (!on[y * gw + x]) { const at = (i, j) => i >= 0 && j >= 0 && i < gw && j < gh && on[j * gw + i]; if ((at(x - 1, y) && at(x + 1, y)) || (at(x, y - 1) && at(x, y + 1)) || (at(x - 1, y) && at(x + 2, y)) || (at(x - 2, y) && at(x + 1, y))) closed[y * gw + x] = 1; }
  const { label, sizes } = components(closed, gw, gh, 0.5); let best = 0; for (let l = 1; l < sizes.length; l++) if (!best || sizes[l] > sizes[best]) best = l;
  const mask = new Float32Array(w * h); if (!best || sizes[best] < 3) return { mask, conf: 0 };
  const up = new Float32Array(gw * gh); for (let i = 0; i < up.length; i++) up[i] = label[i] === best ? 1 : 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = clamp((x + 0.5) / w * fw / B - 0.5, 0, gw - 1.001), v = clamp((y + 0.5) / h * fh / B - 0.5, 0, gh - 1.001), a = u | 0, b = v | 0, s = u - a, t = v - b, o = b * gw + a;
    mask[y * w + x] = (1 - s) * (1 - t) * up[o] + s * (1 - t) * up[o + 1] + (1 - s) * t * up[o + gw] + s * t * up[o + gw + 1] > 0.5 ? 1 : 0;
  }
  const area = sizes[best] / (gw * gh); return { mask, conf: 0.75 * ramp(area, 0.012, 0.04) * ramp(0.6, area, area + 0.2) };
}

function linesAndCircles(L, w, h) {
  const n = w * h, gx = new Float32Array(n), gy = new Float32Array(n), g = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) { gx[i] = L[i + 1] - L[i - 1]; gy[i] = L[i + w] - L[i - w]; g[i] = Math.hypot(gx[i], gy[i]); }
  // thinned edges: local maximum across the edge
  let pts = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
    if (g[i] < 6) continue;
    const dx = Math.round(gx[i] / g[i]), dy = Math.round(gy[i] / g[i]), o = dy * w + dx;
    if (g[i] >= g[i + o] && g[i] > g[i - o]) pts.push(i);
  }
  if (pts.length > 700) { pts.sort((a, b) => g[b] - g[a]); pts.length = 700; }
  // lines: each edge point votes with its own direction
  const TB = 48, RB = 96, diag = Math.hypot(w, h), acc = new Float32Array(TB * RB);
  for (const i of pts) {
    const x = i % w - w / 2 + 0.5, y = ((i / w) | 0) - h / 2 + 0.5; let t = Math.atan2(gy[i], gx[i]); if (t < 0) t += Math.PI;
    for (let k = -1; k <= 1; k++) {
      const tb = (Math.round(t / Math.PI * TB) + k + TB) % TB, th = tb * Math.PI / TB, rho = x * Math.cos(th) + y * Math.sin(th);
      const rb = Math.round((rho / diag + 0.5) * RB); if (rb >= 0 && rb < RB) acc[tb * RB + rb] += k ? 0.6 : 1;
    }
  }
  const lines = [];
  for (let k = 0; k < 3; k++) {
    let b = 0, bi = -1; for (let i = 0; i < acc.length; i++) if (acc[i] > b) { b = acc[i]; bi = i; }
    if (bi < 0) break;
    const tb = (bi / RB) | 0, rb = bi % RB, th = tb * Math.PI / TB;
    const len = Math.min(w / Math.max(1e-6, Math.abs(Math.sin(th))), h / Math.max(1e-6, Math.abs(Math.cos(th))));
    const strength = Math.min(1, b / len); if (strength < 0.4) break;
    lines.push({ theta: th, rho: (rb / RB - 0.5) * diag / h, strength });
    for (let dt = -3; dt <= 3; dt++) for (let dr = -4; dr <= 4; dr++) { const t2 = tb + dt, r2 = (t2 < 0 || t2 >= TB ? RB - rb : rb) + dr; if (r2 >= 0 && r2 < RB) acc[((t2 + TB) % TB) * RB + r2] = 0; }
  }
  // circles: edge points vote along their gradient for a centre at each radius
  const circles = [], rMax = Math.floor(Math.min(w, h) * 0.46), votes = new Float32Array(n), found = [];
  for (let r = 4; r <= rMax; r += r < 12 ? 1 : 2) {
    votes.fill(0);
    for (const i of pts) for (let s = -1; s <= 1; s += 2) {
      const x = Math.round(i % w + s * r * gx[i] / g[i]), y = Math.round(((i / w) | 0) + s * r * gy[i] / g[i]);
      if (x > 0 && y > 0 && x < w - 1 && y < h - 1) votes[y * w + x]++;
    }
    let b = 0, bi = -1;
    for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) { if (!votes[i]) continue; const v = votes[i] + votes[i - 1] + votes[i + 1] + votes[i - w] + votes[i + w]; if (v > b) { b = v; bi = i; } }
    const strength = b / (2 * Math.PI * r); if (strength > 0.55 && b > 18) found.push({ px: bi % w, py: (bi / w) | 0, r, strength });
  }
  found.sort((a, b) => b.strength * Math.sqrt(b.r) - a.strength * Math.sqrt(a.r));
  for (const c of found) {
    // the votes must come from all round, not from one side
    const sect = new Uint8Array(12);
    for (const i of pts) { const dx = i % w - c.px, dy = ((i / w) | 0) - c.py, d = Math.hypot(dx, dy); if (Math.abs(d - c.r) < 1.6 && Math.abs(dx * gx[i] + dy * gy[i]) > 0.85 * d * g[i]) sect[((Math.atan2(dy, dx) / Math.PI + 1) * 6 | 0) % 12] = 1; }
    const round = sect.reduce((a, b) => a + b, 0) / 12;
    if (round >= 0.75 && !circles.some((k) => Math.hypot(k.px - c.px, k.py - c.py) < 0.5 * k.r)) circles.push({ ...c, strength: Math.min(1, c.strength) * round });
    if (circles.length === 2) break;
  }
  return { lines, circles: circles.map((c) => ({ x: (c.px + 0.5 - w / 2) / h, y: (c.py + 0.5 - h / 2) / h, r: c.r / h, strength: c.strength })) };
}

/** Block matching from picture P to picture Q (luma, w x h). Returns blocks {x, y, u, v, w} in pixels. */
function blockFlow(P, Q, w, h, R = 8, B = 8) {
  const out = [], S = 2 * R + 1, sad = new Float32Array(S * S);
  for (let by = 0; by + B <= h; by += B) for (let bx = 0; bx + B <= w; bx += B) {
    let mean = 0, sq = 0;
    for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) { const v = P[(by + y) * w + bx + x]; mean += v; sq += v * v; }
    const sd = Math.sqrt(Math.max(0, sq / (B * B) - (mean / (B * B)) ** 2)); if (sd < 2) continue;
    let best = Infinity, bu = 0, bv = 0, sum = 0, cnt = 0; sad.fill(1e9);
    for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) {
      if (by + v < 0 || by + v + B > h || bx + u < 0 || bx + u + B > w) continue;
      let s = 0;
      for (let y = 0; y < B; y++) { let a = (by + y) * w + bx, b = (by + v + y) * w + bx + u; for (let x = 0; x < B; x++, a++, b++) { const d = P[a] - Q[b]; s += d < 0 ? -d : d; } }
      sad[(v + R) * S + u + R] = s; sum += s; cnt++;
      const c = s + 0.6 * (Math.abs(u) + Math.abs(v)); if (c < best) { best = c; bu = u; bv = v; }
    }
    const at = (u, v) => (Math.abs(u) > R || Math.abs(v) > R ? 1e9 : sad[(v + R) * S + u + R]), s0 = at(bu, bv);
    const sub = (m, p) => (m > 1e8 || p > 1e8 || m + p - 2 * s0 < 1e-3 ? 0 : clamp(0.5 * (m - p) / (m + p - 2 * s0), -0.5, 0.5));
    const conf = ramp(1 - s0 / (sum / cnt + 1e-3), 0.25, 0.75) * ramp(sd, 2, 8);
    if (conf > 0.02) out.push({ x: bx + B / 2, y: by + B / 2, u: bu + sub(at(bu - 1, bv), at(bu + 1, bv)), v: bv + sub(at(bu, bv - 1), at(bu, bv + 1)), w: conf });
  }
  return out;
}

/**
 * One frame to one feature.
 * @param {FrameInput} input  {width, height, data (RGB or RGBA bytes), mask? (0..255, same size), poses?: Float32Array(99)[],
 *                             faces?: (Float32Array(1434)|{x,y,w,h})[]}; landmarks are 0..1 of the frame. A single `pose` / `face` also works.
 * @param {{prev?: FrameInput, next?: FrameInput, dt?: number, subject?: {x,y}}} [around]  neighbours for motion, `dt` = seconds from prev to next;
 *                             `subject` = where the subject was in the frame before (keeps the same person in a group).
 */
export function describe(input, around = {}) {
  const { width: w, height: h, data } = input, ar = w / h, stride = Math.round(data.length / (w * h));
  const mw = ar >= 1 ? MAP : Math.round(MAP * ar), mh = ar >= 1 ? Math.round(MAP / ar) : MAP, n = mw * mh;
  const lab = toLab(resample(data, w, h, stride, 3, mw, mh), n);
  const L = new Float32Array(n); for (let i = 0; i < n; i++) L[i] = lab[i * 3];

  // --- block motion between the neighbours
  const before = around.prev || (around.next && input), after = around.next || (around.prev && input); let flow = null;
  const fw = ar >= 1 ? FLOW : Math.round(FLOW * ar), fh = ar >= 1 ? Math.round(FLOW / ar) : FLOW;
  if (before && after && around.dt > 0) {
    const luma = (f) => { const c = resample(f.data, f.width, f.height, stride, 3, fw, fh), o = new Float32Array(fw * fh); for (let i = 0; i < o.length; i++) o[i] = 0.3 * c[i * 3] + 0.59 * c[i * 3 + 1] + 0.11 * c[i * 3 + 2]; return o; };
    flow = blockFlow(luma(before), luma(after), fw, fh);
  }

  // --- who is the subject
  const poses = (input.poses || [input.pose]).map((p) => readPose(p, ar));
  const faces = (input.faces || [input.face]).map((f) => readFace(f, ar));
  let mask = input.mask ? resample(input.mask, w, h, 1, 1, mw, mh) : new Float32Array(n);
  for (let i = 0; i < n; i++) mask[i] /= 255;
  const comp = components(mask, mw, mh, 0.45);
  const labelAt = (x, y) => { const px = Math.floor((x / ar + 0.5) * mw), py = Math.floor((y + 0.5) * mh); return px < 0 || py < 0 || px >= mw || py >= mh ? 0 : comp.label[py * mw + px]; };
  let pose = null, face = null, own = 0, ownSet = null, bestV = 0;
  poses.forEach((p, k) => {
    if (!p) return;
    let hit = 0, seen = 0; const votes = new Map();
    for (let j = 0; j < NJ; j++) if (p.joints[j * 3 + 2] > 0.5) { seen++; const l = labelAt(p.joints[j * 3], p.joints[j * 3 + 1]); if (l) { hit++; votes.set(l, (votes.get(l) || 0) + 1); } }
    if (seen < 4 || (input.mask && hit < 0.5 * seen)) return;
    let v = p.body * p.vis * Math.exp(-1.5 * (p.cx * p.cx / (ar * ar) + p.cy * p.cy));
    if (around.subject) v *= 0.15 + Math.exp(-((p.cx - around.subject.x) ** 2 + (p.cy - around.subject.y) ** 2) / 0.02);
    if (v > bestV) {
      bestV = v; pose = p; own = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] || 0; ownSet = new Set(votes.keys());   // a matte can break into pieces
      const at = (f) => (f && Math.hypot(f.x - p.joints[0], f.y - p.joints[1]) < 1.2 * f.size ? f : null);
      face = at(faces[k]) || faces.map(at).find(Boolean) || null;
    }
  });
  if (!own) for (let l = 1; l < comp.sizes.length; l++) if (!own || comp.sizes[l] > comp.sizes[own]) own = l;
  let kind = 'scene', trust = 0;
  if (own && !ownSet) ownSet = new Set([own]);
  let area0 = 0; if (own) for (const l of ownSet) area0 += comp.sizes[l] / n;
  if (own && (pose ? area0 > 0.006 : area0 > 0.03)) {
    kind = 'person'; trust = pose ? 1 : ramp(area0, 0.03, 0.08) * 0.8;
    const is = (i) => i >= 0 && i < n && ownSet.has(comp.label[i]), keep = new Uint8Array(n);
    for (let i = 0; i < n; i++) keep[i] = is(i) || (!comp.label[i] && (is(i + 1) || is(i - 1) || is(i + mw) || is(i - mw))) ? 1 : 0;
    for (let i = 0; i < n; i++) if (!keep[i]) mask[i] = 0;
  } else {
    pose = face = null;
    const move = flow && movingObject(flow, fw, fh, mw, mh, around.dt), still = salientObject(lab, mw, mh), s = move && move.conf > still.conf ? move : still;
    if (s.conf > 0.15) { kind = 'object'; trust = s.conf; mask = s.mask; } else mask = new Float32Array(n);
  }

  // --- mask moments
  let subject = null;
  if (kind !== 'scene') {
    let m = 0, sx = 0, sy = 0, xx = 0, yy = 0, xy = 0, x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (let y = 0, i = 0; y < mh; y++) for (let x = 0; x < mw; x++, i++) {
      const v = mask[i]; if (v < 0.05) continue; const X = ((x + 0.5) / mw - 0.5) * ar, Y = (y + 0.5) / mh - 0.5;
      m += v; sx += v * X; sy += v * Y; xx += v * X * X; yy += v * Y * Y; xy += v * X * Y;
      if (v > 0.5) { if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; }
    }
    if (m > 1) {
      const cx = sx / m, cy = sy / m, a = xx / m - cx * cx, b = yy / m - cy * cy, c = xy / m - cx * cy, q = Math.hypot(a - b, 2 * c);
      subject = { x: cx, y: cy, area: m / n, size: Math.sqrt(m / n * ar), angle: 0.5 * Math.atan2(2 * c, a - b), stretch: Math.sqrt((a + b + q) / Math.max(1e-6, a + b - q)), box: [x0, y0, x1, y1] };
    } else { kind = 'scene'; trust = 0; pose = face = null; }
  }

  // --- overlay maps
  const mb = blur(mask, mw, mh, 2), Lb = blur(L, mw, mh, 1), map = new Int8Array(n * CH);
  const ex = new Float32Array(n), ey = new Float32Array(n), mag = new Float32Array(n); let mm = 0;
  const g = (a, x, y) => a[clamp(y, 0, mh - 1) * mw + clamp(x, 0, mw - 1)];
  for (let y = 0, i = 0; y < mh; y++) for (let x = 0; x < mw; x++, i++) {
    const gx = g(Lb, x + 1, y) - g(Lb, x - 1, y), gy = g(Lb, x, y + 1) - g(Lb, x, y - 1), m = Math.hypot(gx, gy);
    mag[i] = m; mm += m / n; if (m > 1e-3) { ex[i] = (gx * gx - gy * gy) / m / m; ey[i] = 2 * gx * gy / m / m; }
  }
  const knee = Math.max(4, 1.5 * mm); let detail = 0;
  for (let i = 0; i < n; i++) { const k = mag[i] * mag[i] / (mag[i] * mag[i] + knee * knee); ex[i] *= k; ey[i] *= k; detail += k / n; }
  const eb = blur(ex, mw, mh, 1), fb = blur(ey, mw, mh, 1);
  for (let y = 0, i = 0; y < mh; y++) for (let x = 0; x < mw; x++, i++) {
    const o = i * CH;
    map[o] = Math.round(clamp(mask[i], 0, 1) * 127);
    map[o + 1] = clamp(Math.round((g(mb, x + 1, y) - g(mb, x - 1, y)) * 200), -127, 127);
    map[o + 2] = clamp(Math.round((g(mb, x, y + 1) - g(mb, x, y - 1)) * 200), -127, 127);
    map[o + 3] = Math.round(clamp(eb[i], -1, 1) * 127); map[o + 4] = Math.round(clamp(fb[i], -1, 1) * 127);
    map[o + 5] = Math.round(clamp(lab[i * 3], 0, 100)); map[o + 6] = clamp(Math.round(lab[i * 3 + 1]), -127, 127); map[o + 7] = clamp(Math.round(lab[i * 3 + 2]), -127, 127);
  }

  // --- motion, in frame heights per second
  let motion = null;
  if (flow) {
    const sets = { s: [[], [], []], c: [[], [], []] };
    for (const b of flow) { const m = mb[Math.min(mh - 1, Math.floor(b.y / fh * mh)) * mw + Math.min(mw - 1, Math.floor(b.x / fw * mw))]; const t = m > 0.6 ? sets.s : m < 0.15 ? sets.c : null; if (t) { t[0].push(b.u); t[1].push(b.v); t[2].push(b.w); } }
    const k = 1 / fh / around.dt, med = (t) => (t[0].length >= 2 ? { x: weightedMedian(t[0], t[2]) * k, y: weightedMedian(t[1], t[2]) * k } : null);
    motion = { subject: med(sets.s), camera: med(sets.c), joints: null };
  }

  return { ar, kind, trust, subject, pose, face, map, mw, mh, detail, ...linesAndCircles(L, mw, mh), motion };
}

/**
 * All frames of one clip. Adds what needs time: the same subject throughout, smoothed points and motion, and hard cuts inside the clip.
 * @param {{id: string, fps: number, frames: FrameInput[] | ((i:number)=>FrameInput), count?: number, every?: number}} clip
 * @returns {Clip} {id, fps, count, ar, frames: Feature[], shots: [first, last][]}
 */
export function describeClip(clip, onProgress) {
  const count = clip.count ?? clip.frames.length, get = typeof clip.frames === 'function' ? clip.frames : (i) => clip.frames[i];
  const F = []; let at = null, cur = get(0), prev = null, next = null;
  for (let i = 0; i < count; i++) {
    next = i + 1 < count ? get(i + 1) : null;
    const f = describe(cur, { prev, next, dt: ((prev ? 1 : 0) + (next ? 1 : 0)) / clip.fps, subject: at });
    if (f.pose) at = { x: f.pose.cx, y: f.pose.cy };
    F.push(f); prev = cur; cur = next; onProgress?.(i + 1, count);
  }
  const shots = findShots(F); smoothClip(F, shots, clip.fps);
  return { id: clip.id, fps: clip.fps, count, ar: F[0].ar, frames: F, shots };
}

/** Hard cuts already present inside a clip: most of the picture changes at once, far more than around it. */
function findShots(F) {
  const d = [0];
  for (let i = 1; i < F.length; i++) {
    const a = F[i - 1].map, b = F[i].map; let changed = 0, n = a.length / CH;
    for (let o = 0; o < a.length; o += CH) if (Math.abs(a[o + 5] - b[o + 5]) + Math.abs(a[o + 6] - b[o + 6]) + Math.abs(a[o + 7] - b[o + 7]) > 14) changed++;
    d.push(changed / n);
  }
  const shots = []; let s = 0;
  for (let i = 1; i < F.length; i++) {
    const near = []; for (let k = -6; k <= 6; k++) if (k && d[i + k] !== undefined) near.push(d[i + k]); near.sort((a, b) => a - b);
    if (d[i] > 0.4 && d[i] > 2.5 * near[near.length >> 1]) { shots.push([s, i - 1]); s = i; }
  }
  shots.push([s, F.length - 1]); return shots;
}

function smoothClip(F, shots, fps) {
  const K = [1, 2, 3, 2, 1];
  for (const [s, e] of shots) {
    const raw = F.slice(s, e + 1).map((f) => ({ j: f.pose && Float32Array.from(f.pose.joints), m: f.motion }));
    const N = raw.length, close = (a, b) => a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.15;
    for (let i = 0; i < N; i++) {
      const f = F[s + i];
      if (raw[i].j) for (let k = 0; k < NJ * 3; k++) { let v = 0, w = 0; for (let t = -2; t <= 2; t++) if (close(raw[i + t]?.j, raw[i].j)) { v += K[t + 2] * raw[i + t].j[k]; w += K[t + 2]; } f.pose.joints[k] = v / w; }
      const avg = (key) => { let x = 0, y = 0, w = 0; for (let t = -2; t <= 2; t++) { const m = raw[i + t]?.m?.[key]; if (m) { x += K[t + 2] * m.x; y += K[t + 2] * m.y; w += K[t + 2]; } } return w ? { x: x / w, y: y / w } : null; };
      f.motion = { subject: avg('subject'), camera: avg('camera'), joints: null };
    }
    // speed of each joint over about 1/6 s; a slow drift of head and shoulders also gives the subject's own speed
    const D = Math.max(1, Math.round(fps / 12));
    for (let i = 0; i < N; i++) {
      const f = F[s + i], a = F[s + Math.max(0, i - D)], b = F[s + Math.min(N - 1, i + D)], dt = (Math.min(N - 1, i + D) - Math.max(0, i - D)) / fps;
      if (!f.pose || !a.pose || !b.pose || dt <= 0 || Math.hypot(a.pose.joints[0] - b.pose.joints[0], a.pose.joints[1] - b.pose.joints[1]) > 0.35) continue;
      const v = new Float32Array(NJ * 3); let sx = 0, sy = 0, sw = 0;
      for (let k = 0; k < NJ; k++) { v[k * 3] = (b.pose.joints[k * 3] - a.pose.joints[k * 3]) / dt; v[k * 3 + 1] = (b.pose.joints[k * 3 + 1] - a.pose.joints[k * 3 + 1]) / dt; v[k * 3 + 2] = Math.min(a.pose.joints[k * 3 + 2], f.pose.joints[k * 3 + 2], b.pose.joints[k * 3 + 2]); }
      for (const k of [0, 3, 4, 5, 6]) if (v[k * 3 + 2] > 0.5) { sx += v[k * 3]; sy += v[k * 3 + 1]; sw++; }
      f.motion.joints = v; if (sw >= 2) { const m = f.motion.subject; f.motion.subject = m ? { x: (m.x + sx / sw) / 2, y: (m.y + sy / sw) / 2 } : { x: sx / sw, y: sy / sw }; }
    }
  }
}

// ------------------------------------------------------------------ transforms, windows, cameras

const mk = (s, r, tx, ty) => ({ scale: s, rotate: r, tx, ty });
const IDENTITY = mk(1, 0, 0, 0);
/** Smallest zoom that fills the output: fit = source * coverFit(ar, outputAspect). */
export const coverFit = (ar, outAr) => Math.max(1, outAr / ar);

/** Similarity that puts point b (fit units of B) on point a with a given scale and rotation. */
function pin(s, r, bx, by, ax, ay) { const c = Math.cos(r) * s, d = Math.sin(r) * s; return mk(s, r, ax - (c * bx - d * by), ay - (d * bx + c * by)); }

/**
 * The output window (centre x, y and height h, in A's fit units) that both pictures cover once B is laid on A, as large as possible
 * (h = 1 at most) and then as close as possible to `want`. null when they do not overlap.
 */
export function commonWindow(arA, arB, T, outAr, want = { x: 0, y: 0 }) {
  const ka = coverFit(arA, outAr), kb = coverFit(arB, outAr), c = Math.cos(T.rotate), s = Math.sin(T.rotate), hw = outAr / 2;
  // half planes n.(x,y) + m*h <= d
  const P = [[1, 0, hw, ka * arA / 2], [-1, 0, hw, ka * arA / 2], [0, 1, 0.5, ka / 2], [0, -1, 0.5, ka / 2]];
  const ac = Math.abs(c), as = Math.abs(s), X = kb * T.scale * arB / 2, Y = kb * T.scale / 2, u = c * T.tx + s * T.ty, v = -s * T.tx + c * T.ty;
  P.push([c, s, hw * ac + as / 2, X + u], [-c, -s, hw * ac + as / 2, X - u], [-s, c, hw * as + ac / 2, Y + v], [s, -c, hw * as + ac / 2, Y - v]);
  const region = (h) => {
    let poly = [[-9, -9], [9, -9], [9, 9], [-9, 9]];
    for (const [nx, ny, m, d0] of P) {
      const d = d0 - m * h + 1e-9, out = [];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length], da = nx * a[0] + ny * a[1] - d, db = nx * b[0] + ny * b[1] - d;
        if (da <= 0) out.push(a);
        if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const t = da / (da - db); out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); }
      }
      poly = out; if (!poly.length) return null;
    }
    return poly;
  };
  let h = 1, poly = region(1);
  if (!poly) { let lo = 0.2, hi = 1; if (!(poly = region(lo))) return null; for (let i = 0; i < 14; i++) { h = (lo + hi) / 2; const p = region(h); if (p) { lo = h; poly = p; } else hi = h; } h = lo; }
  // nearest point of the polygon to `want`
  let inside = true, best = null, bd = Infinity, area = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
    if (l > 1e-14 && dx * (want.y - a[1]) - dy * (want.x - a[0]) < 0) inside = false;
    area += a[0] * b[1] - a[1] * b[0];
    const t = l ? clamp(((want.x - a[0]) * dx + (want.y - a[1]) * dy) / l, 0, 1) : 0, q = [a[0] + t * dx, a[1] + t * dy], d = (q[0] - want.x) ** 2 + (q[1] - want.y) ** 2;
    if (d < bd) { bd = d; best = q; }
  }
  return inside && area > 1e-7 ? { x: want.x, y: want.y, h } : { x: best[0], y: best[1], h };
}

/** Pull a camera back inside its clip so that no edge shows. */
export function keepCovered(cam, ar, outAr) {
  const k = coverFit(ar, outAr), c = Math.abs(Math.cos(cam.r)), s = Math.abs(Math.sin(cam.r)), W = k * ar / 2, H = k / 2;
  const mx = outAr / 2 * c + s / 2, my = outAr / 2 * s + c / 2;      // half extent of the window at h = 1, seen along the clip's axes
  const h = Math.min(cam.h, W / mx, H / my);
  return { x: clamp(cam.x, -(W - mx * h), W - mx * h), y: clamp(cam.y, -(H - my * h), H - my * h), h, r: cam.r };
}

/** B's camera that shows, at the cut, exactly the window `win` of A. */
export function cameraForB(win, T) {
  const c = Math.cos(T.rotate) / T.scale, s = Math.sin(T.rotate) / T.scale, x = win.x - T.tx, y = win.y - T.ty;
  return { x: c * x + s * y, y: -s * x + c * y, h: win.h / T.scale, r: T.rotate };
}

/**
 * Camera to canvas matrix: ctx.setTransform(...cameraMatrix(cam, srcW, srcH, outW, outH)); ctx.drawImage(frame, 0, 0).
 */
export function cameraMatrix(cam, srcW, srcH, outW, outH) {
  const k = coverFit(srcW / srcH, outW / outH) / srcH * outH / cam.h, c = Math.cos(cam.r) * k, s = Math.sin(cam.r) * k;
  const z = outH / cam.h, cx = z * (Math.cos(cam.r) * cam.x - Math.sin(cam.r) * cam.y), cy = z * (Math.sin(cam.r) * cam.x + Math.cos(cam.r) * cam.y);
  return [c, s, -s, c, outW / 2 - cx - (c * srcW / 2 - s * srcH / 2), outH / 2 - cy - (s * srcW / 2 + c * srcH / 2)];
}

/** Camera of a segment at a source frame: eases from the aligned start to the clip's own framing, and to the next cut's window at the end. */
export function cameraAt(seg, frame, outAr = seg.outputAspect) {
  const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, h: a.h + (b.h - a.h) * t, r: a.r + (b.r - a.r) * t });
  const last = seg.out - 1, len = Math.max(1, last - seg.in), wanted = (seg.cameraIn ? seg.easeIn : 0) + (seg.cameraOut ? seg.easeOut : 0), k = wanted > len ? len / wanted : 1;
  let cam = seg.framing;
  if (seg.cameraIn && seg.easeIn) cam = mix(seg.cameraIn, cam, smooth(ramp(frame, seg.in, seg.in + seg.easeIn * k)));
  if (seg.cameraOut && seg.easeOut) cam = mix(cam, seg.cameraOut, smooth(ramp(frame, last - seg.easeOut * k, last)));
  return keepCovered(cam, seg.ar, outAr);
}

// ------------------------------------------------------------------ score

/** Overlay A's window with B laid on it. gw x gh samples; `fine` = bilinear. Fills O with raw agreements. */
const O = { cover: 0, mask: 0, outline: 0, edges: 0, luma: 0, dE: 0, fillA: 0, fillB: 0 };
function overlay(A, B, ka, kb, T, win, outAr, gh, fine) {
  const gw = Math.max(4, Math.round(gh * outAr)), c = Math.cos(T.rotate) / T.scale, s = Math.sin(T.rotate) / T.scale;
  const am = A.map, bm = B.map, aw = A.mw, ah = A.mh, bw = B.mw, bh = B.mh;
  const ax = 1 / ka / A.ar * aw, ay = 1 / ka * ah, bx = 1 / kb / B.ar * bw, by = 1 / kb * bh;
  let n = 0, a1 = 0, a2 = 0, b1 = 0, b2 = 0, ab = 0, ga = 0, gb = 0, gg = 0, ea = 0, eb = 0, ee = 0, l1 = 0, l2 = 0, m1 = 0, m2 = 0, lm = 0, de = 0;
  const S = fine ? SA : null, R = fine ? SB : null, rc = Math.cos(2 * T.rotate), rs = Math.sin(2 * T.rotate), r1 = Math.cos(T.rotate), r2 = Math.sin(T.rotate);
  for (let j = 0; j < gh; j++) {
    const y = win.y + win.h * ((j + 0.5) / gh - 0.5);
    for (let i = 0; i < gw; i++) {
      const x = win.x + win.h * outAr * ((i + 0.5) / gw - 0.5), dx = x - T.tx, dy = y - T.ty;
      const u = x * ax + aw / 2, v = y * ay + ah / 2, p = (c * dx + s * dy) * bx + bw / 2, q = (-s * dx + c * dy) * by + bh / 2;
      if (u < 0 || v < 0 || p < 0 || q < 0 || u >= aw || v >= ah || p >= bw || q >= bh) continue;
      n++;
      let sa, sb, oa, ob;
      if (fine) { bilinear(am, aw, ah, u, v, S); bilinear(bm, bw, bh, p, q, R); sa = S; sb = R; oa = ob = 0; } else { sa = am; sb = bm; oa = ((v | 0) * aw + (u | 0)) * CH; ob = ((q | 0) * bw + (p | 0)) * CH; }
      const ma = sa[oa], mbv = sb[ob]; a1 += ma; b1 += mbv; a2 += ma * ma; b2 += mbv * mbv; ab += ma * mbv;
      let gx = sa[oa + 1], gy = sa[oa + 2], hx = sb[ob + 1], hy = sb[ob + 2], t = r1 * hx - r2 * hy; hy = r2 * hx + r1 * hy; hx = t;
      ga += gx * gx + gy * gy; gb += hx * hx + hy * hy; gg += gx * hx + gy * hy;
      gx = sa[oa + 3]; gy = sa[oa + 4]; hx = sb[ob + 3]; hy = sb[ob + 4]; t = rc * hx - rs * hy; hy = rs * hx + rc * hy; hx = t;
      ea += gx * gx + gy * gy; eb += hx * hx + hy * hy; ee += gx * hx + gy * hy;
      const la = sa[oa + 5], lb = sb[ob + 5], d1 = sa[oa + 6] - sb[ob + 6], d2 = sa[oa + 7] - sb[ob + 7]; l1 += la; m1 += lb; l2 += la * la; m2 += lb * lb; lm += la * lb;
      de += Math.sqrt((la - lb) * (la - lb) + d1 * d1 + d2 * d2);
    }
  }
  const tot = gw * gh; O.cover = n / tot; if (n < 8) { O.mask = O.outline = O.edges = O.luma = 0; O.dE = 100; O.fillA = O.fillB = 0; return O; }
  const va = a2 / n - (a1 / n) ** 2, vb = b2 / n - (b1 / n) ** 2, wa = l2 / n - (l1 / n) ** 2, wb = m2 / n - (m1 / n) ** 2;
  O.mask = va > 60 && vb > 60 ? (ab / n - a1 * b1 / n / n) / Math.sqrt(va * vb) : 0;
  O.outline = ga > n && gb > n ? gg / Math.sqrt(ga * gb) : 0;
  O.edges = ea > n && eb > n ? ee / Math.sqrt(ea * eb) : 0;
  O.luma = wa > 9 && wb > 9 ? (lm / n - l1 * m1 / n / n) / Math.sqrt(wa * wb) : 0;
  O.dE = de / n; O.fillA = a1 / n / 127; O.fillB = b1 / n / 127;
  return O;
}
const SA = new Float32Array(CH), SB = new Float32Array(CH);
function bilinear(m, w, h, u, v, out) {
  u = clamp(u - 0.5, 0, w - 1.001); v = clamp(v - 0.5, 0, h - 1.001);
  const x = u | 0, y = v | 0, fx = u - x, fy = v - y, o = (y * w + x) * CH, r = w * CH, a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, d = fx * fy;
  for (let k = 0; k < CH; k++) out[k] = a * m[o + k] + b * m[o + CH + k] + c * m[o + r + k] + d * m[o + r + CH + k];
}

/** Where people look, -1..1, face points first, pose as a fallback. */
const yawOf = (f) => (f.face && f.face.yaw != null ? f.face.yaw * 1.3 : f.pose.yaw);

function posePart(A, B, ka, kb, T, win, outAr) {
  if (!A.pose || !B.pose) return null;
  const a = A.pose.joints, b = B.pose.joints, c = Math.cos(T.rotate) * T.scale * kb, s = Math.sin(T.rotate) * T.scale * kb;
  const tol = clamp(0.22 * (ka * A.pose.body + kb * T.scale * B.pose.body) / 2, 0.018, 0.075), hw = win.h * outAr / 2, hh = win.h / 2;
  let sim = 0, shared = 0, any = 0, headSeen = 0;
  for (let k = 0; k < NJ; k++) {
    const ax = ka * a[k * 3], ay = ka * a[k * 3 + 1], x = b[k * 3], y = b[k * 3 + 1], bx = c * x - s * y + T.tx, by = s * x + c * y + T.ty;
    let va = ramp(a[k * 3 + 2], 0.35, 0.7), vb = ramp(b[k * 3 + 2], 0.35, 0.7);
    if (Math.abs(ax - win.x) > hw || Math.abs(ay - win.y) > hh) va = 0;
    if (Math.abs(bx - win.x) > hw || Math.abs(by - win.y) > hh) vb = 0;
    const w = JWEIGHT[k], both = Math.min(va, vb) * w, d2 = ((ax - bx) ** 2 + (ay - by) ** 2) / (tol * tol);
    any += Math.max(va, vb) * w; shared += both; sim += both * Math.exp(-0.5 * d2); if (k < 5) headSeen += both;
  }
  if (shared < 3) return null;
  // seen in one shot but not in the other counts against, and so does looking the other way
  const turn = Math.abs(yawOf(A) - yawOf(B)), back = Math.abs(A.pose.front - B.pose.front), facing = (headSeen > 1 ? 1 - 0.55 * ramp(turn, 0.25, 1.1) : 1) * (1 - 0.35 * ramp(back, 0.6, 1.8));
  const cover = shared / any;
  return { value: sim / shared * (0.35 + 0.65 * ramp(cover, 0.2, 0.9)) * facing, joints: sim / shared, cover, facing };
}

/** One movement vector against another: 1 = same direction and speed. Speeds in output heights per second. */
const STILL = 0.07, LIMB = 0.25;   // below these it is noise: whole subject, arms and legs
function vectorMatch(ax, ay, bx, by) {
  const a = Math.hypot(ax, ay), b = Math.hypot(bx, by), hi = Math.max(a, b), lo = Math.min(a, b);
  if (hi < STILL) return { v: 1, moving: 0 };
  const cos = lo > 1e-4 ? (ax * bx + ay * by) / (a * b) : 0;
  // opposite directions must be worse than one side standing still
  const agree = clamp(cos, -1, 1) * Math.sqrt(lo / hi);
  return { v: clamp(0.35 + 0.65 * agree, 0, 1) * (cos > 0.7 || lo < STILL * 0.6 ? 1 : 0.8), moving: ramp(hi, STILL, 0.4) * ramp(lo, STILL * 0.7, 0.28) };
}
function movementPart(A, B, ka, kb, T) {
  const ma = A.motion, mb = B.motion; if (!ma || !mb) return null;
  const c = Math.cos(T.rotate) * T.scale * kb, s = Math.sin(T.rotate) * T.scale * kb, one = A.kind !== 'scene' && B.kind !== 'scene';
  const pair = (p, q) => (p && q ? vectorMatch(ka * p.x, ka * p.y, c * q.x - s * q.y, s * q.x + c * q.y) : null);
  const terms = []; const add = (t, w) => { if (t) terms.push([t.v, w, t.moving]); };
  if (one) add(pair(ma.subject, mb.subject), 1);
  add(pair(ma.camera, mb.camera), one ? 0.45 : 1);
  if (one && ma.joints && mb.joints) {
    // arms and legs relative to the body: is the gesture going the same way
    let num = 0, ea = 0, eb = 0, n = 0; const a = ma.joints, b = mb.joints, sa = ma.subject, sb = mb.subject;
    for (let k = 7; k < NJ; k++) if (a[k * 3 + 2] > 0.7 && b[k * 3 + 2] > 0.7) {
      const x = ka * (a[k * 3] - sa.x), y = ka * (a[k * 3 + 1] - sa.y), p = b[k * 3] - sb.x, q = b[k * 3 + 1] - sb.y, u = c * p - s * q, v = s * p + c * q;
      num += x * u + y * v; ea += x * x + y * y; eb += u * u + v * v; n++;
    }
    if (n >= 3) { ea = Math.sqrt(ea / n); eb = Math.sqrt(eb / n); num /= n; if (Math.max(ea, eb) > LIMB) { const m = vectorMatch(ea, 0, eb > 1e-4 ? num / Math.max(ea, 1e-4) : 0, eb > 1e-4 ? Math.sqrt(Math.max(0, eb * eb - (num / Math.max(ea, 1e-4)) ** 2)) : 0); m.moving = ramp(Math.min(ea, eb), LIMB, 0.8); add(m, 0.8); } }
  }
  if (!terms.length) return null;
  let v = 0, w = 0, mv = 0; for (const [x, k, m] of terms) { v += x * k; w += k; mv = Math.max(mv, m); }
  return { value: v / w, moving: mv };
}

function geometryBonus(A, B, ka, kb, T) {
  // horizon or other long line in the same place, circle on circle
  let line = 0, circle = 0;
  for (const p of A.lines) for (const q of B.lines) {
    let th = q.theta + T.rotate, rho = kb * T.scale * q.rho + T.tx * Math.cos(th) + T.ty * Math.sin(th), d = th - p.theta;
    if (d > Math.PI / 2) { d -= Math.PI; rho = -rho; } else if (d < -Math.PI / 2) { d += Math.PI; rho = -rho; }
    line = Math.max(line, Math.min(p.strength, q.strength) * Math.exp(-((d / 0.07) ** 2 + ((rho - ka * p.rho) / 0.03) ** 2) / 2));
  }
  const c = Math.cos(T.rotate) * T.scale * kb, s = Math.sin(T.rotate) * T.scale * kb;
  for (const p of A.circles) for (const q of B.circles) {
    const r = ka * p.r, d = Math.hypot(c * q.x - s * q.y + T.tx - ka * p.x, s * q.x + c * q.y + T.ty - ka * p.y) / r, e = Math.log(T.scale * kb * q.r / r);
    circle = Math.max(circle, Math.min(p.strength, q.strength) * Math.exp(-((d / 0.15) ** 2 + (e / 0.12) ** 2) / 2) * ramp(r, 0.05, 0.12));
  }
  return { line, circle };
}

/** Where a window should be centred for a frame: on the figure, on the head when the shot is close. */
function wantOf(f, k) {
  const p = f.pose, s = f.subject; if (!s) return { x: 0, y: 0 }; if (!p) return { x: k * s.x, y: k * s.y };
  const close = 0.5 + 0.35 * ramp(k * p.body, 0.25, 0.55);
  return { x: k * (close * p.joints[0] + (1 - close) * s.x), y: k * (p.cy + 0.6 * p.body) };
}

function resolve(options = {}) {
  const o = { ...DEFAULTS, ...options }, base = MODES[o.mode]; if (!base) throw new Error('unknown mode ' + o.mode);
  if (!o.step) o.step = o.mode === 'movement' || o.beam ? 4 : 6;
  o.w = { ...base, ...(o.weights || {}) };
  o.coarse = Math.round(Math.sqrt(380 / o.outputAspect)); o.fine = Math.round(Math.sqrt(900 / o.outputAspect));   // rows of the sampling grids
  return o;
}

/** 0..1: is the subject really in the window? Its head (or its middle) must be inside with some air, and most of the figure too. */
function inWindow(f, k, T, win, outAr) {
  if (f.kind === 'scene') return 1;
  const c = Math.cos(T.rotate) * T.scale * k, s = Math.sin(T.rotate) * T.scale * k, hw = win.h * outAr / 2, hh = win.h / 2, p = f.pose, q = f.subject;
  const room = (x, y) => { const X = c * x - s * y + T.tx - win.x, Y = s * x + c * y + T.ty - win.y; return Math.min(1 - Math.abs(X) / hw, (1 - Math.abs(Y) / hh) * 1.6); };
  const head = p && p.joints[2] > 0.5 ? room(p.joints[0], p.joints[1]) : null, mid = room(q.x, clamp(q.y, (win.y - T.ty - hh * 0.6) / (T.scale * k), (win.y - T.ty + hh * 0.6) / (T.scale * k)));
  return (head == null ? 1 : ramp(head, -0.02, 0.36)) * ramp(mid, 0, 0.3);
}

/** All parts for a given transform. gh/fine set the sampling. */
function evaluate(A, B, T, win, o, gh, fine) {
  const ka = coverFit(A.ar, o.outputAspect), kb = coverFit(B.ar, o.outputAspect), r = overlay(A, B, ka, kb, T, win, o.outputAspect, gh, fine);
  const parts = { shape: null, pose: null, position: null, movement: null, composition: null, colour: null };
  const geo = geometryBonus(A, B, ka, kb, T), trust = Math.min(A.trust, B.trust);
  if (trust > 0) parts.shape = (0.5 * ramp(r.mask, 0.45, 0.95) + 0.5 * ramp(r.outline, 0.1, 0.8)) * (0.4 + 0.6 * trust) * ramp(Math.min(r.fillA, r.fillB), 0.01, 0.04) * ramp(1 - Math.max(r.fillA, r.fillB), 0.03, 0.15);
  if (geo.circle > 0.3 && !(A.pose && B.pose)) parts.shape = Math.max(parts.shape || 0, geo.circle);
  const pose = posePart(A, B, ka, kb, T, win, o.outputAspect); if (pose) parts.pose = pose.value;
  else if (A.kind === 'person' && B.kind === 'person') parts.pose = 0.15;   // two people but no pose to compare: unknown is not good
  const mv = movementPart(A, B, ka, kb, T);
  // in the movement mode two still shots have nothing to carry over, so they cannot score well there
  if (mv) parts.movement = o.w.movement > 0.3 ? mv.value * (0.35 + 0.65 * mv.moving) : mv.value * (0.8 + 0.2 * mv.moving);
  const detail = ramp(Math.min(A.detail, B.detail), 0.01, 0.05);
  parts.composition = clamp((0.5 * ramp(r.edges, 0.12, 0.65) + 0.35 * ramp(r.luma, 0.15, 0.9)) * (0.4 + 0.6 * detail) + 0.25 * Math.max(geo.line, geo.circle), 0, 1);
  parts.colour = Math.exp(-Math.max(0, r.dE - 6) / 28);
  // position: how little has to be moved, scaled and cropped to make it fit
  const zoom = 1 / win.h, near = Math.hypot(T.tx, T.ty) * (o.outputAspect < Math.max(A.ar, B.ar) ? 0.4 : 1);
  parts.position = Math.exp(-1.1 * Math.abs(Math.log(T.scale)) - 1.2 * near - 2.5 * Math.abs(T.rotate) - 1.6 * Math.max(0, zoom - 1));
  let sum = 0, wt = 0, lost = 0, fit = 0;
  for (const k of PARTS) { const w = o.w[k] || 0; if (parts[k] == null) { lost += w; continue; } sum += w * parts[k]; wt += w; }
  let total = wt ? sum / wt : 0;
  // `fit` drives the search for the transform: there, laying the subjects on each other matters more than moving little
  fit = wt ? (sum - 0.8 * o.w.position * parts.position) / wt : 0;
  const main = PARTS.reduce((a, b) => ((o.w[b] || 0) > (o.w[a] || 0) ? b : a));
  let k = 1;
  if (parts[main] == null) k *= 0.45; else k *= 0.75 + 0.25 * ramp(parts[main], 0.1, 0.6);
  if (lost && parts[main] != null && main !== 'composition') k *= 1 - 0.35 * lost;
  if (A.kind !== 'scene' && B.kind !== 'scene' && main !== 'composition') k *= 0.65 + 0.35 * ramp(Math.max(parts.shape || 0, parts.pose || 0), 0.25, 0.65);   // whatever the mode, the subjects must sit on each other
  if (A.kind !== B.kind && main !== 'composition') k *= 0.8;
  const show = (f, k, t) => (main === 'composition' && f.kind === 'object' ? 1 : inWindow(f, k, t, win, o.outputAspect)), seen = Math.min(show(A, ka, IDENTITY), show(B, kb, T)); k *= 0.35 + 0.65 * seen;
  k *= 1 - 0.7 * ramp(1 - r.cover, 0.02, 0.5);
  k *= 1 - 0.8 * ramp(zoom, o.maxZoom * 0.8, o.maxZoom * 1.15);
  fit += 0.12 * (r.mask + r.outline);                              // keeps pulling where the parts are already at their ceiling
  return { score: total * k, fit: fit * k, parts, raw: { mask: r.mask, outline: r.outline, edges: r.edges, luma: r.luma, dE: r.dE, ...geo, facing: pose?.facing, moving: mv?.moving, cover: r.cover, seen } };
}

/** Plausible ways to lay B on A. */
function proposals(A, B, o) {
  const ka = coverFit(A.ar, o.outputAspect), kb = coverFit(B.ar, o.outputAspect), out = [], S = (s) => clamp(s, o.scale[0], o.scale[1]), R = (r) => clamp(r, -o.rotate, o.rotate);
  if (A.face && B.face) { const dr = Math.abs(yawOf(A)) < 0.5 && Math.abs(yawOf(B)) < 0.5 ? R(A.face.roll - B.face.roll) * 0.5 : 0; out.push(pin(S(ka * A.face.size / (kb * B.face.size)), dr, kb * B.face.x, kb * B.face.y, ka * A.face.x, ka * A.face.y)); }
  if (A.pose && B.pose) {
    // weighted similarity fit of the joints seen in both
    const a = A.pose.joints, b = B.pose.joints; let w = 0, ax = 0, ay = 0, bx = 0, by = 0;
    const W = (k) => { const v = Math.min(a[k * 3 + 2], b[k * 3 + 2]); return v > 0.5 ? v * JWEIGHT[k] : 0; };
    for (let k = 0; k < NJ; k++) { const q = W(k); if (!q) continue; w += q; ax += q * a[k * 3]; ay += q * a[k * 3 + 1]; bx += q * b[k * 3]; by += q * b[k * 3 + 1]; }
    if (w > 3) {
      ax /= w; ay /= w; bx /= w; by /= w; let re = 0, im = 0, nb = 0;
      for (let k = 0; k < NJ; k++) { const q = W(k); if (!q) continue; const x = a[k * 3] - ax, y = a[k * 3 + 1] - ay, u = b[k * 3] - bx, v = b[k * 3 + 1] - by; re += q * (x * u + y * v); im += q * (y * u - x * v); nb += q * (u * u + v * v); }
      if (nb > 1e-6) out.push(pin(S(Math.hypot(re, im) / nb * ka / kb), R(Math.atan2(im, re)), kb * bx, kb * by, ka * ax, ka * ay));
    }
  }
  if (A.subject && B.subject) {
    const p = A.subject, q = B.subject; out.push(pin(S(ka * p.size / (kb * q.size)), 0, kb * q.x, kb * q.y, ka * p.x, ka * p.y));
    // tops of the heads and widths, for figures cut off by the frame at different places
    const wa = p.box[2] - p.box[0], wb = q.box[2] - q.box[0]; if (wb > 0.02) out.push(pin(S(ka * wa / (kb * wb)), 0, kb * (q.box[0] + q.box[2]) / 2, kb * q.box[1], ka * (p.box[0] + p.box[2]) / 2, ka * p.box[1]));
  }
  if (!(A.pose && B.pose)) {
    for (const p of A.circles) for (const q of B.circles) out.push(pin(S(ka * p.r / (kb * q.r)), 0, kb * q.x, kb * q.y, ka * p.x, ka * p.y));
    const flat = (f) => f.lines.find((l) => Math.abs(l.theta - Math.PI / 2) < 0.22), p = flat(A), q = flat(B);
    if (p && q) { const r = R(p.theta - q.theta); out.push(pin(1, r, 0, kb * q.rho, 0, ka * p.rho)); }
  }
  if (!out.length || o.w.composition > 0.3) out.push(mk(1, 0, 0, 0));
  return out;
}

function windowFor(A, B, T, o) { return commonWindow(A.ar, B.ar, T, o.outputAspect, wantOf(A, coverFit(A.ar, o.outputAspect))); }

/** Quick look: best proposal on a small grid. */
function quick(A, B, o) {
  let best = null; const ka = coverFit(A.ar, o.outputAspect), kb = coverFit(B.ar, o.outputAspect), w = wantOf(A, ka);
  const win = { x: clamp(w.x, -(ka * A.ar - o.outputAspect) / 2, (ka * A.ar - o.outputAspect) / 2), y: clamp(w.y, -(ka - 1) / 2, (ka - 1) / 2), h: 1 };
  for (const T of proposals(A, B, o)) {
    // cheap stand-in for the crop: how far B's edges fall short of the window
    const lx = kb * T.scale * B.ar / 2, ly = kb * T.scale / 2, gapY = Math.max(0, win.y + 0.5 - T.ty - ly) + Math.max(0, T.ty - ly - (win.y - 0.5)), gapX = Math.max(0, win.x + o.outputAspect / 2 - T.tx - lx) + Math.max(0, T.tx - lx - win.x + o.outputAspect / 2);
    const lost = Math.max(gapY, gapX / o.outputAspect); if (lost > 0.6) continue;
    const e = evaluate(A, B, T, win, o, o.coarse, false), s = e.score * (1 - 0.5 * ramp(lost, 0.1, 0.5)); if (!best || s > best.score) best = { score: s, T };
  }
  return best;
}

/** Best transform for a pair, polished with a small pattern search. `from` = start transform(s). */
function align(A, B, o, from, rounds = 5) {
  const gh = o.fine, test = (T) => { const win = windowFor(A, B, T, o); if (!win) return { score: 0, fit: 0 }; const e = evaluate(A, B, T, win, o, gh, true); return { ...e, T, win }; };
  let best = { fit: -1 };
  for (const T of from || proposals(A, B, o)) { const e = test(T); if (e.fit > best.fit) best = e; }
  if (!best.T) return null;
  // steps: along x, y, scale and rotation, about the subject
  const ka = coverFit(A.ar, o.outputAspect), p = wantOf(A, ka); let d = 0.03, k = 0.06, r = o.rotate ? 0.035 : 0;
  for (let i = 0; i < rounds; i++) {
    let moved = false; const b = best.T;
    const about = (s, a) => { const c = Math.cos(b.rotate) / b.scale, q = Math.sin(b.rotate) / b.scale, x = p.x - b.tx, y = p.y - b.ty; return pin(clamp(b.scale * s, o.scale[0], o.scale[1]), clamp(b.rotate + a, -o.rotate, o.rotate), c * x + q * y, -q * x + c * y, p.x, p.y); };
    const tries = [mk(b.scale, b.rotate, b.tx + d, b.ty), mk(b.scale, b.rotate, b.tx - d, b.ty), mk(b.scale, b.rotate, b.tx, b.ty + d), mk(b.scale, b.rotate, b.tx, b.ty - d), about(1 + k, 0), about(1 / (1 + k), 0)];
    if (r) tries.push(about(1, r), about(1, -r));
    for (const T of tries) { const e = test(T); if (e.fit > best.fit + 1e-4) { best = e; moved = true; } }
    if (!moved) { d /= 2; k /= 2; r /= 2; if (d < 0.004) break; }
  }
  return best;
}

/** Same scene in both frames without any alignment: a jump cut, not a match cut. */
function nearDuplicate(A, B) {
  if (Math.abs(A.ar - B.ar) > 0.05) return false;
  const r = overlay(A, B, 1, 1, mk(1, 0, 0, 0), { x: 0, y: 0, h: 1 }, A.ar, 32, true);
  return r.luma > 0.9 && r.edges > 0.72 && r.dE < 11;
}

/**
 * Compare two frames.
 * @param {Feature} featureA last frame of the outgoing shot
 * @param {Feature} featureB first frame of the incoming shot
 * @param {object} [weights] partial weights {shape,pose,position,movement,composition,colour}; on top of options.mode
 * @param {object} [options] DEFAULTS; options.transform fixes the transform instead of searching for one
 * @returns {{score:number, parts:Parts, transform:Transform, window:{x,y,h}, duplicate:boolean, raw:object}}
 */
export function score(featureA, featureB, weights = null, options = {}) {
  const o = resolve({ ...options, weights: weights || options.weights });
  const none = { score: 0, parts: { shape: null, pose: null, position: 0, movement: null, composition: 0, colour: 0 }, transform: mk(1, 0, 0, 0), window: null, duplicate: false, raw: {} };
  const e = align(featureA, featureB, o, options.transform ? [options.transform] : null, options.transform ? 0 : 6); if (!e || !e.win) return none;
  return { score: e.score, parts: e.parts, transform: e.T, window: e.win, duplicate: nearDuplicate(featureA, featureB), raw: e.raw };
}

// ------------------------------------------------------------------ findCuts

const frameSpans = (clip, before, after) => clip.shots.map(([s, e]) => [s + Math.round(before * clip.fps), e - Math.round(after * clip.fps)]).filter(([s, e]) => e >= s);
const inSpans = (sp, f) => sp.some(([s, e]) => f >= s && f <= e);
const grid = (sp, step) => { const out = []; for (const [s, e] of sp) for (let f = s; f <= e; f += step) out.push(f); return out; };

/** Coarse score tables for all ordered pairs of different clips. */
function tables(clips, o, onProgress) {
  const outs = clips.map((c) => grid(frameSpans(c, o.lead, 0), o.step)), ins = clips.map((c) => grid(frameSpans(c, 0, o.tail), o.step)), T = [];
  let done = 0; const all = clips.length * (clips.length - 1);
  for (let a = 0; a < clips.length; a++) for (let b = 0; b < clips.length; b++) {
    if (a === b) continue;
    if ((clips[a].group != null && clips[a].group === clips[b].group)) { done++; continue; }
    const S = new Float32Array(outs[a].length * ins[b].length), X = new Array(S.length);
    outs[a].forEach((fa, i) => ins[b].forEach((fb, j) => { const q = quick(clips[a].frames[fa], clips[b].frames[fb], o); if (q) { S[i * ins[b].length + j] = q.score; X[i * ins[b].length + j] = q.T; } }));
    T.push({ a, b, fa: outs[a], fb: ins[b], S, X }); onProgress?.(++done, all);
  }
  return T;
}

/** Fine search round a coarse hit: transform first, then the frames, then the transform again. */
function refine(clips, o, a, b, fa, fb, T, opt = {}) {
  const A = clips[a], B = clips[b], okA = frameSpans(A, o.lead, 0), okB = frameSpans(B, 0, o.tail);
  let best = align(A.frames[fa], B.frames[fb], o, T ? [T, ...proposals(A.frames[fa], B.frames[fb], o)] : null, 4), at = [fa, fb]; if (!best) return null;
  let d = Math.max(1, o.step >> 1);
  while (d >= 1) {
    let moved = false; const [x, y] = at;
    for (const [i, j] of [[d, 0], [-d, 0], [0, d], [0, -d], [d, d], [-d, -d]]) {
      if (opt.lockA != null && Math.abs(x + i - fa) > opt.lockA) continue;
      if (!inSpans(okA, x + i) || !inSpans(okB, y + j)) continue;
      const e = align(A.frames[x + i], B.frames[y + j], o, [best.T], 1); if (e && e.score > best.score + 5e-4) { best = e; at = [x + i, y + j]; moved = true; }
    }
    if (!moved) d >>= 1;
  }
  best = align(A.frames[at[0]], B.frames[at[1]], o, [best.T], 6);
  return { fa: at[0], fb: at[1], ...best };
}

const toCut = (clips, a, b, r) => ({ clipA: clips[a].id, frameA: r.fa, clipB: clips[b].id, frameB: r.fb, score: r.score, parts: r.parts, transform: r.T, window: r.win, zoom: 1 / r.win.h, raw: r.raw });

/**
 * Ranked match cuts between the clips. frameA is the last frame shown of A, frameB the first frame shown of B.
 * @param {Clip[]} clips from describeClip; clips with the same `group` are never paired (takes of one scene)
 * @param {Partial<typeof DEFAULTS> & {onProgress?: (done:number, total:number)=>void}} [options]
 * @returns {Cut[]} best first
 */
export function findCuts(clips, options = {}) {
  const o = resolve(options), T = tables(clips, o, o.onProgress), seeds = []; o.timing?.('coarse');
  for (const t of T) {
    const m = t.fb.length, peaks = [];
    const order = Array.from(t.S.keys()).filter((i) => t.S[i] > 0.6 * o.minScore).sort((x, y) => t.S[y] - t.S[x]);
    for (const i of order) {
      const fa = t.fa[(i / m) | 0], fb = t.fb[i % m];
      if (peaks.every((p) => Math.abs(p.fa - fa) + Math.abs(p.fb - fb) > 3 * o.step)) { peaks.push({ a: t.a, b: t.b, fa, fb, s: t.S[i], T: t.X[i] }); if (peaks.length >= Math.max(6, 3 * o.perPair)) break; }
    }
    seeds.push(...peaks.map((p, k) => ({ ...p, rank: p.s - 0.01 * k })));
  }
  seeds.sort((x, y) => y.rank - x.rank); if (seeds.length > o.budget) seeds.length = o.budget;
  const found = [];
  for (const s of seeds) {
    if (nearDuplicate(clips[s.a].frames[s.fa], clips[s.b].frames[s.fb])) continue;
    const r = refine(clips, o, s.a, s.b, s.fa, s.fb, s.T); if (r && r.win && r.score >= o.minScore) found.push({ ...r, a: s.a, b: s.b });
  }
  found.sort((x, y) => y.score - x.score);
  const keep = [], pairs = new Map();
  for (const r of found) {
    const key = o.bothWays || r.a < r.b ? r.a + '>' + r.b : r.b + '>' + r.a, n = pairs.get(key) || 0; if (n >= o.perPair) continue;
    // two suggestions for one pair must differ clearly in time, in either direction
    const f = (q, c) => (q.a === c ? q.fa : q.fb) / clips[c].fps;
    if (keep.some((k) => ((k.a === r.a && k.b === r.b) || (!o.bothWays && k.a === r.b && k.b === r.a)) && Math.min(Math.abs(f(k, r.a) - f(r, r.a)), Math.abs(f(k, r.b) - f(r, r.b))) < o.spacing / 2)) continue;
    keep.push(r); pairs.set(key, n + 1); if (keep.length >= o.max) break;
  }
  return keep.map((r) => toCut(clips, r.a, r.b, r));
}

// ------------------------------------------------------------------ buildSequence

export const SEQUENCE_DEFAULTS = { minShot: 0.8, maxShot: 2.6, target: null, beats: null, beatTolerance: 0.09, ease: 24, maxShots: null, first: null, minScore: 0.5, beam: 80, rounds: 6 };

/**
 * Chain clips through their best matches.
 * @param {Clip[]} clips
 * @param {object} [options] everything findCuts takes, plus SEQUENCE_DEFAULTS: shot limits and target in seconds, beats = rising times in seconds,
 *        ease = frames B takes to settle into its own framing (0 = hold the aligned framing), first = id of the opening clip, maxShots
 * @returns {{segments: Segment[], cuts: Cut[], skipped: string[], duration: number, score: number}} each clip is used once at most
 */
export function buildSequence(clips, options = {}) {
  const o = resolve({ ...SEQUENCE_DEFAULTS, ...options, lead: 0, tail: options.minShot ?? SEQUENCE_DEFAULTS.minShot });
  const T = tables(clips, o, o.onProgress), byA = clips.map((_, a) => T.filter((t) => t.a === a)), N = Math.min(o.maxShots || clips.length, clips.length);
  const target = o.target || (o.minShot + o.maxShot) / 2, beats = o.beats && o.beats.length ? [...o.beats].sort((a, b) => a - b) : null;
  const offBeat = (t) => { let d = Infinity; for (const b of beats) d = Math.min(d, Math.abs(b - t)); return d; };
  const slack = beats ? o.beatTolerance + o.step / 2 / Math.min(...clips.map((c) => c.fps)) : 0;
  const lengthCost = (d) => 0.05 * Math.min(1, Math.abs(d - target) / target);
  const dupe = new Map(), isDupe = (t, i, j) => { const k = t.a + ',' + t.b + ',' + i + ',' + j; if (!dupe.has(k)) dupe.set(k, nearDuplicate(clips[t.a].frames[t.fa[i]], clips[t.b].frames[t.fb[j]])); return dupe.get(k); };
  const shotEnd = (c, f) => clips[c].shots.find(([s, e]) => f >= s && f <= e)?.[1] ?? -1;

  // pairs of cuts that turned out too close together or too far apart once refined
  const clash = new Set(), clashKey = (p, c) => [p.a, p.b, p.cell, c.b, c.cell].join();
  // state: clip on screen, its first frame, time it came on, clips used, cuts so far
  const search = () => {
    let beam = []; const finals = [];
    clips.forEach((c, i) => {
      if (o.first && c.id !== o.first) return;
      for (const [s, e] of c.shots) if ((e - s + 1) / c.fps >= o.minShot) beam.push({ c: i, in: s, start: s, free: true, t: 0, used: new Set([i]), cuts: [], v: 0 });
    });
    for (let depth = 0; depth < N && beam.length; depth++) {
      finals.push(...beam.slice(0, 12)); if (depth === N - 1) break;
      const next = [];
      for (const st of beam) for (const t of byA[st.c]) {
        if (st.used.has(t.b)) continue;
        const fps = clips[st.c].fps, m = t.fb.length, last = shotEnd(st.c, st.in); const cand = [];
        t.fa.forEach((fa, i) => {
          if (fa > last || fa < st.in) return;
          const avail = (fa - st.in + 1) / fps; if (avail < o.minShot) return;
          let len = avail, cost = 0;
          if (st.free) { // the opening shot may start anywhere, so its length can be chosen
            len = Math.min(avail, o.maxShot, Math.max(o.minShot, target));
            if (beats) { const ok = beats.filter((b) => b >= o.minShot && b <= Math.min(avail, o.maxShot)); if (!ok.length) return; len = ok.reduce((x, y) => (Math.abs(y - target) < Math.abs(x - target) ? y : x)); }
          } else { if (len > o.maxShot) return; if (beats) { const d = offBeat(st.t + len); if (d > slack) return; cost += 0.3 * d; } }
          cost += lengthCost(len);
          for (let j = 0; j < m; j++) { const s = t.S[i * m + j]; if (s > 0.75 * o.minScore) cand.push([s - cost, i, j, len, s]); }
        });
        cand.sort((x, y) => y[0] - x[0]); let took = 0;
        for (const [v, i, j, len] of cand) {
          if (isDupe(t, i, j) || (st.cuts.length && clash.has(clashKey(st.cuts[st.cuts.length - 1], { b: t.b, cell: i * m + j })))) continue;
          next.push({ c: t.b, in: t.fb[j], free: false, t: st.t + len, used: new Set([...st.used, t.b]), cuts: [...st.cuts, { a: st.c, b: t.b, fa: t.fa[i], fb: t.fb[j], T: t.X[i * m + j], len, table: t, cell: i * m + j }], v: st.v + v });
          if (++took >= 3) break;
        }
      }
      // keep the best, but not many copies of one order
      next.sort((x, y) => y.v - x.v); const seen = new Map(); beam = [];
      for (const s of next) { const k = s.cuts.map((c) => c.a).join() + ',' + s.c, n = seen.get(k) || 0; if (n >= 4) continue; seen.set(k, n + 1); beam.push(s); if (beam.length >= o.beam) break; }
    }
    return finals.filter((s) => s.cuts.length).sort((x, y) => y.cuts.length - x.cuts.length || y.v - x.v);
  };
  const memo = new Map(); let best = null;
  const polish = (st) => {
    let inF = null, time = 0; const cuts = [];
    for (let k = 0; k < st.cuts.length; k++) {
      const c = st.cuts[k], fps = clips[c.a].fps; let fa = c.fa, lock = o.step >> 1;
      if (k && beats) { let near = Infinity; for (const b of beats) if (Math.abs(b - (time + (fa - inF + 1) / fps)) < Math.abs(near - (time + (fa - inF + 1) / fps))) near = b; const want = inF + Math.round((near - time) * fps) - 1; if (Math.abs(want - fa) <= Math.ceil(slack * fps) + 2 && inSpans(clips[c.a].shots, want)) { fa = want; lock = 0; } }
      const key = [c.a, c.b, fa, c.fb, lock].join(); let r = memo.get(key);
      if (!r) memo.set(key, r = refine(clips, o, c.a, c.b, fa, c.fb, c.T, { lockA: lock }));
      const ok = r && r.win && r.score >= o.minScore; c.table.S[c.cell] = ok ? r.score : 0;   // the next search round knows the true value
      if (!ok) return { cuts, broken: true };
      const len = k ? (r.fa - inF + 1) / fps : Math.min(c.len, (r.fa + 1) / fps); if (len < o.minShot - 0.5 / fps || len > o.maxShot + 0.5 / fps) { if (k) clash.add(clashKey(st.cuts[k - 1], c)); else c.table.S[c.cell] = 0; return { cuts, broken: true }; }
      cuts.push({ ...r, a: c.a, b: c.b, len }); time += len; inF = r.fb;
    }
    return { cuts };
  };
  // search on the coarse scores, check the best chains finely, put the true scores in and search again
  for (let round = 0; round < o.rounds; round++) for (const st of search().slice(0, 32)) {
    const { cuts } = polish(st); if (!cuts.length) continue;
    const s = cuts.reduce((x, c) => x + c.score, 0) / cuts.length, v = cuts.length + s * 3;   // one more good cut is worth a little loss in the average
    if (!best || v > best.v) best = { cuts, v, s };
  }
  if (!best) return { segments: [], cuts: [], skipped: clips.map((c) => c.id), duration: 0, score: 0 };

  // segments
  const cuts = best.cuts, order = [cuts[0].a, ...cuts.map((c) => c.b)], segments = []; let time = 0;
  order.forEach((ci, k) => {
    const c = clips[ci], prev = cuts[k - 1], nx = cuts[k]; let s, e;
    if (nx) { e = nx.fa + 1; s = prev ? prev.fb : e - Math.round(nx.len * c.fps); } else {
      s = prev.fb; const room = shotEnd(ci, s) + 1 - s; let len = Math.min(room / c.fps, o.maxShot, Math.max(target, o.minShot));
      if (beats) { const ok = beats.filter((b) => b - time >= o.minShot && b - time <= Math.min(room / c.fps, o.maxShot) + 1e-6); if (ok.length) len = ok.reduce((x, y) => (Math.abs(y - time - target) < Math.abs(x - time - target) ? y : x)) - time; }
      e = s + Math.min(room, Math.round(len * c.fps));
    }
    s = Math.max(0, s);
    const framing = ownFraming(c, s, e, o.outputAspect), hold = o.ease === 0;
    segments.push({
      clip: c.id, in: s, out: e, start: time, duration: (e - s) / c.fps, fps: c.fps, ar: c.ar, outputAspect: o.outputAspect,
      transform: prev ? prev.T : null, score: prev ? prev.score : null,
      cameraIn: prev ? cameraForB(prev.win, prev.T) : null, cameraOut: nx ? { ...nx.win, r: 0 } : null,
      framing: hold && prev ? cameraForB(prev.win, prev.T) : framing, easeIn: o.ease, easeOut: nx ? Math.max(o.ease, 6) : 0,
    });
    time += (e - s) / c.fps;
  });
  return { segments, cuts: cuts.map((c) => toCut(clips, c.a, c.b, c)), skipped: clips.filter((_, i) => !order.includes(i)).map((c) => c.id), duration: time, score: best.s };
}

/** A clip's plain framing for a stretch of frames: cover fit, moved sideways (or up and down) so the subject stays in it. */
export function ownFraming(clip, first, last, outAr) {
  const k = coverFit(clip.ar, outAr), xs = [], ys = [];
  for (let f = first; f < last; f += 3) { const w = wantOf(clip.frames[f], k); xs.push(w.x); ys.push(w.y); }
  const med = (a) => a.sort((x, y) => x - y)[a.length >> 1] || 0;
  return keepCovered({ x: med(xs), y: med(ys), h: 1, r: 0 }, clip.ar, outAr);
}

/**
 * @typedef {{width:number, height:number, data:Uint8Array|Uint8ClampedArray, mask?:Uint8Array|null, poses?:Float32Array[], faces?:(Float32Array|{x:number,y:number,w:number,h:number})[], pose?:Float32Array|null, face?:Float32Array|null}} FrameInput
 *   a small picture is enough (long side 160); data is RGB or RGBA; landmarks are 0..1 of the frame, x y visibility (pose, 33) or x y z (face, 478)
 * @typedef {{scale:number, rotate:number, tx:number, ty:number}} Transform  B's fit units to A's; rotate in radians, tx ty in output heights
 * @typedef {{x:number, y:number, h:number, r:number}} Camera
 * @typedef {{shape:number|null, pose:number|null, position:number, movement:number|null, composition:number, colour:number}} Parts  each 0..1, null = cannot be judged
 * @typedef {{clipA:string, frameA:number, clipB:string, frameB:number, score:number, parts:Parts, transform:Transform, window:{x:number,y:number,h:number}, zoom:number, raw:object}} Cut
 * @typedef {{clip:string, in:number, out:number, start:number, duration:number, fps:number, ar:number, outputAspect:number, transform:Transform|null, score:number|null,
 *   cameraIn:Camera|null, cameraOut:Camera|null, framing:Camera, easeIn:number, easeOut:number}} Segment  frames in..out-1; start and duration in seconds
 */
