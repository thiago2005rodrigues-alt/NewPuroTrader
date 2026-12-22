// Textos em linguagem simples para o site inteiro: força do sinal, risco, risco:retorno, balões ⓘ e o
// resumo falado (estilo Hermes). Módulo puro, sem DOM: roda no navegador, no servidor e nos testes.

const nf = (d) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });

export const fmtNum = (n, d = 2) => (n == null || !Number.isFinite(+n) ? '—' : nf(d).format(n));
const moedaSimb = (m) => (m === 'BRL' ? 'R$' : 'US$');

// ---------- força do sinal ----------
// A pontuação de confluência vai de −100 a +100 e mede quantos fatores apontam para o mesmo lado.
// Não é probabilidade. Faixas: menos de 25 = Fraca, 25 a 49 = Moderada, 50 ou mais = Forte.
export function forcaSinal(score) {
  const s = Math.round(Number(score) || 0);
  const n = Math.min(100, Math.abs(s));
  const nivel = n >= 50 ? 'Forte' : n >= 25 ? 'Moderada' : 'Fraca';
  const lado = s >= 25 ? 'compra' : s <= -25 ? 'venda' : 'aguardar';
  return { nivel, n, lado, score: s, texto: `Força do sinal: ${nivel}` };
}

// Quantos sinais concordam com o lado da pontuação
export function concordancia(fatores = [], score = 0) {
  const lista = fatores.filter((f) => f && f.peso);
  const sinal = Math.sign(score);
  return { concordam: sinal ? lista.filter((f) => Math.sign(f.peso) === sinal).length : 0, total: lista.length };
}

const ADJ = { Fraca: 'fraco', Moderada: 'moderado', Forte: 'forte' };
export const LADO_VIES = { comprador: 'compra', vendedor: 'venda', neutro: 'aguardar' };

// "viés de compra moderado" | "sem viés claro, melhor aguardar"
export function viesFrase(vies, score) {
  const f = forcaSinal(score);
  if (vies === 'comprador') return `viés de compra ${ADJ[f.nivel]}`;
  if (vies === 'vendedor') return `viés de venda ${ADJ[f.nivel]}`;
  return 'sem viés claro, melhor aguardar';
}

// ---------- risco:retorno em linguagem de dinheiro ----------
export function rrTexto(rr, moeda = 'USD') {
  if (rr == null || !Number.isFinite(+rr)) return 'sem alvo definido';
  const s = moedaSimb(moeda);
  return `para cada ${s} 1 arriscado, alvo de ${s} ${fmtNum(rr, 2)}`;
}

// ---------- risco do cenário ----------
// Pontos de risco: distância do stop em ATR (curto demais = ruído derruba; longo demais = posição pequena e
// alvo longe) e risco:retorno (abaixo de 1,5 o ganho mal paga as perdas). 0 = baixo, 1–2 = médio, 3+ = alto.
export function riscoCenario({ entrada, stop, alvo, rr } = {}, atr) {
  if (entrada == null || stop == null) return null;
  const dist = Math.abs(entrada - stop);
  const stopAtr = atr > 0 ? dist / atr : null;
  const r = rr ?? (alvo != null && dist > 0 ? Math.abs(alvo - entrada) / dist : null);
  let pontos = 0;
  const motivos = [];
  if (stopAtr != null) {
    if (stopAtr < 0.5) {
      pontos += 1;
      motivos.push(`stop curto (${fmtNum(stopAtr, 1)} ATR): o vaivém normal do preço pode derrubar`);
    } else if (stopAtr <= 2) motivos.push(`stop a ${fmtNum(stopAtr, 1)} ATR, distância normal`);
    else if (stopAtr <= 3.5) {
      pontos += 1;
      motivos.push(`stop largo (${fmtNum(stopAtr, 1)} ATR): o lote fica menor`);
    } else {
      pontos += 2;
      motivos.push(`stop muito largo (${fmtNum(stopAtr, 1)} ATR)`);
    }
  }
  if (r != null) {
    if (r >= 2) motivos.push(`alvo ${fmtNum(r, 1)} vezes o risco`);
    else if (r >= 1.5) {
      pontos += 1;
      motivos.push(`alvo só ${fmtNum(r, 1)} vezes o risco`);
    } else {
      pontos += 2;
      motivos.push(`alvo de ${fmtNum(r, 2)} vez o risco, quase o mesmo que a perda`);
    }
  }
  const nivel = pontos === 0 ? 'baixo' : pontos <= 2 ? 'médio' : 'alto';
  return {
    nivel,
    pontos,
    stopAtr: stopAtr == null ? null : Number(stopAtr.toFixed(2)),
    rr: r == null ? null : Number(r.toFixed(2)),
    motivos,
    texto: `Risco ${nivel}: ${motivos.join('; ')}.`,
  };
}

