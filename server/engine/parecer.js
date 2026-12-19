// Parecer sobre a análise do próprio usuário (entrada, stop e alvo marcados no gráfico).
// Aplica as regras do motor e devolve veredito (Boa, Arriscada ou Ruim) com motivos objetivos (✓ a favor, ✗ contra).
// É avaliação das regras do motor, não recomendação.
import { riscoCenario, rrTexto, fmtNum, forcaSinal, LADO_VIES } from '../../public/js/explica.js';
import { liquidity } from './mercados.js';

const NOMES_SESSAO = { asia: 'Ásia', londres: 'Londres', novayork: 'Nova York', b3futuros: 'B3 WIN/WDO', b3acoes: 'B3 ações' };

// Valida o plano. Devolve mensagem de erro em português ou null.
export function validarPlano(p) {
  if (!p || !['compra', 'venda'].includes(p.lado)) return 'Escolha o lado: compra ou venda.';
  for (const k of ['entrada', 'stop', 'alvo']) if (!Number.isFinite(p[k]) || p[k] <= 0) return `Marque o ${k} no gráfico.`;
  if (p.lado === 'compra' && !(p.stop < p.entrada && p.entrada < p.alvo)) return 'Na compra o stop fica abaixo da entrada e o alvo acima.';
  if (p.lado === 'venda' && !(p.stop > p.entrada && p.entrada > p.alvo)) return 'Na venda o stop fica acima da entrada e o alvo abaixo.';
  return null;
}

// Horários fixos de alto impacto nas próximas `horas` (não é um calendário econômico: são as janelas habituais).
export function proximosEventos(date = new Date(), { horas = 3, classe = 'fx' } = {}) {
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', weekday: 'short', hour: '2-digit', minute: '2-digit' });
  const fmtSp = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hourCycle: 'h23', weekday: 'short', hour: '2-digit', minute: '2-digit' });
  const parts = (f, d) => {
    const o = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
    return { dia: o.weekday, min: (Number(o.hour) % 24) * 60 + Number(o.minute) };
  };
  const JANELAS = [
    { f: fmt, min: 8 * 60 + 30, texto: 'janela habitual de dados dos EUA (08:30 de Nova York: CPI, payroll, varejo)', classes: ['fx', 'index', 'crypto', 'b3futuro', 'b3indice', 'b3acao'] },
    { f: fmt, min: 9 * 60 + 30, texto: 'abertura do pregão de Nova York', classes: ['fx', 'index', 'crypto'] },
    { f: fmtSp, min: 10 * 60, texto: 'abertura do pregão de ações da B3', classes: ['b3acao', 'b3indice', 'b3futuro'] },
  ];
  const out = [];
  for (let m = 0; m <= horas * 60; m += 5) {
    const d = new Date(date.getTime() + m * 60e3);
    for (const j of JANELAS) {
      if (!j.classes.includes(classe)) continue;
      const p = parts(j.f, d);
      if (['Sat', 'Sun'].includes(p.dia)) continue;
      if (p.min >= j.min && p.min < j.min + 5 && !out.some((e) => e.texto === j.texto)) out.push({ texto: j.texto, emMin: m });
    }
  }
  return out;
}

const dentro = (v, z, tol) => v >= z.lo - tol && v <= z.hi + tol;

