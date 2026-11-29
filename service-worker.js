// Service worker de Bolsillo: hace que la web se pueda instalar como app.
// Estrategia "primero la red": siempre intenta traer la versión más nueva y solo usa la copia guardada si no hay internet.
// Solo toca archivos de este mismo sitio; las llamadas a Supabase y Google pasan directo, sin guardarse.
const CACHE = "bolsillo-v1";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin || u.search.includes("code=")) return;
  e.respondWith(
    fetch(r).then(res => {
      if (res.ok) { const copia = res.clone(); caches.open(CACHE).then(c => c.put(r, copia)); }
      return res;
    }).catch(() => caches.match(r))
  );
});