// Cenário fraco: risco:retorno abaixo de 1,5
export const RR_MINIMO_BOM = 1.5;

export const cenarioFraco = (c) => c?.rr != null && c.rr < RR_MINIMO_BOM;

// Bons primeiro (favorecido no topo), depois "aguardar", e os fracos separados para o "ver mais".
// Cada item mantém o índice original (os botões dos cartões usam esse índice).
export function ordenarCenarios(cenarios = []) {
  const comIdx = cenarios.map((c, i) => ({ c, i }));
  const peso = ({ c }) => (c.lado === 'aguardar' ? 1 : 0) - (c.favorecido ? 0.5 : 0);
  const bons = comIdx.filter(({ c }) => !cenarioFraco(c)).sort((a, b) => peso(a) - peso(b) || a.i - b.i);
  const fracos = comIdx.filter(({ c }) => cenarioFraco(c));
  return { bons, fracos };
}

// ---------- resumo falado (estilo Hermes) ----------
// Curto: horário e sessão, viés e força, gatilho, risco, stop e invalidação.
export function gatilhoCurto(c, d = 2) {
  if (!c || c.entrada == null) return null;
  const f = (n) => fmtNum(n, d);
  if (c.tipo === 'rompimento') return `Entrada só com fechamento ${c.lado === 'compra' ? 'acima' : 'abaixo'} de ${f(c.entrada)}`;
  return `Entrada só com rejeição em ${f(c.entrada)} no fechamento da vela`;
}

export function resumoHermes({ evento = null, hora = null, sessoes = [], nome, analise, decimals = 2 } = {}) {
  if (!analise?.pronto) return null;
  const f = (n) => fmtNum(n, decimals);
  const partes = [];
  if (evento) partes.push(evento.replace(/\.?$/, '.'));
  else if (hora)
    partes.push(
      `${hora}, ${sessoes.length ? `${sessoes.join(' e ')} ${sessoes.length > 1 ? 'abertas' : 'aberta'}` : 'fora das sessões principais'}.`,
    );
  const { vies, score } = analise.confluencia;
  partes.push(`${nome} com ${viesFrase(vies, score)}.`);
  const fav = (analise.cenarios || []).find((c) => c.favorecido && c.entrada != null && !c.bloqueado);
  if (fav && vies !== 'neutro') {
    const risco = riscoCenario(fav, analise.atr);
    const inval =
      fav.nivelInvalidacao != null
        ? ` Perde validade com fechamento ${fav.lado === 'compra' ? 'abaixo' : 'acima'} de ${f(fav.nivelInvalidacao)}.`
        : '';
    partes.push(`${gatilhoCurto(fav, decimals)}; risco ${risco?.nivel || 'médio'}, stop em ${f(fav.stop)}.${inval}`);
  } else {
    const zs = analise.zonas || [];
    const sup = zs.filter((z) => z.hi < analise.preco).sort((a, b) => b.hi - a.hi)[0];
    const res = zs.filter((z) => z.lo > analise.preco).sort((a, b) => a.lo - b.lo)[0];
    const alvos = [sup && `${f(sup.hi)} no suporte`, res && `${f(res.lo)} na resistência`].filter(Boolean);
    partes.push(
      alvos.length
        ? `Sem entrada agora: esperar o preço chegar a ${alvos.join(' ou a ')}.`
        : 'Sem entrada agora: esperar o preço chegar a uma zona.',
    );
  }
  return partes.join(' ');
}

