import { describeClip, findCuts, buildSequence } from './match.js';
const clips = new Map();
onmessage = ({ data: m }) => { try {
  if (m.type === 'describe') { clips.set(m.id, describeClip({ id: m.id, fps: m.fps, count: m.frames.length, frames: m.frames })); postMessage({ call: m.call }); }
  else { const list = m.ids.map((i) => clips.get(i)), onProgress = (i, n) => postMessage({ call: m.call, progress: i / n }); postMessage({ call: m.call, result: m.type === 'cuts' ? findCuts(list, { ...m.options, onProgress }) : buildSequence(list, { ...m.options, onProgress }) }); }
} catch (e) { postMessage({ call: m.call, error: e.message }); } };
