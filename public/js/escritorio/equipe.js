// Equipe do escritório: funções de uma mesa profissional (Faria Lima / Wall Street), o comitê que transforma
// análise em ideia, a rédea do Head (você) e a "dopamina" dos agentes. Lógica pura, testável no Node.
// Princípio da dopamina: recompensa o PROCESSO (seguir o plano), não só o lucro. Lucro fora do plano não ganha descanso;
// perda dentro do plano não é punida. Assim o incentivo nunca empurra o robô a arriscar mais.
import { sizeByRisk, openPosition, placeOrder } from '../demo.js';
import { decide } from '../bot.js';

export const AREAS = {
  execucao: { nome: 'Execução', cor: '#38bfd1' },
  research: { nome: 'Research', cor: '#e2ad4f' },
  risco: { nome: 'Risco e Controle', cor: '#f0727a' },
  diretoria: { nome: 'Diretoria', cor: '#e2ecef' },
};

// Cada função: o que faz (skill), o que recebe, o que entrega, como é medida e de onde vem a ideia.
export const FUNCOES = {
  noticias: {
    cargo: 'Repórter de Mercado', sigla: 'NEWS', area: 'research', cor: '#e2ad4f',
    skill: 'Lê as notícias ao vivo do ativo, separa as de alto impacto e marca quem falou (presidentes, banco central, grandes empresários).',
    entradas: ['notícias ao vivo e de 7 dias', 'termômetro do noticiário'], saidas: ['lista de notícias de alto impacto', 'personalidades citadas'],
    kpi: 'Notícias de alto impacto encontradas e direção confirmada em 4 h', inspiracao: 'news desk de um banco de investimento',
  },
  personalidades: {
    cargo: 'Analista de Personalidades', sigla: 'VIP', area: 'research', cor: '#f5c542',
    skill: 'Cruza a fala de hoje com o histórico da mesma pessoa e mostra o que o preço fez depois das falas parecidas. Leva ao Head para aprovar ou não.',
    entradas: ['falas detectadas', 'memória de falas', 'velas diárias reais'], saidas: ['alerta com estudo de evento', 'pedido de aprovação ao Head'],
    kpi: 'Acerto da direção das falas aprovadas em 1 e 7 dias', inspiracao: 'analista de sentimento e política',
  },
  tecnico: {
    cargo: 'Analista Técnico', sigla: 'TEC', area: 'research', cor: '#fcd34d',
    skill: 'Lê estrutura, zonas de suporte e resistência, padrões de vela, rompimentos e divergências. Entrega o cenário favorecido com gatilho e invalidação.',
    entradas: ['velas do ativo', 'regras ativas dos Estudos'], saidas: ['cenário favorecido', 'força do sinal'],
    kpi: 'Acerto do cenário favorecido (rastreado pelo Cérebro)', inspiracao: 'grafista da mesa proprietária',
  },
  macro: {
    cargo: 'Economista-chefe', sigla: 'MACRO', area: 'research', cor: '#fbbf24',
    skill: 'Acompanha sessões, calendário econômico e juros. Avisa quando há dado forte chegando e quando o mercado está fechado ou sem liquidez.',
    entradas: ['sessões e pregões', 'calendário econômico', 'janelas de dados dos EUA'], saidas: ['contexto macro', 'alerta de evento'],
    kpi: 'Operações evitadas em janela de dado forte', inspiracao: 'economista-chefe de gestora na Faria Lima',
  },
  estrategista: {
    cargo: 'Estrategista (Head de Research)', sigla: 'PM', area: 'diretoria', cor: '#e2ecef',
    skill: 'Junta técnico, macro, notícias e personalidades numa IDEIA com tese, entrada, stop e alvo, e escolhe qual trader executa.',
    entradas: ['cenário do técnico', 'contexto macro', 'alertas aprovados'], saidas: ['ideia de operação com tese'],
    kpi: 'Expectativa (R médio) das ideias executadas', inspiracao: 'portfolio manager',
  },
  risco: {
    cargo: 'Gestor de Risco', sigla: 'RISK', area: 'risco', cor: '#f0727a',
    skill: 'Aprova ou veta cada ideia: risco por operação, alvo mínimo, exposição do andar, mesmo ativo em dois robôs e perda do dia.',
    entradas: ['ideia', 'contas do andar'], saidas: ['aprovado ou vetado com o motivo'],
    kpi: 'Perdas evitadas pelos vetos (ideias vetadas que bateriam o stop)', inspiracao: 'chief risk officer',
  },
  compliance: {
    cargo: 'Compliance', sigla: 'COMP', area: 'risco', cor: '#fb7185',
    skill: 'Garante as regras da casa: só conta demo, mercado aberto, sem entrar em janela de dado forte e sem passar por cima da decisão do Head.',
    entradas: ['ideia aprovada pelo risco', 'regras da casa'], saidas: ['liberada, segura para o Head ou bloqueada'],
    kpi: 'Zero quebra de regra', inspiracao: 'compliance officer',
  },
  controller: {
    cargo: 'Controller (back-office)', sigla: 'CTRL', area: 'risco', cor: '#fda4af',
    skill: 'Confere o resultado de cada conta, a curva do dia e o drawdown, e fecha o relatório do andar.',
    entradas: ['contas demo', 'relatórios do MT5'], saidas: ['resultado conciliado', 'relatório do dia'],
    kpi: 'Divergências encontradas', inspiracao: 'middle e back-office',
  },
  quant: {
    cargo: 'Quant (pesquisa e melhorias)', sigla: 'QUANT', area: 'diretoria', cor: '#cbd5e1',
    skill: 'Mede o desempenho de cada trader e de cada regra, e sugere ajustes de filtro. Só sugere: quem aplica é o Head.',
    entradas: ['histórico das contas', 'estatística do Cérebro'], saidas: ['sugestões de melhoria'],
    kpi: 'Sugestões aceitas que melhoraram a expectativa', inspiracao: 'quant researcher',
  },
  coach: {
    cargo: 'Coach de Performance', sigla: 'COACH', area: 'diretoria', cor: '#a7f3d0',
    skill: 'Cuida da dopamina: dá descanso de 10 a 20 min a quem acertou seguindo o plano, manda pausar para revisão depois de perdas seguidas e não deixa todo mundo sair ao mesmo tempo.',
    entradas: ['resultado de cada operação', 'disciplina de cada agente'], saidas: ['descanso, XP e pausas'],
    kpi: 'Disciplina da equipe (operações dentro do plano)', inspiracao: 'performance coach de mesa',
  },
  trader: {
    cargo: 'Trader de Execução', sigla: 'TRD', area: 'execucao', cor: '#38bfd1',
    skill: 'Executa as ideias liberadas na conta demo dele, com o lote pelo risco e o stop sempre colocado, e cuida da posição até o stop ou o alvo.',
    entradas: ['ideia liberada'], saidas: ['ordem na conta demo', 'resultado'],
    kpi: 'Resultado e disciplina na conta demo', inspiracao: 'execution trader',
  },
};