// Vela fechada é "importante" quando muda o que o trader faria
export function velaImportante(prev, cur) {
  if (!cur?.pronto) return false;
  if (!prev?.pronto) return true;
  if (prev.confluencia.vies !== cur.confluencia.vies) return true;
  if (forcaSinal(prev.confluencia.score).nivel !== forcaSinal(cur.confluencia.score).nivel) return true;
  if (prev.estrutura.tendencia !== cur.estrutura.tendencia) return true;
  const k = (x) => `${x.tipo}${Math.round(x.zona?.mid ?? x.nivel ?? 0)}`;
  const antes = new Set([...(prev.rompimentos || []), ...(prev.estrutura.eventos || [])].map(k));
  if ([...(cur.rompimentos || []), ...(cur.estrutura.eventos || [])].some((x) => !antes.has(k(x)))) return true;
  const fav = (a) => a.cenarios?.find((c) => c.favorecido)?.titulo;
  return fav(prev) !== fav(cur);
}

// Sessões que abriram ou fecharam entre duas leituras: ["Londres abriu", "Ásia fechou"]
export function mudancasSessao(antes = [], agora = []) {
  const a = new Set(antes);
  const b = new Set(agora);
  return [...agora.filter((s) => !a.has(s)).map((s) => `${s} abriu`), ...antes.filter((s) => !b.has(s)).map((s) => `${s} fechou`)];
}

// ---------- horários fixos de alto impacto (não é calendário econômico: janelas habituais) ----------
export function proximosEventos(date = new Date(), { horas = 3, classe = 'fx' } = {}) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    hourCycle: 'h23',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
  const fmtSp = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    hourCycle: 'h23',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
  const parts = (f, d) => {
    const o = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
    return { dia: o.weekday, min: (Number(o.hour) % 24) * 60 + Number(o.minute) };
  };
  const JANELAS = [
    {
      f: fmt,
      min: 8 * 60 + 30,
      texto: 'janela habitual de dados dos EUA (08:30 de Nova York: CPI, payroll, varejo)',
      curto: 'dados dos EUA',
      classes: ['fx', 'index', 'usacao', 'crypto', 'b3futuro', 'b3indice', 'b3acao'],
    },
    {
      f: fmt,
      min: 9 * 60 + 30,
      texto: 'abertura do pregão de Nova York',
      curto: 'abertura de Nova York',
      classes: ['fx', 'index', 'usacao', 'crypto'],
    },
    {
      f: fmtSp,
      min: 10 * 60,
      texto: 'abertura do pregão de ações da B3',
      curto: 'abertura da B3',
      classes: ['b3acao', 'b3indice', 'b3futuro'],
    },
  ];
  const out = [];
  for (let m = 0; m <= horas * 60; m += 5) {
    const d = new Date(date.getTime() + m * 60e3);
    for (const j of JANELAS) {
      if (!j.classes.includes(classe)) continue;
      const p = parts(j.f, d);
      if (['Sat', 'Sun'].includes(p.dia)) continue;
      if (p.min >= j.min && p.min < j.min + 5 && !out.some((e) => e.texto === j.texto))
        out.push({ texto: j.texto, curto: j.curto, emMin: m });
    }
  }
  return out;
}

