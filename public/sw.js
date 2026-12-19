// Service worker do newpurotrader: guarda SÓ o casco do site (HTML, CSS, JS e ícones) para abrir sem rede.
// Nunca intercepta /api/: cotações, notícias, conta e login sempre vêm da rede.
const CACHE = 'npt-casco-v9';
const CASCO = [
  '/', '/index.html', '/termos.html', '/manifest.webmanifest',
  '/css/style.css', '/css/admin.css',
  '/js/app.js', '/js/chart.js', '/js/voice.js', '/js/prefs.js', '/js/carousel.js', '/js/access.js',
  '/js/demo.js', '/js/bot.js', '/js/cerebro.js', '/js/trading.js', '/js/tools.js', '/js/journal.js',
  '/js/explica.js', '/js/info.js', '/js/parecer.js', '/js/mesa.js', '/js/palette.js', '/js/replay.js', '/js/disciplina.js', '/js/relatorio.js',
  '/assets/logo.svg', '/assets/icon-192.png', '/assets/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CASCO)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

function isShellRequest(url, method = 'GET', origin = self.location.origin) {
  const u = new URL(url);
  if (method !== 'GET' || u.origin !== origin) return false;
  if (u.pathname.startsWith('/api/') || u.pathname === '/api') return false; // dados nunca
  if (u.pathname.startsWith('/admin')) return false; // painel do admin sempre da rede
  return true;
}

// Rede primeiro (o deploy novo aparece na hora); sem rede, o casco guardado.
self.addEventListener('fetch', (e) => {
  if (!isShellRequest(e.request.url, e.request.method)) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || (e.request.mode === 'navigate' ? caches.match('/index.html') : Response.error()))),
  );
});