export const EQUIPE_PADRAO = [
  { numero: 101, nome: 'Rita', funcao: 'noticias' },
  { numero: 102, nome: 'Vito', funcao: 'personalidades' },
  { numero: 103, nome: 'Tito', funcao: 'tecnico' },
  { numero: 104, nome: 'Mara', funcao: 'macro' },
  { numero: 201, nome: 'Rui', funcao: 'risco' },
  { numero: 202, nome: 'Cora', funcao: 'compliance' },
  { numero: 203, nome: 'Léo', funcao: 'controller' },
  { numero: 301, nome: 'Paulo', funcao: 'estrategista' },
  { numero: 302, nome: 'Quinn', funcao: 'quant' },
  { numero: 303, nome: 'Duda', funcao: 'coach' },
];

export const AUTONOMIAS = {
  manual: 'Manual: toda ideia espera a sua aprovação.',
  '90': '90%: o escritório opera sozinho e só sobe para você o que tem conflito, fala de personalidade contra ou sinal fraco.',
  total: 'Total na demo: o escritório decide tudo sozinho, sempre com o risco e o compliance.',
};

export const humorNovo = () => ({ dopamina: 50, xp: 0, nivel: 1, descansoAte: 0, motivo: null, perdasSeguidas: 0, filaMin: 0, acertos: 0, disciplina: 0 });