// ---------- semáforo "Operar agora" ----------
// sim = cenário favorecido com gatilho perto, risco aceitável e horário limpo; esperar = falta algo; nao = não opere.
export function semaforo({ analise, mercado = null, eventos = [], simulado = false } = {}) {
  if (simulado) return { estado: 'nao', texto: 'Não operar', motivo: 'Dados simulados: nada é operado com eles.' };
  if (!analise?.pronto) return { estado: 'esperar', texto: 'Esperar', motivo: 'A leitura ainda está carregando.' };
  if (mercado && mercado.aberto === false) return { estado: 'nao', texto: 'Não operar', motivo: 'Mercado fechado para este ativo.' };
  const fav = (analise.cenarios || []).find((c) => c.favorecido);
  const bloq = (analise.cenarios || []).find((c) => c.favorecido && c.bloqueado);
  if (bloq) return { estado: 'nao', texto: 'Não operar', motivo: bloq.bloqueado.texto };
  const ev = eventos.find((e) => e.emMin <= 30);
  if (ev)
    return {
      estado: 'esperar',
      texto: 'Esperar',
      motivo: `${ev.curto ? ev.curto[0].toUpperCase() + ev.curto.slice(1) : 'Evento'} em ${ev.emMin} min: a volatilidade costuma disparar.`,
    };
  if (!fav || fav.lado === 'aguardar' || fav.entrada == null)
    return {
      estado: 'esperar',
      texto: 'Esperar',
      motivo: 'Sem cenário favorecido com entrada: o preço está longe das zonas ou sem viés claro.',
    };
  const f = forcaSinal(analise.confluencia.score);
  if (f.nivel === 'Fraca') return { estado: 'esperar', texto: 'Esperar', motivo: 'Força do sinal fraca: poucos sinais concordam.' };
  if (cenarioFraco(fav))
    return { estado: 'esperar', texto: 'Esperar', motivo: `Alvo de só ${fmtNum(fav.rr, 2)} vez o risco no cenário favorecido.` };
  const dist = analise.atr > 0 ? Math.abs(analise.preco - fav.entrada) / analise.atr : 0;
  if (dist > 0.6)
    return {
      estado: 'esperar',
      texto: 'Esperar',
      motivo: `Esperar o preço chegar em ${fmtNum(fav.entrada, 2)} (${fmtNum(dist, 1)} ATR daqui) e o gatilho no fechamento da vela.`,
    };
  const r = riscoCenario(fav, analise.atr);
  if (r?.nivel === 'alto') return { estado: 'esperar', texto: 'Esperar', motivo: `Risco alto: ${r.motivos.join('; ')}.` };
  return {
    estado: 'sim',
    texto: 'Sim, no gatilho',
    motivo: `${fav.titulo}: preço na zona, força ${f.nivel.toLowerCase()}, risco ${r?.nivel || 'médio'}. Só entre com o gatilho no fechamento da vela.`,
  };
}

// O que o bot dizia na hora da ordem, e se o usuário seguiu ou contrariou
export function contextoBot(analise, lado, { parecer = null } = {}) {
  if (!analise?.pronto) return { vies: null, forca: null, cenario: null, ladoBot: null, parecer, seguiu: 'sem sinal' };
  const fav = (analise.cenarios || []).find((c) => c.favorecido && !c.bloqueado);
  const ladoBot = fav && fav.lado !== 'aguardar' ? fav.lado : null;
  return {
    vies: analise.confluencia.vies,
    forca: forcaSinal(analise.confluencia.score).nivel,
    cenario: fav?.titulo || null,
    ladoBot,
    parecer,
    seguiu: !ladoBot ? 'sem sinal' : ladoBot === lado ? 'seguiu' : 'contrariou',
  };
}

export const SEGUIU_TXT = { seguiu: 'Seguiu o bot', contrariou: 'Contrariou o bot', 'sem sinal': 'Bot sem sinal' };

// ---------- balões ⓘ ----------
// d = dados atuais montados pelo app (todos opcionais). Cada texto diz o que o card mostra agora e como usar.
const AVISO = 'Isso não é chance de acerto.';

