// The sound of the clips, laid along the sequence. Returns { rate, channels: [Float32Array, Float32Array] } or null when there is none.
export async function mixSound(seq) {
  const rate = 48000, n = Math.max(1, Math.round(seq.duration * rate)), ctx = new OfflineAudioContext(2, n, rate), seen = new Map(); let a = 0, any = false;
  for (const s of seq.shots) { if (!seen.has(s.clip)) seen.set(s.clip, s.clip.still ? null : await ctx.decodeAudioData(await s.clip.file.arrayBuffer()).catch(() => null)); const b = seen.get(s.clip), d = s.out - s.in; if (b) { any = true; const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = b; g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(1, a + .012); g.gain.setValueAtTime(1, Math.max(a + .012, a + d - .012)); g.gain.linearRampToValueAtTime(0, a + d); src.connect(g).connect(ctx.destination); src.start(a, s.in, d); } a += d; }
  if (!any) return null; const o = await ctx.startRendering(); return { rate, channels: [o.getChannelData(0), o.getChannelData(1)] };
}