export function criarMembro(def, plataforma) {
  const f = FUNCOES[def.funcao];
  return { versao: 1, id: `${plataforma}-eq-${def.numero}`, numero: def.numero, nome: def.nome, funcao: def.funcao, area: f.area, cor: def.cor || f.cor, fonte: 'equipe', ligado: true, humor: humorNovo(), log: [], ultimaAcao: null };
}
export const equipePadrao = (plataforma) => EQUIPE_PADRAO.map((d) => criarMembro(d, plataforma));

const r2 = (x) => Math.round(x * 100) / 100;
function logar(ag, t, texto) {
  ag.log = ag.log || [];
  ag.log.push({ t, texto });
  if (ag.log.length > 60) ag.log.splice(0, ag.log.length - 60);
  ag.ultimaAcao = { t, texto };
}

// ---------- dopamina ----------
export const descansando = (ag, now) => (ag.humor?.descansoAte || 0) > now;
export const minutosDescanso = (ag, now) => Math.max(0, Math.ceil(((ag.humor?.descansoAte || 0) - now) / 60e3));

// Calcula a recompensa de um resultado. r = múltiplos de risco; seguiuPlano = saiu no stop ou no alvo, sem quebrar regra.
export function recompensa({ r = 0, seguiuPlano = true, lucro = r > 0 }) {
  if (lucro && seguiuPlano) {
    const min = Math.min(20, 10 + (r >= 1.5 ? 5 : 0) + (r >= 2.5 ? 5 : 0));
    return { minutos: min, dopamina: Math.round(15 + 5 * Math.min(r, 3)), xp: Math.max(5, Math.round(10 * r)) + 2, motivo: `acertou seguindo o plano (${r.toFixed(1).replace('.', ',')}R)` };
  }
  if (!lucro && seguiuPlano) return { minutos: 0, dopamina: 3, xp: 2, motivo: 'perdeu, mas respeitou o stop' };
  if (lucro) return { minutos: 0, dopamina: 0, xp: 1, motivo: 'lucro fora do plano não ganha descanso' };
  return { minutos: 0, dopamina: -10, xp: 0, motivo: 'quebrou o plano: revisão' };
}

export function aplicarRecompensa(ag, rec, now, { podeDescansarAgora = true } = {}) {
  const h = (ag.humor = ag.humor || humorNovo());
  h.dopamina = Math.max(0, Math.min(100, h.dopamina + rec.dopamina));
  h.xp += rec.xp;
  h.nivel = 1 + Math.floor(h.xp / 100);
  if (rec.minutos > 0) {
    if (podeDescansarAgora && !descansando(ag, now)) {
      h.descansoAte = now + rec.minutos * 60e3;
      h.motivo = `Descanso de ${rec.minutos} min: ${rec.motivo}.`;
    } else h.filaMin = Math.min(40, (h.filaMin || 0) + rec.minutos); // o coach segura para não esvaziar a mesa
  }
  logar(ag, now, `Coach: ${rec.motivo}${rec.minutos ? ` → ${rec.minutos} min de descanso` : ''} (+${rec.xp} XP).`);
}

// O coach libera descansos da fila sem deixar mais de 40% da equipe fora ao mesmo tempo
export function coachRodada(todos, now) {
  const limite = Math.max(1, Math.ceil(todos.length * 0.4));
  let fora = todos.filter((a) => descansando(a, now)).length;
  for (const a of todos) {
    const h = a.humor;
    if (!h?.filaMin || descansando(a, now) || fora >= limite) continue;
    h.descansoAte = now + h.filaMin * 60e3;
    h.motivo = `Descanso de ${h.filaMin} min liberado pelo coach.`;
    h.filaMin = 0;
    fora++;
  }
  // dopamina volta devagar para 50 com o tempo (sem euforia nem desânimo permanentes)
  for (const a of todos) if (a.humor) a.humor.dopamina += Math.sign(50 - a.humor.dopamina) * 0.2;
}

