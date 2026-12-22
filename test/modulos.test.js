// Confere as ligações entre os módulos do site: lista offline, pré-carga e o que cada porta de entrada exporta.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const PUBLIC = path.join(import.meta.dirname, '..', 'public');
const ler = (rota) => readFileSync(path.join(PUBLIC, rota), 'utf8');

// Segue os imports a partir de uma entrada. `sobDemanda` inclui também os import('...').
function alcancados(entrada, sobDemanda) {
  const vistos = new Set();
  const fila = [entrada];
  while (fila.length) {
    const rota = fila.pop();
    if (vistos.has(rota)) continue;
    vistos.add(rota);
    const fonte = ler(rota);
    const achados = [...fonte.matchAll(/^(?:import|export)\b[^;]*?from\s*'(\.[^']+)'/gm), ...fonte.matchAll(/^import '(\.[^']+)'/gm)];
    if (sobDemanda) achados.push(...fonte.matchAll(/import\('(\.[^']+)'\)/g));
    for (const [, alvo] of achados) fila.push(path.posix.join(path.posix.dirname(rota), alvo));
  }
  return vistos;
}

const ordenado = (itens) => [...itens].sort();

test('service worker guarda todos os módulos do site', () => {
  const casco = new Set([...ler('/sw.js').matchAll(/'(\/js\/[^']+\.js)'/g)].map((m) => m[1]));
  const faltando = [...alcancados('/js/site/inicio.js', true)].filter((r) => !casco.has(r));
  assert.deepEqual(faltando, [], 'inclua em CASCO (public/sw.js) e suba a versão do cache');
  for (const rota of casco) assert.ok(ler(rota), `${rota} está no CASCO mas não existe`);
});

test('index.html pré-carrega exatamente os módulos que a abertura usa', () => {
  const links = [...ler('/index.html').matchAll(/rel="modulepreload" href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ordenado(links), ordenado(alcancados('/js/site/inicio.js', false)));
});

// O `?.` das chamadas não protege de função que não existe: só de módulo ainda não carregado.
test('as portas de entrada exportam tudo o que é chamado de fora', () => {
  const arquivos = readdirSync(path.join(PUBLIC, 'js'), { recursive: true })
    .filter((f) => f.endsWith('.js') && !f.startsWith('vendor'))
    .map((f) => ler(`/js/${f}`));
  const PORTAS = {
    '/js/mesa/index.js': /(?:mesaMod\??|ensureMesa\(\)\))\.([a-zA-Z]+)/g,
    '/js/conta/index.js': /(?:tradingMod\??|contaDemo\??|contaEmUso\(\)\??|ensureTrading\(\)\))\.([a-zA-Z]+)/g,
    '/js/mesa/replay.js': /modReplay\??\.([a-zA-Z]+)/g,
    '/js/grafico/parecer.js': /parecerMod\??\.([a-zA-Z]+)/g,
    '/js/site/carrossel.js': /carouselMod\??\.([a-zA-Z]+)/g,
  };
  for (const [porta, chamada] of Object.entries(PORTAS)) {
    const fonte = ler(porta);
    const exporta = new Set([...fonte.matchAll(/^export (?:async )?(?:function|const|let) ([\w$]+)/gm)].map((m) => m[1]));
    for (const [, nomes] of fonte.matchAll(/^export \{([^}]+)\}/gm))
      for (const n of nomes.split(',')) if (n.trim()) exporta.add(n.trim().split(/\s+as\s+/).pop());
    const usa = new Set(arquivos.flatMap((f) => [...f.matchAll(chamada)].map((m) => m[1])));
    assert.ok(usa.size, `nenhuma chamada encontrada para ${porta}`);
    assert.deepEqual([...usa].filter((n) => !exporta.has(n)), [], `faltam exports em ${porta}`);
  }
});
