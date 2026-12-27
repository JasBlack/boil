// Illustrations, animation and graphics are made of flat colours, not of the things a camera sees. The region finder then puts everything dark in one piece and everything light in another,
// and a drawing made from that loses the blue tree in front of the navy one. Here every flat colour of such a picture becomes a piece of its own. It is known by its colour,
// so it is the same piece in the next drawing. Photographs are left alone.
import { lab } from './colour.js';
const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2, MOST = 18;
let LAB5 = null; const table = () => LAB5 ||= Array.from({ length: 32768 }, (_, i) => lab([(i >> 10) * 8 + 4, (i >> 5 & 31) * 8 + 4, (i & 31) * 8 + 4]));

/** The flat colours of a picture and how much of the picture they explain (0..1). known: the colours of the drawing before, which are looked for first, so that a piece does not come and go. */
export function flats(px, w, h, known = []) {
  const H = new Float64Array(32768), sum = new Float64Array(32768 * 3), st = Math.max(1, Math.round(Math.sqrt(w * h / 60000))), g = Math.max(1, Math.round(Math.min(w, h) / 360)); let calm = 0; const round = [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((x) => (y * w + x) * g * 4));
  for (let y = g; y < h - g; y += st) for (let x = g; x < w - g; x += st) { const i = (y * w + x) * 4, a = i + g * 4, b = i + g * w * 4; // pixels on an edge are mixtures, so they do not vote
    if (Math.abs(px[i] - px[a]) + Math.abs(px[i + 1] - px[a + 1]) + Math.abs(px[i + 2] - px[a + 2]) + Math.abs(px[i] - px[b]) + Math.abs(px[i + 1] - px[b + 1]) + Math.abs(px[i + 2] - px[b + 2]) > 40) continue;
    calm++; let R = 0, G = 0, B = 0; for (const d of round) { R += px[i + d]; G += px[i + d + 1]; B += px[i + d + 2]; } R /= 9; G /= 9; B /= 9; const k = (R >> 3) << 10 | (G >> 3) << 5 | B >> 3; H[k]++; sum[k * 3] += R; sum[k * 3 + 1] += G; sum[k * 3 + 2] += B; } // the mean of nine, because films have grain
  let left = []; for (let k = 0; k < 32768; k++) if (H[k]) left.push({ n: H[k], c: lab([sum[k * 3] / H[k], sum[k * 3 + 1] / H[k], sum[k * 3 + 2] / H[k]]) }); left.sort((a, b) => b.n - a.n);
  const out = []; let near = 0, all = 0; const find = (c, least, slot) => { let m = 0; for (let n = 0; n < 4; n++) { const s = [0, 0, 0]; m = 0; for (const b of left) if (d2(b.c, c) < 81) { m += b.n; for (let k = 0; k < 3; k++) s[k] += b.c[k] * b.n; } if (!m) return false; c = s.map((v) => v / m); } if (m < calm * least) return false; let tight = 0; for (const b of left) if (d2(b.c, c) < 20) tight += b.n; const q = c[0] < 14 ? .2 : 1; near += tight * q; all += m * q; /* nearly black: photographs have that too */ out.push({ lab: c, n: m / calm, slot }); left = left.filter((b) => d2(b.c, c) >= 81); return true; };
  for (const k of known) find(k.lab, .0015, k.slot); for (let n = 0; n < 60 && out.length < MOST && left.length && left[0].n > calm * .0008; n++) if (!find(left[0].c, .0035)) left.shift();
  for (const b of left) all += b.n; const used = new Set(out.map((c) => c.slot)); let k = 0; for (const c of out) if (c.slot === undefined) { while (used.has(k)) k++; c.slot = k; used.add(k); } return { list: out, share: near / Math.max(1, all) };
}

/** Skin in front of a camera has a hundred tones between light and shade, painted skin has two or three. */
function filmed(frame, px, C) { const { w, h } = frame, L = frame.labels, own = new Uint8Array(256); for (const r of frame.regions) if (['face', 'arm', 'hand', 'leg', 'skin'].includes(r.kind)) own[r.id] = 1; let n = 0, tight = 0; const T = table(), st = Math.max(3, Math.round(w * h / 90000) | 1); for (let i = 0; i < L.length; i += st) if (own[L[i]]) { const j = i * 4, c = T[(px[j] >> 3) << 10 | (px[j + 1] >> 3) << 5 | px[j + 2] >> 3]; n++; for (const p of C) if (d2(c, p.lab) < 24) { tight++; break; } } return n * st > w * h * .012 && tight < n * .72; }