// ---------- o comitê: técnico + macro + personalidades → estrategista → risco → compliance → head ----------
export function montarIdeia({ trader, snap, ctx, personalidades = [], now }) {
  const d = decide({ analysis: snap.analysis, conta: trader.conta, cfg: trader.cfg, symbol: trader.symbol, agora: ctx.agora, hojeInicioMs: ctx.hojeInicioMs, mercadoAberto: ctx.mercadoAberto !== false });
  if (!d.entrar) return { ideia: null, motivo: d.motivo };
  const c = d.cenario;
  const forca = Math.abs(snap.analysis.confluencia.score);
  const tese = [`Técnico: ${c.titulo}, força ${forca}${c.gatilho ? `. Gatilho: ${c.gatilho}` : ''}`];
  const ev = snap.status?.mercado?.eventos || [];
  tese.push(ev.length ? `Macro: ${ev[0]}` : `Macro: ${snap.status?.mercado?.observacao || 'sem evento forte agora'}`);
  const pAprov = personalidades.filter((p) => p.symbol === trader.symbol && p.decisao?.decisao === 'aprovado' && p.direcao);
  const favor = pAprov.filter((p) => (p.direcao === 'alta') === (c.lado === 'compra'));
  const contra = pAprov.filter((p) => (p.direcao === 'alta') !== (c.lado === 'compra'));
  for (const p of favor) tese.push(`Personalidade a favor: ${p.nome}, "${p.titulo.slice(0, 70)}"`);
  for (const p of contra) tese.push(`Personalidade CONTRA: ${p.nome}, "${p.titulo.slice(0, 70)}"`);
  return {
    ideia: {
      id: `i${now.toString(36)}${trader.numero}`,
      t: now,
      traderId: trader.id,
      symbol: trader.symbol,
      tf: trader.tf,
      lado: c.lado,
      entrada: c.entrada,
      stop: c.stop,
      alvo: c.alvo,
      rr: c.rr,
      forca,
      titulo: c.titulo,
      riscoPct: d.riscoPct,
      vies: snap.analysis.confluencia.vies,
      tese,
      favor: favor.map((p) => p.pessoa),
      contra: contra.map((p) => p.pessoa),
      eventoMacro: ev[0] || null,
      status: 'proposta',
      pareceres: [],
      velaT: snap.candles.at(-2)?.t ?? null,
    },
  };
}

// Gestor de risco: regras do andar (além das regras de cada trader, que o bot já aplica)
export function avaliarRisco(ideia, { traders, maxPosicoesAndar = 4, perdaDiaAndarPct = 3, resultadoDia = 0, saldoAndar = 0 }) {
  const abertas = traders.reduce((s, t) => s + t.conta.posicoes.length + t.conta.ordens.length, 0);
  if (abertas >= maxPosicoesAndar) return { ok: false, motivo: `O andar já tem ${abertas} posições ou ordens (limite ${maxPosicoesAndar}).` };
  const mesmo = traders.find((t) => t.id !== ideia.traderId && (t.conta.posicoes.some((p) => p.symbol === ideia.symbol) || t.conta.ordens.some((o) => o.symbol === ideia.symbol)));
  if (mesmo) return { ok: false, motivo: `${mesmo.nome} já está posicionado em ${ideia.symbol}: duas posições no mesmo ativo dobram o risco.` };
  if (resultadoDia < 0 && saldoAndar > 0 && -resultadoDia >= (saldoAndar * perdaDiaAndarPct) / 100) return { ok: false, motivo: `O andar perdeu ${Math.abs(resultadoDia).toFixed(2)} hoje, acima do limite de ${perdaDiaAndarPct}%. Mesa parada até amanhã.` };
  if (!(ideia.rr >= 1.2)) return { ok: false, motivo: 'Alvo menor que 1,2 vez o risco.' };
  return { ok: true, motivo: `Risco ${ideia.riscoPct}% do saldo, alvo de ${String(ideia.rr).replace('.', ',')} vezes o risco, exposição do andar ok.` };
}

