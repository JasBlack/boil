// Adds the two headers that let this page use all processor threads. It keeps nothing and changes nothing else.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const r = e.request; if (new URL(r.url).origin !== self.location.origin || r.method !== 'GET' || (r.cache === 'only-if-cached' && r.mode !== 'same-origin') || r.headers.has('range')) return;
  e.respondWith(fetch(r).then((a) => { if (!a.status || a.type === 'opaqueredirect') return a; const h = new Headers(a.headers); h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'require-corp'); h.set('Cross-Origin-Resource-Policy', 'same-origin'); return new Response([204, 304].includes(a.status) ? null : a.body, { status: a.status, statusText: a.statusText, headers: h }); }));
});