const TEXTOS = {
  operar: (d) => ({
    titulo: 'Operar agora',
    resumo: d.favs
      ? `Você tem ${d.favs} favorito${d.favs > 1 ? 's' : ''} na barra. ${d.symbol ? `Agora está em ${d.symbol} no ${d.tf}.` : ''}`
      : 'Nenhum favorito ainda.',
    uso: 'Clique na estrela para guardar o ativo e o tempo gráfico atuais. As teclas 1 a 9 abrem os favoritos. "Mercado aberto agora" mostra o que tem liquidez neste horário.',
  }),
  preco: (d) => ({
    titulo: 'Preço',
    resumo:
      d.preco == null
        ? 'Esperando a primeira cotação.'
        : `${d.nome || d.symbol} está em ${fmtNum(d.preco, d.decimals)}${d.variacaoPct != null ? `, ${d.variacaoPct >= 0 ? 'subindo' : 'caindo'} ${fmtNum(Math.abs(d.variacaoPct), 2)}% na vela atual` : ''}. ${d.simulado ? 'Atenção: dado simulado, não é cotação real.' : d.atrasoMin ? `A fonte (${d.fonte}) tem atraso de cerca de ${d.atrasoMin} minutos.` : d.fonte ? `Fonte: ${d.fonte}.` : ''}`,
    uso: 'O selo acima do nome diz de onde vem o preço. Em amarelo, os dados são simulados e nada é operado com eles.',
  }),
  vies: (d) => {
    const a = d.analise;
    if (!a?.pronto)
      return {
        titulo: 'Viés e força do sinal',
        resumo: 'A leitura ainda está carregando.',
        uso: 'A barra vai de venda (esquerda) a compra (direita).',
      };
    const f = forcaSinal(a.confluencia.score);
    const c = concordancia(a.confluencia.fatores, a.confluencia.score);
    const frase = viesFrase(a.confluencia.vies, a.confluencia.score);
    return {
      titulo: 'Viés e força do sinal',
      resumo: `${d.nome || d.symbol} está com ${frase}: ${c.total ? `${c.concordam} de ${c.total} sinais concordam` : 'nenhum sinal forte'}. ${AVISO}`,
      uso: `Força ${f.nivel.toLowerCase()} (${f.n} de 100). Abaixo de 25 é fraca, de 25 a 49 moderada, 50 ou mais forte. Use como filtro: opere a favor do viés e só nos gatilhos dos cenários.`,
    };
  },
  grafico: (d) => ({
    titulo: 'Gráfico',
    resumo: d.analise?.pronto
      ? `Velas de ${d.tf} de ${d.symbol}. ${d.analise.zonas?.length || 0} zonas de suporte e resistência desenhadas, médias 20 e 50 e RSI embaixo.`
      : 'O gráfico aparece quando chegarem velas suficientes.',
    uso: 'Role para dar zoom, arraste para voltar no tempo e dê dois cliques para voltar ao fim. As ferramentas desenham linhas, zonas e a sua análise (entrada, stop e alvo).',
  }),
  leitura: (d) => {
    const a = d.analise;
    if (!a?.pronto)
      return { titulo: 'Leitura agora', resumo: 'A leitura ainda está carregando.', uso: 'Ela é refeita a cada vela fechada.' };
    return {
      titulo: 'Leitura agora',
      resumo: `Estrutura ${a.estrutura.tendencia}, RSI ${fmtNum(a.rsi, 1)}${a.rsi > 70 ? ' (esticado para cima)' : a.rsi < 30 ? ' (esticado para baixo)' : ''}, variação média por vela (ATR) de ${fmtNum(a.atr, d.decimals)}. ${a.padroes?.length ? `Padrão na última vela: ${a.padroes.map((p) => p.nome).join(', ')}.` : 'Nenhum padrão de vela relevante.'}`,
      uso: 'Leia de cima para baixo: estrutura e médias dizem a direção, as zonas dizem onde agir e os cenários dizem o gatilho, o stop e o alvo.',
    };
  },
  cenarios: (d) => {
    const a = d.analise;
    const cs = (a?.cenarios || []).filter((c) => c.entrada != null);
    if (!cs.length)
      return {
        titulo: 'Cenários',
        resumo: 'Nenhum cenário com entrada agora: o preço está longe das zonas.',
        uso: 'Espere o preço chegar numa zona.',
      };
    const fav = cs.find((c) => c.favorecido && !c.bloqueado);
    const fracos = cs.filter(cenarioFraco).length;
    const risco = fav ? riscoCenario(fav, a.atr) : null;
    return {
      titulo: 'Cenários',
      resumo: `${cs.length} cenário${cs.length > 1 ? 's' : ''} com entrada${fracos ? `, ${fracos} fraco${fracos > 1 ? 's' : ''} (alvo menor que 1,5 vez o risco)` : ''}. ${fav ? `O favorecido é "${fav.titulo}", risco ${risco.nivel}, ${rrTexto(fav.rr, d.moeda)}.` : 'Nenhum está favorecido pelo viés.'}`,
      uso: 'Cada cenário é condicional: só vale se o gatilho acontecer no fechamento da vela. O risco junta a distância do stop (em ATR) e o tamanho do alvo.',
    };
  },
  chat: (d) => ({
    titulo: 'Ao vivo',
    resumo: `${d.narracao ? 'A narração está ligada: os resumos importantes são falados.' : 'A narração está desligada: as mudanças aparecem só em texto.'} ${d.vozPremium ? 'Voz: ElevenLabs.' : 'Voz: a do navegador.'}`,
    uso: 'Cada vela fechada que muda alguma coisa vira uma mensagem. Pergunte em português, por exemplo "onde fica o stop?". As respostas usam os dados do gráfico atual.',
  }),
  calculadora: (d) => ({
    titulo: 'Calculadora de lote',
    resumo: d.calc || 'Informe saldo, risco por operação, entrada e stop para saber o tamanho da posição.',
    uso: 'O lote sai do quanto você aceita perder se o stop for atingido. De 0,5% a 2% do saldo por operação é o mais comum. "Levar para a calculadora" nos cenários preenche os preços.',
  }),
  carrosseis: (d) => ({
    titulo: 'Notícias',
    resumo: d.noticias
      ? `${d.noticias.recentes} notícias recentes e ${d.noticias.contexto} de contexto para ${d.symbol}.`
      : 'As notícias ainda estão carregando.',
    uso: 'A faixa de cima traz o que saiu agora e nos últimos 7 dias; a de baixo, o contexto de 1 mês a 1 ano. Pause a rolagem para ler com calma.',
  }),
  termometro: (d) => ({
    titulo: 'Termômetro do noticiário',
    resumo: d.termometro
      ? `${d.termometro.leitura} (${fmtNum(d.termometro.geral, 2)}, numa escala de −1 a +1).`
      : 'O termômetro aparece quando as notícias carregarem.',
    uso: 'Quando o termômetro e o viés do gráfico apontam para o mesmo lado, o cenário fica mais forte. Quando discordam, reduza o lote ou espere.',
  }),
  sessoes: (d) => ({
    titulo: 'Sessões de mercado',
    resumo: d.mercado
      ? `${d.mercado.sessoes?.length ? `Abertas agora: ${d.mercado.sessoes.join(', ')}.` : 'Nenhuma sessão principal aberta.'} ${d.mercado.observacao || ''}`
      : 'Carregando o horário das sessões.',
    uso: 'Horário de Brasília. A linha vertical é a hora atual. Os melhores movimentos costumam vir na abertura e na sobreposição de Londres com Nova York.',
  }),
  conta: (d) => ({
    titulo: 'Conta demo',
    resumo: d.conta
      ? `${d.conta.ligada ? 'Ligada' : 'Desligada'}. Saldo ${d.conta.saldo}, ${d.conta.abertas} posição${d.conta.abertas === 1 ? '' : 'ões'} aberta${d.conta.abertas === 1 ? '' : 's'}, resultado do dia ${d.conta.dia}.`
      : 'A conta demo ainda está carregando.',
    uso: 'Dinheiro de mentira para treinar os cenários. Nada vai para a corretora. Ligue a conta na tela Conta demo para operar pelos cartões.',
  }),
  projecoes: (d) => ({
    titulo: 'Projeções',
    resumo: d.projecoes
      ? `${d.projecoes.ligado ? 'Ligadas' : 'Desligadas'}. ${d.projecoes.abertas} plano${d.projecoes.abertas === 1 ? '' : 's'} desenhado${d.projecoes.abertas === 1 ? '' : 's'} no gráfico agora.`
      : 'Carregando.',
    uso: 'Cada operação congela entrada, stop e alvo e o gráfico mostra o caminho real do preço por cima. Use para revisar se o plano foi seguido.',
  }),
  bot: (d) => ({
    titulo: 'Bot',
    resumo: d.bot ? `${d.bot.ligado ? 'Ligado' : 'Desligado'}.${d.bot.ultimo ? ` Última decisão: ${d.bot.ultimo}` : ''}` : 'Carregando.',
    uso: 'Segue o cenário favorecido só na conta demo, com os limites de risco que você define. Só funciona com a página aberta e nunca envia ordem real.',
  }),
  cerebro: (d) => ({
    titulo: 'Cérebro',
    resumo: d.cerebro
      ? `${d.cerebro.total} resultado${d.cerebro.total === 1 ? '' : 's'} registrado${d.cerebro.total === 1 ? '' : 's'}${d.cerebro.taxa != null ? `, ${Math.round(d.cerebro.taxa * 100)}% de acerto` : ''}.${d.cerebro.total < 30 ? ' Amostra pequena: trate como ruído.' : ''}`
      : 'Carregando.',
    uso: 'É estatística do seu histórico por ativo, horário, viés, padrão, regra e parecer. As sugestões nunca são aplicadas sozinhas.',
  }),
  estudos: (d) => ({
    titulo: 'Regras de estudo',
    resumo: d.regras
      ? `${d.regras.ativas} regra${d.regras.ativas === 1 ? '' : 's'} ativa${d.regras.ativas === 1 ? '' : 's'} mexendo na força do sinal agora e ${d.regras.obs} em teste só como observação.`
      : 'Nenhuma regra de estudo disparou nesta vela.',
    uso: 'Regras ativas entram na força do sinal com a fonte citada. Regras em teste não mudam nada até juntarem amostra e o administrador aprovar.',
  }),
  diario: (d) => ({
    titulo: 'Diário',
    resumo: d.diario
      ? `${d.diario} operação${d.diario === 1 ? '' : 'ões'} fechada${d.diario === 1 ? '' : 's'} para anotar.`
      : 'Ainda não há operações fechadas na conta demo.',
    uso: 'Escreva o que pensou e marque etiquetas como "pressa" ou "plano seguido". O relatório semanal mostra o que funciona para você.',
  }),
  mesa: (d) => ({
    titulo: 'Mesa de operação',
    resumo:
      `${d.symbol ? `${d.symbol} no ${d.tf}.` : ''} ${d.conta ? `Conta demo com ${d.conta.abertas} posição${d.conta.abertas === 1 ? '' : 'ões'} aberta${d.conta.abertas === 1 ? '' : 's'}.` : ''}`.trim() ||
      'Gráfico, boleta e painel do bot na mesma tela.',
    uso: 'Escolha o ativo à esquerda, opere pela boleta à direita (B compra, S vende) e arraste stop e alvo no gráfico. Tudo é conta demo: nada vai para a corretora.',
  }),
  boleta: (d) => ({
    titulo: 'Boleta',
    resumo: d.boleta || 'Escolha compra ou venda, o tipo de ordem e o risco: o lote sai sozinho.',
    uso: 'Stop e alvo podem ser digitados ou arrastados no gráfico. "Usar cenário do bot" copia o cenário favorecido e "Pedir parecer" avalia os níveis antes de enviar.',
  }),
  painelbot: (d) => ({
    titulo: 'Painel do bot',
    resumo: d.semaforo ? `Operar agora: ${d.semaforo.texto.toLowerCase()}. ${d.semaforo.motivo}` : 'A leitura ainda está carregando.',
    uso: 'O semáforo junta viés, força, risco, distância do gatilho, horário e regras de estudo. É leitura do motor, não recomendação.',
  }),
  parecer: (d) => ({
    titulo: 'Parecer da sua análise',
    resumo: d.parecer
      ? `Veredito: ${d.parecer.veredito}. ${d.parecer.favor} ponto${d.parecer.favor === 1 ? '' : 's'} a favor e ${d.parecer.contra} contra.`
      : 'Marque entrada, stop e alvo com "Minha análise" e peça o parecer.',
    uso: 'O parecer aplica as regras do motor ao seu plano (zonas, tendência, risco:retorno, stop em ATR, horário, notícias e regras de estudo). Não é recomendação.',
  }),
};

export const INFO_IDS = Object.keys(TEXTOS);

export function explicar(id, d = {}) {
  const fn = TEXTOS[id];
  if (!fn) return null;
  const t = fn(d);
  return { ...t, resumo: t.resumo.replace(/\s+/g, ' ').trim(), texto: `${t.resumo.replace(/\s+/g, ' ').trim()} ${t.uso}` };
}