/** New labels and regions for a picture made of flat colours, or null for a photograph. mem: an object that lives as long as the painter. */
export function patches(frame, mem) {
  const { w, h } = frame, c = frame.image, ctx = c.getContext?.('2d'); if (!ctx) return null; const px = ctx.getImageData(0, 0, w, h).data, f = flats(px, w, h, mem.list || []); mem.on = f.share > (mem.on ? .76 : .82) && !(f.share < .93 && filmed(frame, px, f.list)); mem.list = mem.on ? f.list : null; if (!mem.on || f.list.length < 3) return null;
  const T = table(), C = f.list, near = new Uint8Array(32768).fill(255), N = w * h, a = new Uint8Array(N), dist = C.map((p) => C.map((q) => Math.sqrt(d2(p.lab, q.lab))));
  for (let i = 0, j = 0; i < N; i++, j += 4) { const k = (px[j] >> 3) << 10 | (px[j + 1] >> 3) << 5 | px[j + 2] >> 3; let v = near[k]; if (v === 255) { let b = 1e9; for (let n = 0; n < C.length; n++) { const d = d2(T[k], C[n].lab); if (d < b) { b = d; v = n; } } near[k] = v; } a[i] = v; }
  // Between two colours the camera or the codec leaves a thin seam of a third one. It is given to its two neighbours; a real thin line has the same colour on both sides, or is no mixture of them.
  const most = Math.max(2, Math.round(Math.min(w, h) / 200)); const seam = (n, step, lines, jump) => { for (let l = 0; l < lines; l++) { const o = l * jump; let from = 0, before = -1; for (let i = 1; i <= n; i++) { if (i < n && a[o + i * step] === a[o + from * step]) continue; const me = a[o + from * step], next = i < n ? a[o + i * step] : -1; if (i - from <= most && before >= 0 && next >= 0 && before !== next && dist[before][me] + dist[me][next] < dist[before][next] * 1.3 + 2) { const mid = from + (i - from >> 1); for (let q = from; q < i; q++) a[o + q * step] = q < mid ? before : next; before = i - from > 1 || mid > from ? next : before; from = i; before = mid === from ? before : next; continue; } before = me; from = i; } } };
  seam(w, 1, h, w); seam(h, w, w, 1);
  { const b = a.slice(); for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) { const v = b[i]; let n = 0; for (const d of [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1]) if (b[i + d] === v) n++; if (n < 2) { a[i] = b[i - 1] === b[i + 1] ? b[i - 1] : b[i - w] === b[i + w] ? b[i - w] : b[i - 1]; } } } // single specks
  // People keep their parts, because hands and faces are drawn in their own way; a part with two clearly different colours in it is split. Everything else is known by its colour alone.
  const L = frame.labels, own = new Uint8Array(256), max = Math.max(...frame.regions.map((r) => r.id)), first = max + 1; for (const r of frame.regions) if (r.person !== undefined && r.person !== null || HUMAN.has(r.kind)) own[r.id] = 1;
  const cnt = new Uint32Array(256 * C.length), seen = new Uint32Array(C.length); for (let i = 0; i < N; i++) own[L[i]] ? cnt[L[i] * C.length + a[i]]++ : seen[a[i]]++;
  const to = new Uint8Array(256 * C.length), regions = frame.regions.filter((r) => own[r.id]).map((r) => ({ ...r })); let id = first; C.forEach((c, k) => { c.id = first + c.slot; }); id += MOST; if (id > 200) return null;
  for (const r of [...regions]) { const o = r.id * C.length; let sum = 0, top = 0; for (let k = 0; k < C.length; k++) { sum += cnt[o + k]; if (cnt[o + k] > cnt[o + top]) top = k; } for (let k = 0; k < C.length; k++) { to[o + k] = r.id; if (k !== top && cnt[o + k] > sum * .07 && dist[k][top] > 24 && id < 215) { to[o + k] = id; regions.push({ ...r, id: id++ }); } } }
  for (const r of frame.regions) if (!own[r.id]) for (let k = 0; k < C.length; k++) to[r.id * C.length + k] = C[k].id; const labels = new Uint8Array(N); for (let i = 0; i < N; i++) labels[i] = to[L[i] * C.length + a[i]];
  C.forEach((c, k) => { if (seen[k]) regions.push({ id: c.id, kind: 'thing', name: 'colour', patch: true }); }); return { labels, regions };
}
const HUMAN = new Set(['face', 'hair', 'arm', 'hand', 'leg', 'skin', 'glasses']);
