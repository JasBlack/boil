// Adds the two headers that let this page use all processor threads. It keeps nothing and changes nothing else.
// Big files pass it by: a phone can stop this script in the middle of a download.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const r = e.request; if (new URL(r.url).origin !== self.location.origin || r.method !== 'GET' || (r.cache === 'only-if-cached' && r.mode !== 'same-origin') || r.headers.has('range') || /\.(onnx|task|wasm|mp4|webm|webp|png|jpg|svg|css|woff2?)$/.test(new URL(r.url).pathname)) return;
  e.respondWith(fetch(r).then((a) => { if (!a.status || a.type === 'opaqueredirect') return a; const h = new Headers(a.headers); h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'require-corp'); h.set('Cross-Origin-Resource-Policy', 'same-origin'); return new Response([204, 304].includes(a.status) ? null : a.body, { status: a.status, statusText: a.statusText, headers: h }); }));
});