export function avaliarParecer({ analise, plano, mercado, classe = 'fx', noticias = [], agora = new Date(), decimals = 2, moeda = 'USD', simulado = false } = {}) {
  const erro = validarPlano(plano);
  if (erro) return { erro };
  if (!analise?.pronto) return { erro: 'A leitura do gráfico ainda não está pronta. Tente de novo em alguns segundos.' };
  const f = (n) => fmtNum(n, decimals);
  const { lado, entrada, stop, alvo } = plano;
  const dir = lado === 'compra' ? 1 : -1;
  const atr = analise.atr;
  const motivos = [];
  const add = (ok, texto, peso = 1, critico = false) => motivos.push({ ok, texto, peso, critico });

  // 1. zonas SNR
  const zonas = analise.zonas || [];
  const tol = atr * 0.4;
  const aFavor = zonas.find((z) => (lado === 'compra' ? z.papel === 'suporte' : z.papel === 'resistencia') && dentro(entrada, z, tol));
  const contraNaEntrada = zonas.find((z) => (lado === 'compra' ? z.papel === 'resistencia' : z.papel === 'suporte') && dentro(entrada, z, tol * 0.5));
  if (aFavor) add(true, `Entrada numa zona de ${aFavor.papel === 'suporte' ? 'suporte' : 'resistência'} (${f(aFavor.lo)}–${f(aFavor.hi)}, ${aFavor.toques} toque${aFavor.toques === 1 ? "" : "s"}).`, 2);
  else if (contraNaEntrada) add(false, `Entrada em cima de uma zona de ${contraNaEntrada.papel === 'suporte' ? 'suporte' : 'resistência'} contra o seu lado (${f(contraNaEntrada.lo)}–${f(contraNaEntrada.hi)}).`, 2);
  else add(false, 'Entrada longe das zonas de suporte e resistência: o preço não tem um motivo claro para reagir ali.', 1);
  const noCaminho = zonas
    .filter((z) => (lado === 'compra' ? z.papel === 'resistencia' : z.papel === 'suporte'))
    .filter((z) => (lado === 'compra' ? z.lo > entrada + tol && z.lo < alvo - tol : z.hi < entrada - tol && z.hi > alvo + tol))
    .sort((a, b) => (a.mid - b.mid) * dir)[0];
  if (noCaminho) add(false, `Há uma zona de ${noCaminho.papel === 'suporte' ? 'suporte' : 'resistência'} no caminho (${f(noCaminho.lo)}–${f(noCaminho.hi)}) antes do alvo.`, 1);
  else add(true, 'Caminho livre de zonas fortes até o alvo.', 1);
  const protegido = zonas.find((z) => (lado === 'compra' ? stop < z.lo && z.hi <= entrada + tol : stop > z.hi && z.lo >= entrada - tol));
  if (protegido) add(true, `Stop protegido atrás da zona ${f(protegido.lo)}–${f(protegido.hi)}.`, 1);

  // 2. estrutura e tendência
  const tend = analise.estrutura.tendencia;
  if ((tend === 'alta' && dir > 0) || (tend === 'baixa' && dir < 0)) add(true, `A favor da estrutura de ${tend} (${analise.estrutura.motivo.replace(/\.$/, '').replace(/^./, (c) => c.toLowerCase())}).`, 2);
  else if (tend === 'alta' || tend === 'baixa') add(false, `Contra a estrutura de ${tend}: operar contra a tendência pede gatilho mais forte.`, 2);
  else add(false, `Estrutura ${tend}: sem tendência para empurrar o preço até o alvo.`, 1);
  const emaOk = dir > 0 ? analise.preco > analise.ema50 : analise.preco < analise.ema50;
  add(emaOk, `Preço ${analise.preco > analise.ema50 ? 'acima' : 'abaixo'} da média de 50 períodos.`, 1);

  // 3. risco:retorno e 4. stop em ATR
  const risco = riscoCenario({ entrada, stop, alvo }, atr);
  const rr = risco.rr;
  if (rr >= 2) add(true, `Risco:retorno bom: ${rrTexto(rr, moeda)}.`, 2);
  else if (rr >= 1.5) add(true, `Risco:retorno aceitável: ${rrTexto(rr, moeda)}.`, 1);
  else add(false, `Risco:retorno fraco: ${rrTexto(rr, moeda)}. Abaixo de 1,5 o ganho mal paga as perdas.`, 2, rr < 1);
  const sa = risco.stopAtr;
  if (sa < 0.5) add(false, `Stop curto, a ${fmtNum(sa, 1)} ATR: o vaivém normal do preço pode derrubar.`, 2);
  else if (sa <= 2) add(true, `Stop a ${fmtNum(sa, 1)} ATR, distância técnica normal.`, 1);
  else add(false, `Stop largo, a ${fmtNum(sa, 1)} ATR: o lote fica pequeno e o alvo longe.`, sa > 3.5 ? 2 : 1, sa > 4);
  const longe = Math.abs(entrada - analise.preco) / atr;
  if (longe > 3) add(false, `Entrada a ${fmtNum(longe, 1)} ATR do preço atual: pode demorar ou nem chegar.`, 1);

  // 5. sessão e horário (liquidez)
  const liq = mercado ? liquidity(classe, mercado) : null;
  const sessoes = (mercado?.sessions || []).filter((s) => s.ativa).map((s) => NOMES_SESSAO[s.id] || s.nome);
  if (mercado && !mercado.aberto) add(false, 'Mercado fechado para este ativo agora: a entrada só pode acontecer na reabertura, com risco de abrir longe (gap).', 2);
  else if (liq >= 2) add(true, `Horário com boa liquidez (${sessoes.join(' e ') || 'sessão principal'}).`, 1);
  else if (liq === 1) add(false, `Liquidez baixa agora (${sessoes.join(', ') || 'fora das sessões principais'}): movimentos mais lentos e falsos rompimentos.`, 1);

  // 6. notícias e horários de alto impacto
  const ev = proximosEventos(agora, { horas: 3, classe });
  const recentes = noticias.filter((n) => n.impacto >= 70 && agora.getTime() - n.t < 3 * 3600e3);
  if (ev.length) add(false, `Nas próximas horas: ${ev.map((e) => `${e.texto} em ${e.emMin < 60 ? `${e.emMin} min` : `${Math.floor(e.emMin / 60)} h ${String(e.emMin % 60).padStart(2, '0')}`}`).join('; ')}. A volatilidade costuma subir.`, 1);
  if (recentes.length) add(false, `Notícia de alto impacto nas últimas 3 horas: "${recentes[0].titulo.slice(0, 90)}".`, 1);
  if (!ev.length && !recentes.length) add(true, 'Nenhum horário fixo de dados nem notícia de alto impacto recente nas próximas 3 horas.', 1);

  // 7. regras ativas dos estudos
  const regrasAtivas = (analise.confluencia.fatores || []).filter((x) => x.regra);
  for (const r of regrasAtivas.slice(0, 4)) add(Math.sign(r.peso) === dir, `Regra de estudo ${Math.sign(r.peso) === dir ? 'a favor' : 'contra'}: ${r.texto}`, 1);
  const bloqueio = (analise.cenarios || []).find((c) => c.lado === lado && c.bloqueado);
  if (bloqueio) add(false, bloqueio.bloqueado.texto, 2, true);

  // 8. conflito com o cenário favorecido
  const fav = (analise.cenarios || []).find((c) => c.favorecido);
  const forca = forcaSinal(analise.confluencia.score);
  if (fav?.lado === lado) add(true, `Mesmo lado do cenário favorecido pelo motor (${fav.titulo.toLowerCase()}, força do sinal ${forca.nivel.toLowerCase()}).`, 2);
  else if (fav && fav.lado !== 'aguardar') add(false, `Conflita com o cenário favorecido pelo motor (${fav.titulo.toLowerCase()}).`, 2);
  else add(false, `O motor sugere aguardar: ${LADO_VIES[analise.confluencia.vies] === 'aguardar' ? 'sem viés claro' : 'sem cenário favorecido'} neste momento.`, 1);

  if (simulado) add(false, 'Os dados estão simulados: este parecer serve só para testar a ferramenta.', 0);

  const contra = motivos.filter((m) => !m.ok).reduce((s, m) => s + m.peso, 0);
  const favor = motivos.filter((m) => m.ok).reduce((s, m) => s + m.peso, 0);
  const critico = motivos.some((m) => !m.ok && m.critico);
  const veredito = critico || contra >= favor + 3 ? 'Ruim' : contra <= 2 && favor >= contra + 3 ? 'Boa' : 'Arriscada';
  const resumo = `${veredito === 'Boa' ? 'Plano coerente com as regras do motor' : veredito === 'Arriscada' ? 'Plano com pontos contra que pedem cuidado' : 'Plano com problemas sérios pelas regras do motor'}: ${motivos.filter((m) => m.ok).length} a favor e ${motivos.filter((m) => !m.ok).length} contra. Risco ${risco.nivel}, ${rrTexto(rr, moeda)}.`;
  return {
    veredito,
    resumo,
    motivos: motivos.map(({ ok, texto }) => ({ ok, texto })),
    risco: { nivel: risco.nivel, stopAtr: sa, rr },
    favor: motivos.filter((m) => m.ok).length,
    contra: motivos.filter((m) => !m.ok).length,
    aviso: 'Avaliação das regras do motor, não é recomendação.',
  };
}
