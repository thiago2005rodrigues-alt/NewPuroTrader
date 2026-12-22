// Service worker do newpurotrader: guarda SÓ o casco do site (HTML, CSS, JS e ícones) para abrir sem rede.
// Nunca intercepta /api/: cotações, notícias, conta e login sempre vêm da rede.
const CACHE = 'npt-casco-v11';
const CASCO = [
  '/',
  '/index.html',
  '/termos.html',
  '/manifest.webmanifest',
  '/css/style.css',
  '/css/admin.css',
  '/js/comum/api.js',
  '/js/comum/baloes.js',
  '/js/comum/explica.js',
  '/js/comum/prefs.js',
  '/js/comum/menu-contexto.js',
  '/js/comum/util.js',
  '/js/conta/acompanhar.js',
  '/js/conta/boleta.js',
  '/js/conta/bot.js',
  '/js/conta/cerebro.js',
  '/js/conta/consultas.js',
  '/js/conta/demo.js',
  '/js/conta/desenho.js',
  '/js/conta/diario.js',
  '/js/conta/disciplina.js',
  '/js/conta/estado.js',
  '/js/conta/index.js',
  '/js/conta/inicio.js',
  '/js/conta/operar.js',
  '/js/conta/relatorio.js',
  '/js/conta/robo.js',
  '/js/conta/telas/bot.js',
  '/js/conta/telas/cerebro.js',
  '/js/conta/telas/conta.js',
  '/js/conta/telas/index.js',
  '/js/conta/telas/metas.js',
  '/js/conta/telas/projecoes.js',
  '/js/conta/telas/resumo.js',
  '/js/ferramentas/alertas.js',
  '/js/ferramentas/atalhos.js',
  '/js/ferramentas/desenho.js',
  '/js/ferramentas/diario.js',
  '/js/ferramentas/estado.js',
  '/js/ferramentas/favoritos.js',
  '/js/ferramentas/fonte.js',
  '/js/ferramentas/index.js',
  '/js/ferramentas/mercados.js',
  '/js/ferramentas/tempo-maior.js',
  '/js/grafico/parecer.js',
  '/js/grafico/velas.js',
  '/js/mesa/acoes-no-grafico.js',
  '/js/mesa/atalhos.js',
  '/js/mesa/boleta.js',
  '/js/mesa/colunas.js',
  '/js/mesa/estado.js',
  '/js/mesa/gaveta.js',
  '/js/mesa/graficos.js',
  '/js/mesa/index.js',
  '/js/mesa/lista.js',
  '/js/mesa/painel-bot.js',
  '/js/mesa/replay-controles.js',
  '/js/mesa/replay.js',
  '/js/site/acesso.js',
  '/js/site/aovivo.js',
  '/js/site/avisos.js',
  '/js/site/barra.js',
  '/js/site/calculadora.js',
  '/js/site/calendario.js',
  '/js/site/carrossel.js',
  '/js/site/chat.js',
  '/js/site/config-admin.js',
  '/js/site/estado.js',
  '/js/site/info-blocos.js',
  '/js/site/inicio.js',
  '/js/site/leitura.js',
  '/js/site/menus.js',
  '/js/site/modulos.js',
  '/js/site/navegacao.js',
  '/js/site/noticias.js',
  '/js/site/paleta.js',
  '/js/site/personalizar.js',
  '/js/site/plataforma.js',
  '/js/site/resumo-falado.js',
  '/js/site/sessoes.js',
  '/js/site/voz.js',
  '/assets/logo.svg',
  '/assets/icon-192.png',
  '/assets/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(CASCO))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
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
      .catch(() =>
        caches.match(e.request).then((r) => r || (e.request.mode === 'navigate' ? caches.match('/index.html') : Response.error())),
      ),
  );
});
