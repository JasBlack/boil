// A second opinion from the drawings before and after. Every drawing is read on its own, and now and then one of them takes trousers for bare legs (or the other way round),
// which shows as clothes that flash skin colour for a twelfth of a second. When the neighbours agree with each other and not with this drawing, they win.
const SORT = { leg: 0, pants: 1, skirt: 1 };

/** labels: Uint8Array w*h, regions: of this drawing; near: [{ labels, regions }] of the same size. Returns { labels, regions } (new ones) or null when nothing has to change. */
export function settle(labels, regions, near, w, h) {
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
