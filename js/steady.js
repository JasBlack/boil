// A second opinion from the drawings before and after. Every drawing is read on its own, and now and then one of them takes trousers for bare legs (or the other way round),
// which shows as clothes that flash skin colour for a twelfth of a second. Or a coat and the shirt under it are one part in every drawing but one, where they are two, and change colour there.
// When the neighbours agree with each other and not with this drawing, they win.
const SORT = { leg: 0, pants: 1, skirt: 1 }, WORN = new Set(['top', 'dress', 'clothes', 'pants', 'skirt']);

/** Legs or trousers. */
function kinds(labels, regions, near, w, h) {
  const low = regions.filter((r) => r.kind in SORT); if (!low.length || near.length < 2) return null;
  const tally = near.map(() => new Float64Array(256 * 3)), size = new Float64Array(256), sort = near.map((o) => { const t = new Uint8Array(256).fill(2); for (const r of o.regions) if (r.kind in SORT) t[r.id] = SORT[r.kind]; return t; }), mine = new Uint8Array(256); for (const r of low) mine[r.id] = 1;
  for (let y = 1; y < h; y += 3) for (let x = 1; x < w; x += 3) { const i = y * w + x, l = labels[i]; if (!mine[l]) continue; size[l]++; for (let k = 0; k < near.length; k++) tally[k][l * 3 + sort[k][near[k].labels[i]]]++; }
  const change = []; for (const r of low) { const n = size[r.id]; if (n * 9 < w * h * .002) continue; let leg = 0, cloth = 0, votes = 0; for (const t of tally) { const a = t[r.id * 3], b = t[r.id * 3 + 1]; if (a + b < .35 * n) continue; votes++; if (b > .6 * (a + b)) cloth++; else if (a > .85 * (a + b)) leg++; }
    const need = Math.max(2, votes - 1); if (SORT[r.kind] ? leg >= need : cloth >= need) change.push(r); }
  if (!change.length) return null;
  const to = new Uint8Array(256).map((_, i) => i), out = regions.map((r) => ({ ...r }));
  for (const r of change) { const kind = SORT[r.kind] ? 'leg' : near.flatMap((o) => o.regions).filter((q) => SORT[q.kind] === 1 && (q.person ?? 0) === (r.person ?? 0)).sort((a, b) => b.area - a.area)[0]?.kind || 'pants', me = out.find((q) => q.id === r.id), home = out.find((q) => q !== me && q.kind === kind && q.person === r.person && !change.some((c) => c.id === q.id));
    if (!home) { me.kind = kind; me.name = kind; continue; } const s = home.area + me.area || 1; if (home.mean_colour && me.mean_colour) home.mean_colour = home.mean_colour.map((v, i) => Math.round((v * home.area + me.mean_colour[i] * me.area) / s)); home.area = s; to[me.id] = home.id; out.splice(out.indexOf(me), 1); }
  const l = labels.slice(); if (to.some((v, i) => v !== i)) for (let i = 0; i < l.length; i++) l[i] = to[l[i]]; return { labels: l, regions: out };
}

