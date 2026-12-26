// How the parts of a clip move, in plain JavaScript on a small copy of the frames. Used by two selections: "what moves", and painted areas that follow what is under them.
const N = 320, B = 12, STEP = 8, R = 12;
/** Small grey copy of a picture. */
export function grey(bitmap) {
  const k = N / Math.max(bitmap.width, bitmap.height), w = Math.max(32, Math.round(bitmap.width * k)), h = Math.max(32, Math.round(bitmap.height * k)), c = new OffscreenCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true, alpha: false }); x.imageSmoothingQuality = 'high'; x.drawImage(bitmap, 0, 0, w, h);
  const p = x.getImageData(0, 0, w, h).data, g = new Float32Array(w * h); for (let i = 0; i < g.length; i++) g[i] = p[i * 4] * .299 + p[i * 4 + 1] * .587 + p[i * 4 + 2] * .114; return { g, w, h };
}
/** Movement from a to b, block by block: dx, dy in small pixels, sure 0..1 (flat areas cannot say how they move). */
export function flow(a, b) {
  const { w, h } = a, gw = Math.floor((w - B) / STEP) + 1, gh = Math.floor((h - B) / STEP) + 1, dx = new Float32Array(gw * gh), dy = new Float32Array(gw * gh), sure = new Float32Array(gw * gh);
  const cost = (x, y, u, v, s) => { let e = 0; const X = x + u, Y = y + v; if (X < 0 || Y < 0 || X + B > w || Y + B > h) return 1e9; for (let j = 0; j < B; j += s) { const p = (y + j) * w + x, q = (Y + j) * w + X; for (let i = 0; i < B; i += s) e += Math.abs(a.g[p + i] - b.g[q + i]); } return e * s * s / (B * B); };
  for (let gy = 0, k = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++, k++) {
    const x = gx * STEP, y = gy * STEP; let lo = 1e9, hi = 0; for (let j = 0; j < B; j += 2) for (let i = 0; i < B; i += 2) { const v = a.g[(y + j) * w + x + i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    const still = cost(x, y, 0, 0, 1); if (hi - lo < 9 || still < 1.6) { sure[k] = hi - lo < 9 ? 0 : 1; continue; }
    let best = cost(x, y, 0, 0, 2) - .6, u = 0, v = 0; for (let q = -R; q <= R; q += 2) for (let p = -R; p <= R; p += 2) { const c = cost(x, y, p, q, 2) + .03 * (Math.abs(p) + Math.abs(q)); if (c < best) { best = c; u = p; v = q; } }
    best = cost(x, y, u, v, 1); for (let pass = 0; pass < 2; pass++) { const u0 = u, v0 = v; for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { if (!p && !q) continue; const c = cost(x, y, u0 + p, v0 + q, 1); if (c < best) { best = c; u = u0 + p; v = v0 + q; } } if (u === u0 && v === v0) break; }
    const sub = (l, m, r) => l > 1e8 || r > 1e8 || l + r - 2 * m < 1e-3 ? 0 : Math.max(-.5, Math.min(.5, .5 * (l - r) / (l + r - 2 * m))); dx[k] = u + sub(cost(x, y, u - 1, v, 1), best, cost(x, y, u + 1, v, 1)); dy[k] = v + sub(cost(x, y, u, v - 1, 1), best, cost(x, y, u, v + 1, 1)); sure[k] = Math.max(0, Math.min(1, (hi - lo) / 40)) * Math.max(0, 1 - best / (6 + (hi - lo) * .35));
  }
  return { dx, dy, sure, gw, gh, w, h };
}
const median = (v) => { if (!v.length) return 0; v.sort((p, q) => p - q); return v[v.length >> 1]; };
/** The movement most of the picture shares: the camera's. */
export function camera(f) { const x = [], y = []; for (let k = 0; k < f.dx.length; k++) if (f.sure[k] > .25) { x.push(f.dx[k]); y.push(f.dy[k]); } return [median(x), median(y)]; }
function box(s, w, h, r) { const t = new Float32Array(w * h), o = new Float32Array(w * h); for (let y = 0; y < h; y++) { let a = 0; for (let x = -r; x < w; x++) { if (x + r < w) a += s[y * w + x + r]; if (x - r - 1 >= 0) a -= s[y * w + x - r - 1]; if (x >= 0) t[y * w + x] = a / (Math.min(w - 1, x + r) - Math.max(0, x - r) + 1); } } for (let x = 0; x < w; x++) { let a = 0; for (let y = -r; y < h; y++) { if (y + r < h) a += t[(y + r) * w + x]; if (y - r - 1 >= 0) a -= t[(y - r - 1) * w + x]; if (y >= 0) o[y * w + x] = a / (Math.min(h - 1, y + r) - Math.max(0, y - r) + 1); } } return o; }
/** Pull a blocky map onto the edges of the picture (guided filter). */
function snap(p, I, w, h, r = 7, eps = 60) { const mI = box(I, w, h, r), mp = box(p, w, h, r), mul = (a, b) => a.map((v, i) => v * b[i]), Ip = box(mul(I, p), w, h, r), II = box(mul(I, I), w, h, r), A = new Float32Array(w * h), Bv = new Float32Array(w * h); for (let i = 0; i < A.length; i++) { A[i] = (Ip[i] - mI[i] * mp[i]) / (II[i] - mI[i] * mI[i] + eps); Bv[i] = mp[i] - A[i] * mI[i]; } const a = box(A, w, h, r), b = box(Bv, w, h, r); return I.map((v, i) => a[i] * v + b[i]); }
/** Which parts move faster than `lo` pixels a frame (of a 1280 wide picture at 24 frames a second). flows: to the picture before and to the one after; step: seconds to either. */
export function moving(flows, img, lo, step, ignoreCamera) {
  const { gw, gh, w, h } = flows[0], k = 1280 / N / (step * 24), m = new Float32Array(gw * gh), full = new Float32Array(w * h), ramp = (v) => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t); };
  const S = flows.map((f) => { const [cx, cy] = ignoreCamera ? camera(f) : [0, 0]; return m.map((_, i) => Math.hypot(f.dx[i] - cx, f.dy[i] - cy) * k); });
  // ground that a moving thing has just uncovered seems to move in one direction of time, but lies clearly still in the other
  flows.forEach((f, n) => { const g = flows[1 - n], s = S[n], r = S[1 - n]; for (let i = 0; i < m.length; i++) m[i] = Math.max(m[i], ramp((s[i] - lo) / (lo * .6 + .35)) * Math.min(1, f.sure[i] * 4) * (g && g.sure[i] > .4 && r[i] < Math.max(.5, lo * .7) ? 0 : 1)); });
  // one loose block is noise, a hole between moving blocks is a flat part of the same thing
  const n = m.map((v, i) => { const x = i % gw, y = i / gw | 0, a = []; for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { const X = x + p, Y = y + q; if (X >= 0 && Y >= 0 && X < gw && Y < gh) a.push(m[Y * gw + X]); } return median(a) * .75 + v * .25; });
  for (let y = 0; y < h; y++) { const v = Math.max(0, Math.min(gh - 1, (y - B / 2) / STEP)), y0 = v | 0, y1 = Math.min(gh - 1, y0 + 1), fy = v - y0; for (let x = 0; x < w; x++) { const u = Math.max(0, Math.min(gw - 1, (x - B / 2) / STEP)), x0 = u | 0, x1 = Math.min(gw - 1, x0 + 1), fx = u - x0; full[y * w + x] = (n[y0 * gw + x0] * (1 - fx) + n[y0 * gw + x1] * fx) * (1 - fy) + (n[y1 * gw + x0] * (1 - fx) + n[y1 * gw + x1] * fx) * fy; } }
  const s = snap(full, img.g, w, h), o = new Uint8Array(w * h); for (let i = 0; i < o.length; i++) { const t = Math.max(0, Math.min(1, (s[i] - .4) / .4)); o[i] = t * t * (3 - 2 * t) * 255; } return { data: o, w, h };
}
/** How the blocks inside an area move together: shift in 0..1 of the picture, and growth. inside(x, y) 0..1. */
export function follow(f, inside) {
  const P = []; for (let gy = 0, k = 0; gy < f.gh; gy++) for (let gx = 0; gx < f.gw; gx++, k++) { const x = gx * STEP + B / 2, y = gy * STEP + B / 2; if (f.sure[k] > .2 && inside(x / f.w, y / f.h) > .5) P.push([x, y, f.dx[k], f.dy[k]]); }
  if (P.length < 2) { const [x, y] = P[0]?.slice(2) || [0, 0]; return { x: x / f.w, y: y / f.h, s: 1 }; }
  const mx = median(P.map((p) => p[2])), my = median(P.map((p) => p[3])), Q = P.filter((p) => Math.hypot(p[2] - mx, p[3] - my) < 2.5); let cx = 0, cy = 0, ux = 0, uy = 0; for (const p of Q) { cx += p[0]; cy += p[1]; ux += p[2]; uy += p[3]; } const n = Q.length || 1; cx /= n; cy /= n; ux /= n; uy /= n; if (!Q.length) return { x: mx / f.w, y: my / f.h, s: 1 };
  let a = 0, b = 1; for (const p of Q) { const X = p[0] - cx, Y = p[1] - cy; a += X * (p[2] - ux) + Y * (p[3] - uy); b += X * X + Y * Y; } const s = Q.length > 8 ? Math.max(.96, Math.min(1.04, 1 + a / b)) : 1; return { x: ux / f.w, y: uy / f.h, s, cx: cx / f.w, cy: cy / f.h };
}
