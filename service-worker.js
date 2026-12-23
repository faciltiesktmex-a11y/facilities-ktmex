/* ============================================================
   KTMEX Facilities — Service Worker
   Versión: v9-8.6.0-20260921

   Cambios respecto a la versión anterior:
   1. El archivo debe publicarse como "service-worker.js".
      Servido como .txt el navegador lo rechaza por MIME type y
      la PWA nunca se registra.
   2. Los assets pasan de "cache-first sin revalidar" a
      stale-while-revalidate: se responde al instante desde caché
      y en segundo plano se descarga la versión nueva. Antes un
      icono o el manifest quedaban congelados hasta cambiar CACHE.
   3. Se ignoran explícitamente las peticiones al backend de
      Apps Script para que nunca queden cacheadas.
   4. Soporte de SKIP_WAITING para actualizar sin cerrar la app.
   ============================================================ */

// V8.8.3: al subir la versión de caché, todos los dispositivos descargan
// de nuevo la interfaz en su siguiente apertura. Es la forma de descartar
// que un equipo esté viendo una copia vieja.
const CACHE = 'ktmex-facilities-v93-9.20.12-20261223';
// V8.7.4: weekend-work.html se sirve aparte de index.html. No entra en el
// APP_SHELL a propósito: pesa 800 KB y solo lo necesita quien abre ese
// formulario. La estrategia stale-while-revalidate de más abajo lo cachea
// la primera vez que alguien lo usa.
// V9.20.10: ilustraciones de la pantalla de inicio (~440 KB), para que se vean sin conexión.
const HOME_IMG = ['solicitud','compra','weekend','wsd','plataforma','actividades','inventario','inspecciones','lpa','admin'].map(n => './img/home-' + n + '.webp').concat(['./img/home-fondo.webp']);   // V9.20.11: fondo del inicio
const APP_SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'].concat(HOME_IMG);

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.all(APP_SHELL.map(u => c.add(u).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Permite forzar la activación de una versión nueva desde la app.
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // El backend (script.google.com) nunca se cachea.
  if (url.hostname.indexOf('script.google.com') >= 0 ||
      url.hostname.indexOf('googleusercontent.com') >= 0) return;

  if (url.origin !== self.location.origin) return;

  // V9.1.2: la consulta de versión siempre va al servidor y no se guarda;
  // si se sirviera la copia en caché, la comparación diría siempre "igual".
  if (url.searchParams.has('vcheck')) {
    event.respondWith(fetch(req, { cache: 'no-store' }));
    return;
  }

  // V9.20.3: las ventanas internas (iframe), como la Suite Pluma PDF, van a la red sin
  // guardarse como index.html; si no, la copia sin conexión del sistema quedaría con otra página.
  if (req.mode === 'navigate' && req.destination === 'iframe') {
    event.respondWith(fetch(req).catch(() => caches.match(req)));
    return;
  }

  // Navegación: red primero, caché como respaldo sin conexión.
  if (req.mode === 'navigate') {
    // V8.9.7: cache:'no-store' evita que la caché HTTP del navegador entregue
    // un index.html viejo aunque el service worker pida la versión de red.
    event.respondWith(
      fetch(req, { cache: 'no-store' })
        .then(r => {
          const copy = r.clone();
          caches.open(CACHE).then(c => c.put('./index.html', copy));
          return r;
        })
        .catch(() => caches.match('./index.html').then(r => r || caches.match('./')))
    );
    return;
  }

  // Assets: stale-while-revalidate.
  event.respondWith(
    caches.match(req).then(cached => {
      const network = fetch(req)
        .then(r => {
          if (r && r.ok) {
            const copy = r.clone();
            caches.open(CACHE).then(c => c.put(req, copy));
          }
          return r;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