/** Two parts of the same kind on one person that are a single part in the drawings round it become one again. */
function joined(labels, regions, near, w, h) {
  const two = regions.filter((r) => WORN.has(r.kind) && r.person != null && regions.some((q) => q !== r && q.kind === r.kind && q.person === r.person)); if (!two.length || near.length < 2) return null;
  const mine = new Uint8Array(256), size = new Float64Array(256), seen = near.map(() => ({})), worn = near.map((o) => { const t = new Uint8Array(256); for (const r of o.regions) if (WORN.has(r.kind)) t[r.id] = 1; return t; }); for (const r of two) { mine[r.id] = 1; for (const s of seen) s[r.id] = new Float64Array(256); }
  for (let y = 1; y < h; y += 3) for (let x = 1; x < w; x += 3) { const i = y * w + x, l = labels[i]; if (!mine[l]) continue; size[l]++; for (let k = 0; k < near.length; k++) seen[k][l][near[k].labels[i]]++; }
  const main = (k, id) => { let b = 0, n = 0; seen[k][id].forEach((v, i) => { if (v > n) { n = v; b = i; } }); return worn[k][b] && n > .55 * size[id] ? b : -1; }, to = new Uint8Array(256).map((_, i) => i), out = regions.map((r) => ({ ...r })); let any = false;
  const big = [...two].sort((a, b) => size[b.id] - size[a.id]); for (const r of big) for (const q of big) { if (q.kind !== r.kind || q.person !== r.person || size[q.id] >= size[r.id] || to[q.id] !== q.id || to[r.id] !== r.id || size[q.id] * 9 < w * h * .004) continue; let yes = 0, votes = 0; for (let k = 0; k < near.length; k++) { const a = main(k, r.id), b = main(k, q.id); if (a < 0 || b < 0) continue; votes++; if (a === b) yes++; }
    if (yes < Math.max(2, votes - 1)) continue; const a = out.find((o) => o.id === r.id), b = out.find((o) => o.id === q.id), s = a.area + b.area || 1; if (a.mean_colour && b.mean_colour) a.mean_colour = a.mean_colour.map((v, i) => Math.round((v * a.area + b.mean_colour[i] * b.area) / s)); a.area = s; to[b.id] = a.id; out.splice(out.indexOf(b), 1); any = true; }
  if (!any) return null; const l = labels.slice(); for (let i = 0; i < l.length; i++) l[i] = to[l[i]]; return { labels: l, regions: out };
}

/** A scrap of a garment that lies loose on another part of the same person (jumper on a leg) goes to the part that the drawings round it have there. */
function scraps(labels, regions, near, w, h) {
  const worn = regions.filter((r) => WORN.has(r.kind) && r.person != null); if (!worn.length || near.length < 2) return null; const by = {}; for (const r of worn) by[r.id] = r;
  const seen = new Uint8Array(w * h), parts = {}, stack = new Int32Array(w * h); for (let i = 0; i < seen.length; i++) { const l = labels[i]; if (seen[i] || !by[l]) continue; let n = 1, m = 0; stack[0] = i; seen[i] = 1; while (m < n) { const j = stack[m++], x = j % w; for (const z of [x ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j - w, j + w]) if (z >= 0 && z < seen.length && !seen[z] && labels[z] === l) { seen[z] = 1; stack[n++] = z; } } (parts[l] ||= []).push(stack.slice(0, n)); }
  const names = near.map((o) => { const t = []; for (const r of o.regions) t[r.id] = r; return t; }); let out = null; for (const l in parts) { const r = by[l], big = Math.max(...parts[l].map((p) => p.length)); for (const p of parts[l]) { if (p.length > big * .5 || p.length < w * h * .0004) continue; const vote = {}; let own = 0;
      near.forEach((o, k) => { const c = {}; let all = 0; for (let i = 0; i < p.length; i += 7) { const q = names[k][o.labels[p[i]]]; all++; if (q && q.person === r.person) c[q.kind] = (c[q.kind] || 0) + 1; } const e = Object.entries(c).sort((a, b) => b[1] - a[1])[0]; if (!e || e[1] < all * .5) return; if (e[0] === r.kind) own++; else vote[e[0]] = (vote[e[0]] || 0) + 1; });
      const e = Object.entries(vote).sort((a, b) => b[1] - a[1])[0]; if (!e || e[1] < 2 || own > 0 && e[1] < 3) continue; const home = regions.find((q) => q.kind === e[0] && q.person === r.person); if (!home) continue; out ||= { labels: labels.slice(), regions: regions.map((q) => ({ ...q })) }; for (const i of p) out.labels[i] = home.id; const s = p.length / (w * h), a = out.regions.find((q) => q.id === r.id), b = out.regions.find((q) => q.id === home.id), unit = a.area > 1 ? p.length : s; a.area -= unit; b.area += unit; } }
  return out;
}

/** labels: Uint8Array w*h, regions: of this drawing; near: [{ labels, regions }] of the same size. Returns { labels, regions } (new ones) or null when nothing has to change. */
export function settle(labels, regions, near, w, h) { const a = kinds(labels, regions, near, w, h), b = joined(a?.labels || labels, a?.regions || regions, near, w, h); const s = scraps(b?.labels || a?.labels || labels, b?.regions || a?.regions || regions, near, w, h); return s || b || a; }
