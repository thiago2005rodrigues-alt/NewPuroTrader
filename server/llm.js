// Chat da IA. Com ANTHROPIC_API_KEY usa Claude com o contexto ao vivo; sem chave, responde por regras.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { KEYS, ANTHROPIC_MODEL, ROOT } from './config.js';

const memoryPath = join(ROOT, '.kiro', 'steering', 'memoria-mercado.md');
const MEMORY = existsSync(memoryPath) ? readFileSync(memoryPath, 'utf8').slice(0, 30000) : '';

const SYSTEM = `Você é o copiloto de leitura de mercado do newpurotrader. Responda em português do Brasil, curto e direto.
Regras:
- Baseie-se SOMENTE no contexto ao vivo enviado (preço, estrutura, zonas, padrões, notícias). Se faltar dado, diga que falta.
- Fale em cenários condicionais ("se fechar acima de X, então..."), nunca em certeza. Cite níveis de preço.
- Sempre inclua onde o cenário é invalidado (stop técnico) e lembre do risco por operação (0,5% a 2%).
- Não prometa lucro. Não incentive grade/martingale sem stop. Isto é apoio educacional, não recomendação de investimento.
Memória de mercado do projeto:
${MEMORY}`;

function compactContext(ctx) {
  const a = ctx.analysis || {};
  return JSON.stringify({
    ativo: ctx.symbol,
    timeframe: ctx.tf,
    preco: a.preco,
    rsi: a.rsi,
    atr: a.atr,
    ema20: a.ema20,
    ema50: a.ema50,
    estrutura: a.estrutura,
    zonas: a.zonas,
    padroes: a.padroes,
    rompimentos: a.rompimentos?.map((r) => r.texto),
    confluencia: a.confluencia,
    cenarios: a.cenarios,
    mercado: ctx.status?.mercado,
    noticias: ctx.news?.slice(0, 8)?.map((n) => ({ titulo: n.titulo, impacto: n.impacto, direcao: n.direcao, quando: new Date(n.t).toISOString() })),
  });
}

function ruleAnswer(question, ctx) {
  const a = ctx.analysis;
  if (!a?.pronto) return 'Ainda carregando velas suficientes para analisar. Aguarde alguns segundos.';
  const q = question.toLowerCase();
  const d = ctx.spec?.decimals ?? 2;
  const f = (n) => (n == null ? '-' : new Intl.NumberFormat('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }).format(n));
  const fav = a.cenarios.find((c) => c.favorecido) || a.cenarios.at(-1);
  if (/stop|risco|lote|posi/.test(q))
    return `Use a calculadora de risco ao lado. Pelo cenário favorecido (${fav.titulo}), o stop técnico fica em ${f(fav.stop)}. Arrisque de 0,5% a 2% do saldo por operação.`;
  if (/suporte|resist|zona|snr/.test(q))
    return a.zonas.map((z) => `${z.papel === 'suporte' ? 'Suporte' : 'Resistência'} ${f(z.lo)}–${f(z.hi)} (${z.toques} toques${z.flip ? ', inversão' : ''})`).join('; ') || 'Nenhuma zona forte encontrada ainda.';
  if (/not[íi]cia|news|fed|cpi/.test(q))
    return ctx.news?.length ? `Principais notícias agora: ${ctx.news.slice(0, 3).map((n) => `${n.titulo} (impacto ${n.impacto}, ${n.direcao})`).join(' | ')}` : 'Sem notícias carregadas para este ativo.';
  return `${ctx.symbol} ${ctx.tf} em ${f(a.preco)}. Estrutura ${a.estrutura.tendencia}; viés ${a.confluencia.vies} (${a.confluencia.score}). Cenário favorecido: ${fav.titulo}. ${fav.gatilho}${fav.invalidacao ? ' ' + fav.invalidacao : ''} Para respostas livres, configure ANTHROPIC_API_KEY.`;
}

export async function chat(question, ctx, history = []) {
  if (!KEYS.anthropic) return { texto: ruleAnswer(question, ctx), via: 'regras' };
  const messages = [
    ...history.slice(-6).map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: String(m.texto).slice(0, 2000) })),
    { role: 'user', content: `Contexto ao vivo (JSON): ${compactContext(ctx)}\n\nPergunta: ${question.slice(0, 2000)}` },
  ];
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': KEYS.anthropic, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: ANTHROPIC_MODEL, max_tokens: 600, system: SYSTEM, messages }),
      signal: AbortSignal.timeout(30000),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error?.message || `HTTP ${res.status}`);
    return { texto: data.content.map((c) => c.text || '').join(''), via: 'claude' };
  } catch (e) {
    return { texto: `${ruleAnswer(question, ctx)} (IA indisponível: ${e.message})`, via: 'regras' };
  }
}