// Compliance + autonomia: decide se a ideia vai direto, sobe para o Head ou é bloqueada
export function rotear(ideia, { autonomia = '90', mercadoAberto = true, headPresente = true }) {
  if (!mercadoAberto) return { destino: 'bloqueada', motivo: 'Mercado fechado para este ativo.' };
  if (ideia.eventoMacro && /CPI|NFP|PPI|payroll|dados dos EUA|Janela/i.test(ideia.eventoMacro)) return { destino: 'bloqueada', motivo: `Janela de dado forte: ${ideia.eventoMacro}` };
  if (autonomia === 'manual') return { destino: 'head', motivo: 'Autonomia manual: aguardando o Head.' };
  if (autonomia === 'total') return { destino: 'executar', motivo: 'Autonomia total na demo.' };
  const motivos = [];
  if (ideia.contra.length) motivos.push('há fala de personalidade aprovada CONTRA a operação');
  if (ideia.forca < 50) motivos.push(`força ${ideia.forca} abaixo de 50`);
  if (motivos.length && headPresente) return { destino: 'head', motivo: `Sobe para o Head: ${motivos.join(' e ')}.` };
  if (motivos.length) return { destino: 'bloqueada', motivo: `Sem o Head para decidir: ${motivos.join(' e ')}.` };
  return { destino: 'executar', motivo: 'Dentro dos 90% que o escritório decide sozinho.' };
}

// Trader executa a ideia na conta demo dele
export function executar(trader, ideia, { contrato, preco, now }) {
  const acc = trader.conta;
  const lotes = sizeByRisk({ saldo: acc.saldo, riscoPct: ideia.riscoPct, entrada: ideia.entrada, stop: ideia.stop, contrato });
  const dir = ideia.lado === 'compra' ? 1 : -1;
  const projecao = { entrada: ideia.entrada, stop: ideia.stop, alvo: ideia.alvo, t: ideia.velaT, vies: ideia.vies, cenario: ideia.titulo, ideia: ideia.id };
  const tSec = Math.floor(now / 1000);
  const item = (preco - ideia.entrada) * dir <= 0
    ? openPosition(acc, { symbol: ideia.symbol, lado: ideia.lado, lotes, preco, stop: ideia.stop, alvo: ideia.alvo, t: tSec, contrato, origem: 'escritorio', projecao, tf: ideia.tf })
    : placeOrder(acc, { symbol: ideia.symbol, lado: ideia.lado, tipo: 'limite', preco: ideia.entrada, lotes, stop: ideia.stop, alvo: ideia.alvo, t: ideia.velaT, contrato, origem: 'escritorio', projecao, tf: ideia.tf, validadeVelas: 12 });
  logar(trader, now, `${ideia.lado === 'compra' ? 'Compra' : 'Venda'} ${ideia.symbol} executada (${item.id.startsWith('p') ? 'a mercado' : 'ordem limitada'}): ${ideia.titulo}.`);
  return item;
}

// Ideia vetada ou rejeitada vira "sombra": se ela teria batido o stop antes do alvo, o veto salvou dinheiro
export function avancarSombra(sombra, candles) {
  if (sombra.desfecho) return sombra;
  const d = sombra.lado === 'compra' ? 1 : -1;
  for (const c of candles) {
    if (c.t <= (sombra.ultimaVela ?? sombra.velaT ?? 0)) continue;
    sombra.ultimaVela = c.t;
    const stop = d > 0 ? c.l <= sombra.stop : c.h >= sombra.stop;
    const alvo = d > 0 ? c.h >= sombra.alvo : c.l <= sombra.alvo;
    if (stop) {
      sombra.desfecho = 'teria batido o stop';
      break;
    }
    if (alvo) {
      sombra.desfecho = 'teria batido o alvo';
      break;
    }
  }
  return sombra;
}

export const resumoEquipe = (todos, now) => ({
  trabalhando: todos.filter((a) => a.ligado !== false && !descansando(a, now)).length,
  descansando: todos.filter((a) => descansando(a, now)).length,
  xp: todos.reduce((s, a) => s + (a.humor?.xp || 0), 0),
  dopaminaMedia: todos.length ? r2(todos.reduce((s, a) => s + (a.humor?.dopamina ?? 50), 0) / todos.length) : 50,
});
