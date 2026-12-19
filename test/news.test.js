import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPrivateAddress, assertPublicUrl, extractOgImage, safeImageUrl } from '../server/news/ogimage.js';
import { parseGoogleNewsRss } from '../server/news/providers.js';
import { scoreNews } from '../server/news/impact.js';

// ---------- proteção contra SSRF ----------
test('IPs privados, de loopback e de metadados de nuvem são bloqueados', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.0.10', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', '::', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1', '::ffff:7f00:1']) {
    assert.equal(isPrivateAddress(ip), true, ip);
  }
  for (const ip of ['8.8.8.8', '151.101.1.69', '172.32.0.1', '2606:4700::1111']) assert.equal(isPrivateAddress(ip), false, ip);
});

const fakeDns = (map) => async (host) => (map[host] || []).map((address) => ({ address }));

test('URLs perigosas são recusadas antes de qualquer requisição', async () => {
  const dns = fakeDns({ 'interno.exemplo.com': ['10.0.0.5'], 'site.com.br': ['200.147.3.157'] });
  for (const u of ['file:///etc/passwd', 'ftp://site.com.br/x', 'http://localhost/', 'http://app.localhost/', 'http://127.0.0.1/', 'http://[::1]/', 'http://169.254.169.254/latest/meta-data', 'http://site.com.br:22/', 'http://user:pw@site.com.br/', 'http://interno.exemplo.com/', 'javascript:alert(1)']) {
    await assert.rejects(assertPublicUrl(u, dns), Error, u);
  }
  const ok = await assertPublicUrl('https://site.com.br/noticia', dns);
  assert.equal(ok.hostname, 'site.com.br');
});

test('og:image: lê a capa, resolve caminho relativo e troca http por https', () => {
  const html = '<html><head><meta name="twitter:image" content="/tw.jpg"><meta property="og:image" content="http://cdn.site.com/capa.jpg?a=1&amp;b=2"></head>';
  assert.equal(extractOgImage(html, 'https://site.com/n/1'), 'https://cdn.site.com/capa.jpg?a=1&b=2');
  assert.equal(extractOgImage('<meta content="/so-twitter.png" name="twitter:image">', 'https://site.com/n/1'), 'https://site.com/so-twitter.png');
  assert.equal(extractOgImage('<head></head>', 'https://site.com'), null);
});

test('imagem só aceita http(s)', () => {
  assert.equal(safeImageUrl('javascript:alert(1)'), null);
  assert.equal(safeImageUrl('data:image/png;base64,AAA'), null);
  assert.equal(safeImageUrl('http://a.com/x.png'), 'https://a.com/x.png');
});

// ---------- Google Notícias ----------
test('RSS do Google Notícias: título sem o nome da fonte, data e link', () => {
  const xml = `<rss><channel>
    <item><title>Ibovespa fecha em alta com Vale - InfoMoney</title><link>https://news.google.com/rss/articles/abc</link>
    <pubDate>Wed, 09 Jul 2025 18:00:00 GMT</pubDate><source url="https://www.infomoney.com.br">InfoMoney</source></item>
    <item><title><![CDATA[Dólar recua a R$ 5,40 &amp; juros caem - Valor]]></title><link>https://news.google.com/rss/articles/def</link>
    <pubDate>Wed, 09 Jul 2025 17:00:00 GMT</pubDate><source url="https://valor.globo.com">Valor</source></item>
  </channel></rss>`;
  const r = parseGoogleNewsRss(xml);
  assert.equal(r.length, 2);
  assert.equal(r[0].titulo, 'Ibovespa fecha em alta com Vale');
  assert.equal(r[0].fonte, 'InfoMoney');
  assert.equal(r[1].titulo, 'Dólar recua a R$ 5,40 & juros caem');
  assert.equal(r[1].t, Date.parse('2025-07-09T17:00:00Z'));
});

// ---------- impacto para os ativos novos ----------
const n = (titulo) => ({ titulo, fonte: 'InfoMoney', t: Date.now() });
const dir = (titulo, sym) => scoreNews(n(titulo), sym).direcao;

test('B3: Ibovespa, Selic, dólar, petróleo, minério e empresas', () => {
  assert.equal(dir('Ibovespa sobe com fluxo estrangeiro positivo', 'WIN'), 'alta');
  assert.equal(dir('Ibovespa cai pressionado por risco fiscal', 'IBOV'), 'baixa');
  assert.equal(dir('Copom corta Selic em 0,5 ponto', 'BOVA11'), 'alta');
  assert.equal(dir('Dólar dispara com risco fiscal', 'WDO'), 'alta');
  assert.equal(dir('Dólar recua após dado fiscal melhor que o esperado', 'WDO'), 'baixa');
  assert.equal(dir('Petróleo dispara com corte da Opep', 'PETR4'), 'alta');
  assert.equal(dir('Petrobras anuncia dividendos acima do esperado', 'PETR4'), 'alta');
  assert.equal(dir('Minério de ferro cai na China', 'VALE3'), 'baixa');
  assert.equal(dir('Itaú tem lucro recorde no trimestre', 'ITUB4'), 'alta');
});

test('Cripto: Ethereum e Solana', () => {
  assert.equal(dir('Ethereum ETF inflows hit record', 'ETH/USD'), 'alta');
  assert.equal(dir('Solana network outage halts trading', 'SOL/USD'), 'baixa');
});

test('notícia sem relação com o ativo tem impacto baixo', () => {
  assert.ok(scoreNews(n('Festival de música lota estádio'), 'PETR4').impacto < 40);
});
