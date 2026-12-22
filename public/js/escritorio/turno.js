// Um turno do escritório: o mesmo código roda no navegador (modo local) e no GitHub Actions (modo 24 h).
// Entra o estado + os snapshots dos ativos; sai o estado atualizado + uma lista de eventos para mostrar.
// Regra de ouro: dado SIMULADO nunca vira operação nem aprendizado.
import { processCandles, processLive } from '../conta/demo.js';
import { andarPadrao, nomeDeGente, statsAndar } from './agentes.js';
import {
  FUNCOES,
  equipePadrao,
  humorNovo,
  cerebroNovo,
  descansando,
  lerNoticias,
  proximoEventoMacro,
  avancarSombra,
  aplicarRecompensa,
  recompensa,
  aprender,
  contextoDe,
  filtroCerebro,
  montarIdeia,
  debate,
  avaliarRisco,
  rotear,
  executar,
  enxugarPorques,
  coachRodada,
} from './equipe.js';
import { cfgComEstudo, conhecimentoNovo, normalizarConhecimento, pontuarEstudo, temLicao, votoDoEstudo } from './conhecimento.js';

export function novoEstado(plataformas) {
  const e = {
    versao: 2,
    andares: {},
    equipe: {},
    ideias: {},
    sombras: {},
    sugestoes: {},
    autonomia: 'total', // teste demo guiado pelos bots: eles decidem, sempre com risco e compliance
    ultimo: {},
    desligado: false,
    mercadoOff: {},
    conhecimento: conhecimentoNovo(), // lições dos vídeos e e-books
    atualizado: Date.now(),
  };
  for (const p of plataformas) prepararAndar(e, p.id, p.moeda);
  return e;
}

// Garante que o andar existe e que todo agente tem humor e cérebro (estados antigos continuam valendo)
export function prepararAndar(e, plat, moeda) {
  e.andares[plat] = e.andares[plat]?.length ? e.andares[plat] : andarPadrao(plat, moeda);
  const eq = (e.equipe[plat] || []).filter((m) => FUNCOES[m.funcao]);
  const faltam = equipePadrao(plat).filter((m) => !eq.some((x) => x.funcao === m.funcao));
  e.equipe[plat] = [...eq, ...faltam];
  for (const a of e.andares[plat]) {
    a.nome = nomeDeGente(a.nome);
    a.humor = a.humor || humorNovo();
    a.cerebro = a.cerebro || cerebroNovo();
  }
  e.ideias[plat] = e.ideias[plat] || [];
  e.sombras[plat] = e.sombras[plat] || [];
  e.sugestoes[plat] = e.sugestoes[plat] || [];
  e.ultimo = e.ultimo || {};
  e.conhecimento = e.conhecimento || conhecimentoNovo();
  return e;
}

function logar(ag, t, texto) {
  if (!ag) return;
  ag.log = ag.log || [];
  ag.log.push({ t, texto });
  if (ag.log.length > 60) ag.log.splice(0, ag.log.length - 60);
  ag.ultimaAcao = { t, texto };
}

// Corta o que cresce sem parar (o estado é salvo a cada turno)
export function compactar(e) {
  for (const p of Object.keys(e.andares)) {
    for (const a of e.andares[p]) {
      const c = a.conta;
      if (c.historico.length > 600) c.historico = c.historico.slice(-600);
      if (c.curva.length > 800) c.curva = c.curva.slice(-800);
      if (a.log?.length > 60) a.log = a.log.slice(-60);
    }
    e.ideias[p] = (e.ideias[p] || []).slice(-80);
    e.sombras[p] = (e.sombras[p] || []).filter((s) => !s.desfecho || Date.now() - s.t < 2 * 86400e3).slice(-60);
    e.sugestoes[p] = (e.sugestoes[p] || []).slice(-30);
  }
  return e;
}

/**
 * Roda um turno num andar.
 * ctx: { snaps: Map("symbol|tf" -> snap), radar: { [symbol]: { alertas, agora } }, contratoDe(symbol), now, agora ('HH:MM' Brasília),
 *        hojeInicioMs, semanaInicioMs, headPresente }
 */
export function turnoAndar(e, plat, ctx) {
  const ev = [];
  const now = ctx.now;
  const traders = e.andares[plat] || [];
  const equipe = e.equipe[plat] || [];
  const ideias = e.ideias[plat];
  const membro = (f) => equipe.find((m) => m.funcao === f && m.ligado !== false);
  const trabalha = (f) => {
    const m = membro(f);
    return m && !descansando(m, now) ? m : null;
  };
  const opts = { precos: {}, hojeInicioMs: ctx.hojeInicioMs, semanaInicioMs: ctx.semanaInicioMs };
  for (const [k, sn] of ctx.snaps) opts.precos[k.split('|')[0]] = sn.candles.at(-1)?.c;

  // ideias esperando o Head há mais de 30 min expiram
  for (const i of ideias)
    if (i.status === 'pendente' && now - i.t > 30 * 60e3)
      Object.assign(i, { status: 'expirada', motivoFinal: 'Expirou esperando o Head (30 min).' });

  const grupos = new Map();
  for (const a of traders) {
    const k = `${a.symbol}|${a.tf}`;
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(a);
  }

  for (const [k, ags] of grupos) {
    const snap = ctx.snaps.get(k);
    if (!snap?.candles?.length) continue;
    const [symbol, tf] = k.split('|');
    if (snap.status?.simulado) {
      for (const ag of ags)
        ag.ultimaDecisao = { t: now, entrou: false, motivo: 'Dados simulados: o escritório não opera nem aprende com dado falso.' };
      continue;
    }
    const closed = snap.candles.slice(0, -1);
    const live = snap.candles.at(-1);
    const mercadoAberto = snap.status?.mercado?.aberto !== false;
    const radar = ctx.radar?.[symbol] || {};
    // repórter e economista: o que saiu de forte e o que vem pela frente
    const rep = trabalha('noticias');
    const eco = trabalha('macro');
    const fortes = rep ? lerNoticias(ctx.noticias?.[symbol] || [], { now }) : [];
    const estudo = e.conhecimento;
    const foraDeNoticia = temLicao(estudo, 'noticias'); // aprendido: 60 min fora antes do dado, em vez de 30
    const eventoCal = eco ? proximoEventoMacro(ctx.calendario?.[symbol] || [], { now, ...(foraDeNoticia ? { janelaMin: 60 } : {}) }) : null;
    const vistos = ((e.ultimo[plat] = e.ultimo[plat] || {}).vistos = e.ultimo[plat].vistos || []);
    for (const n of fortes.slice(0, 3)) {
      const k = `n:${symbol}:${String(n.titulo).slice(0, 60)}`;
      if (vistos.includes(k)) continue;
      vistos.push(k);
      logar(rep, now, `${symbol}: notícia de impacto ${n.impacto} (${n.direcao || 'neutra'}): "${String(n.titulo).slice(0, 90)}".`);
      ev.push({ tipo: 'noticia', symbol, titulo: n.titulo, impacto: n.impacto, direcao: n.direcao });
    }
    if (eventoCal && eventoCal.min <= 120) {
      const k = `c:${symbol}:${eventoCal.titulo}:${eventoCal.t}`;
      if (!vistos.includes(k)) {
        vistos.push(k);
        logar(
          eco,
          now,
          `${symbol}: ${eventoCal.titulo} (${eventoCal.pais}, alto impacto) em ${eventoCal.min} min. Sem entrada nova nos 30 min antes.`,
        );
      }
    }
    if (vistos.length > 200) vistos.splice(0, vistos.length - 200);

    // sombras: o veto salvou ou custou?
    for (const sb of e.sombras[plat].filter((x) => x.symbol === symbol && !x.desfecho)) {
      avancarSombra(sb, closed);
      if (!sb.desfecho) continue;
      const quem = membro(sb.vetadoPor) || membro('risco');
      if (sb.desfecho === 'teria batido o stop' && quem)
        aplicarRecompensa(quem, { minutos: 10, dopamina: 15, xp: 8, motivo: `o veto em ${symbol} evitou um stop` }, now, {
          podeDescansarAgora: false,
        });
      else logar(quem, now, `A ideia vetada em ${symbol} ${sb.desfecho}. Sem punição: veto é proteção.`);
    }

    for (const ag of ags) {
      // 1) posições: stop e alvo vela a vela, recompensa e aprendizado
      const fech = [...processCandles(ag.conta, symbol, closed), ...(live ? processLive(ag.conta, symbol, live) : [])].filter(
        (x) => x.tipo === 'fechada',
      );
      for (const f of fech) {
        const r = f.r ?? (f.resultado > 0 ? 1 : -1);
        const seguiuPlano = f.motivo === 'stop' || f.motivo === 'alvo';
        aplicarRecompensa(ag, recompensa({ r, seguiuPlano, lucro: f.resultado > 0 }), now, { podeDescansarAgora: false });
        const contexto = f.projecao?.contexto;
        if (contexto) {
          const { licao, ajuste } = aprender(ag, { contexto, r: f.r, resultado: f.resultado, motivo: f.motivo });
          f.projecao.licao = licao; // aparece no computador, junto da operação
          logar(ag, now, `Lição: ${licao}`);
          if (ajuste) {
            logar(ag, now, `Cérebro: ${ajuste}.`);
            logar(trabalha('quant'), now, `${ag.nome} ${ajuste}.`);
            ev.push({ tipo: 'aprendizado', texto: `${ag.nome} ${ajuste}.` });
          }
        }
        for (const aviso of pontuarEstudo(estudo, f.projecao?.estudos, { r: f.r, resultado: f.resultado })) {
          logar(trabalha('quant'), now, aviso);
          ev.push({ tipo: 'aprendizado', texto: aviso });
        }
        ag.humor.perdasSeguidas = f.resultado < 0 ? (ag.humor.perdasSeguidas || 0) + 1 : 0;
        if (ag.humor.perdasSeguidas >= 2) {
          Object.assign(ag.humor, {
            descansoAte: now + 15 * 60e3,
            motivo: 'Pausa de revisão de 15 min depois de 2 perdas seguidas (coach).',
            perdasSeguidas: 0,
          });
          logar(membro('coach'), now, `Mandei ${ag.nome} pausar 15 min para revisão, depois de 2 perdas seguidas.`);
        }
        const ideia = ideias.find((i) => i.id === f.projecao?.ideia);
        if (ideia) {
          Object.assign(ideia, { status: 'fechada', resultado: f.resultado, r: f.r });
          const rec = recompensa({ r, seguiuPlano: true, lucro: f.resultado > 0 });
          const quem = [
            'estrategista',
            'tecnico',
            'risco',
            ideia.lado === 'compra' ? 'altista' : 'baixista',
            ...(ideia.favor?.length ? ['personalidades'] : []),
          ]
            .map(membro)
            .filter(Boolean);
          for (const m of quem)
            aplicarRecompensa(
              m,
              {
                ...rec,
                minutos: f.resultado > 0 ? 10 : 0,
                xp: Math.max(1, Math.round(rec.xp / 2)),
                motivo: f.resultado > 0 ? `ideia de ${symbol} fechou no alvo` : 'ideia fechou no stop, dentro do plano',
              },
              now,
              { podeDescansarAgora: false },
            );
        }
        logar(
          membro('controller'),
          now,
          `${ag.nome}: ${f.desfecho} em ${symbol} (${f.resultado >= 0 ? '+' : ''}${f.resultado.toFixed(2)}).`,
        );
        ev.push({
          tipo: 'fechada',
          agente: ag.id,
          nome: ag.nome,
          numero: ag.numero,
          symbol,
          resultado: f.resultado,
          desfecho: f.desfecho,
          moeda: ag.conta.moeda,
        });
      }

      if (fech.length) enxugarPorques(ag.conta);

      // recepção: desligado não abre nada novo (o que está aberto continua com stop e alvo acima)
      if (e.desligado || e.mercadoOff?.[plat]) {
        ag.ultimaDecisao = {
          t: now,
          entrou: false,
          motivo: e.desligado
            ? 'Escritório desligado na recepção: nenhuma ideia nova.'
            : 'Este mercado está desligado na recepção: nenhuma ideia nova.',
        };
        continue;
      }
      // 2) uma ideia por vela fechada, com o trader na mesa
      const lastT = closed.at(-1)?.t;
      if (!ag.ligado || lastT == null || ag.ultimaVelaDecidida === lastT) continue;
      ag.ultimaVelaDecidida = lastT;
      if (descansando(ag, now)) continue;
      const tec = trabalha('tecnico');
      const pm = trabalha('estrategista');
      if (!tec || !pm) {
        const falta = equipe.find((m) => m.funcao === (!tec ? 'tecnico' : 'estrategista'));
        ag.ultimaDecisao = {
          t: now,
          entrou: false,
          motivo:
            falta?.ligado === false
              ? `${!tec ? 'O research' : 'O estrategista'} está desligado na recepção: sem ideia nesta vela.`
              : `${!tec ? 'O analista técnico' : 'O estrategista'} está no descanso: sem ideia nesta vela.`,
        };
        continue;
      }
      const forcaAgora = Math.abs(snap.analysis?.confluencia?.score || 0);
      const contexto = contextoDe(snap, forcaAgora);
      const cer = filtroCerebro(ag, contexto, forcaAgora);
      if (!cer.ok) {
        ag.ultimaDecisao = { t: now, entrou: false, motivo: cer.motivo };
        continue;
      }
      const cfgOrig = ag.cfg;
      // o estudo aperta o risco e, com duas lições a mais a favor do que contra, aceita um sinal 5 pontos mais fraco
      const ladoFav = snap.analysis?.cenarios?.find((c) => c.favorecido && c.lado !== 'aguardar')?.lado;
      const voto = ladoFav ? votoDoEstudo(estudo, snap, ladoFav) : { favor: [], contra: [] };
      const bonus = (cer.bonus || 0) + (voto.favor.length - voto.contra.length >= 2 ? 5 : 0);
      ag.cfg = { ...cfgComEstudo(cfgOrig, estudo), pontuacaoMin: Math.max(0, cfgOrig.pontuacaoMin - bonus) };
      const { ideia, motivo } = montarIdeia({
        trader: ag,
        snap,
        ctx: { agora: ctx.agora, hojeInicioMs: ctx.hojeInicioMs, mercadoAberto },
        personalidades: radar.alertas || [],
        now,
        noticias: fortes,
        eventoCal,
      });
      ag.cfg = cfgOrig;
      if (!ideia) {
        ag.ultimaDecisao = { t: now, entrou: false, motivo };
        continue;
      }
      ideia.contexto = contexto;
      ideia.estudos = voto.favor.map((x) => x.id);
      if (foraDeNoticia && ideia.noticiaContra) {
        Object.assign(ideia, { status: 'descartada', motivoFinal: 'O estudo manda ficar fora de notícia forte contra a operação.' });
        ideias.push(ideia);
        ag.ultimaDecisao = { t: now, entrou: false, motivo: ideia.motivoFinal };
        continue;
      }
      // debate: o lado contrário pode derrubar a ideia
      const db = debate({
        analysis: snap.analysis,
        personalidades: radar.alertas || [],
        symbol,
        demanda: radar.agora?.demanda || null,
        estudo: { lado: ideia.lado, ...voto },
      });
      ideia.debate = db;
      const contra = ideia.lado === 'compra' ? db.baixista : db.altista;
      const aFavor = ideia.lado === 'compra' ? db.altista : db.baixista;
      ideia.tese.push(
        `Debate: altista ${db.altista.conviccao} x baixista ${db.baixista.conviccao}${aFavor.args[0] ? `. A favor: ${aFavor.args[0].texto}` : ''}${contra.args[0] ? `. Contra: ${contra.args[0].texto}` : ''}`,
      );
      logar(
        trabalha('altista'),
        now,
        `${symbol}: convicção de alta ${db.altista.conviccao}.${db.altista.args[0] ? ` Melhor argumento: ${db.altista.args[0].texto}.` : ''}`,
      );
      logar(
        trabalha('baixista'),
        now,
        `${symbol}: convicção de baixa ${db.baixista.conviccao}.${db.baixista.args[0] ? ` Melhor argumento: ${db.baixista.args[0].texto}.` : ''}`,
      );
      logar(tec, now, `Cenário de ${symbol} ${tf}: ${ideia.titulo} (força ${ideia.forca}).`);
      if (contra.conviccao >= 65) {
        Object.assign(ideia, {
          status: 'descartada',
          motivoFinal: `O ${ideia.lado === 'compra' ? 'baixista' : 'altista'} venceu o debate (${contra.conviccao} x ${aFavor.conviccao}).`,
        });
        ideias.push(ideia);
        logar(pm, now, `Descartei ${ideia.lado} ${symbol}: ${ideia.motivoFinal}`);
        ag.ultimaDecisao = { t: now, entrou: false, motivo: ideia.motivoFinal };
        continue;
      }
      logar(pm, now, `Ideia: ${ideia.lado} ${symbol} ${tf} para ${ag.nome}. ${ideia.titulo}.`);
      ideias.push(ideia);

      // 3) risco
      const rk = trabalha('risco');
      const st = statsAndar(traders, opts);
      const av = rk
        ? avaliarRisco(ideia, {
            traders,
            resultadoDia: st.fechadoHoje,
            saldoAndar: traders.reduce((s2, t) => s2 + t.conta.saldoInicial, 0),
          })
        : null;
      if (av && !av.ok) {
        Object.assign(ideia, { status: 'vetada', motivoFinal: `Risco vetou: ${av.motivo}` });
        logar(rk, now, `Vetei ${symbol}: ${av.motivo}`);
        e.sombras[plat].push({ ...ideia, vetadoPor: 'risco' });
        ag.ultimaDecisao = { t: now, entrou: false, motivo: ideia.motivoFinal };
        continue;
      }
      ideia.pareceres.push(rk ? `Risco: ${av.motivo}` : 'Risco: o gestor está no descanso, a ideia sobe para o Head.');
      // 4) compliance + autonomia
      const cp = trabalha('compliance');
      const rota = rotear(ideia, { autonomia: rk && cp ? e.autonomia : 'manual', mercadoAberto, headPresente: ctx.headPresente !== false });
      ideia.pareceres.push(`Compliance: ${rota.motivo}`);
      logar(cp, now, `${symbol}: ${rota.motivo}`);
      if (rota.destino === 'bloqueada') {
        Object.assign(ideia, { status: 'bloqueada', motivoFinal: rota.motivo });
        e.sombras[plat].push({ ...ideia, vetadoPor: 'compliance' });
        ag.ultimaDecisao = { t: now, entrou: false, motivo: rota.motivo };
      } else if (rota.destino === 'head') {
        ideia.status = 'pendente';
        ag.ultimaDecisao = { t: now, entrou: false, motivo: 'Ideia esperando o Head na Caixa.' };
        ev.push({ tipo: 'ideia-head', ideia: ideia.id, symbol, lado: ideia.lado });
      } else {
        executarIdeia(ideia, ag, live?.c ?? closed.at(-1).c, now, ctx.contratoDe(symbol));
        if (ideia.status === 'executada') ev.push({ tipo: 'entrada', symbol, lado: ideia.lado, nome: ag.nome });
      }
    }
  }
  rotinas(e, plat, ctx, { membro, trabalha, traders, opts });
  return ev;
}

export function executarIdeia(ideia, trader, preco, now, contrato) {
  try {
    const item = executar(trader, ideia, { contrato, preco, now });
    item.projecao.contexto = ideia.contexto;
    ideia.status = 'executada';
    trader.ultimaDecisao = { t: now, entrou: true, motivo: `${ideia.titulo} (${ideia.pareceres.at(-1) || 'aprovada'})` };
  } catch (err) {
    Object.assign(ideia, { status: 'recusada', motivoFinal: err.message });
    trader.ultimaDecisao = { t: now, entrou: false, motivo: err.message };
  }
  return ideia;
}

// coach, controller e quant
function rotinas(e, plat, ctx, { membro, trabalha, traders, opts }) {
  const now = ctx.now;
  coachRodada([...traders, ...(e.equipe[plat] || [])], now);
  const u = (e.ultimo[plat] = e.ultimo[plat] || {});
  const ctrl = trabalha('controller');
  if (ctrl && now - (u.controller || 0) > 10 * 60e3) {
    u.controller = now;
    const st = statsAndar(traders, opts);
    logar(
      ctrl,
      now,
      `Fechamento parcial: ${st.fechadoHoje.toFixed(2)} hoje em ${st.lancamentosHoje} lançamentos, ${st.aberto.toFixed(2)} em aberto, DD do dia ${st.ddMax.toFixed(2)}.`,
    );
  }
  const q = trabalha('quant');
  if (q && now - (u.quant || 0) > 30 * 60e3) {
    u.quant = now;
    const sug = e.sugestoes[plat];
    for (const t of traders) {
      const h = t.conta.historico;
      if (h.length < 10 || sug.some((x) => x.agente === t.id && !x.decidida)) continue;
      const ac = h.filter((x) => x.resultado > 0).length / h.length;
      const exp = h.reduce((a, x) => a + (x.r ?? 0), 0) / h.length;
      if (exp < 0) {
        sug.push({
          id: `s${now.toString(36)}${t.numero}`,
          t: now,
          agente: t.id,
          texto: `${t.nome} tem expectativa de ${exp.toFixed(2).replace('.', ',')}R em ${h.length} operações (acerto ${Math.round(ac * 100)}%). Sugiro subir a força mínima de ${t.cfg.pontuacaoMin} para ${Math.min(90, t.cfg.pontuacaoMin + 10)}.`,
          campo: 'pontuacaoMin',
          valor: Math.min(90, t.cfg.pontuacaoMin + 10),
        });
        logar(q, now, `Sugestão para ${t.nome} enviada ao Head.`);
      }
    }
  }
  // quem não tem o que fazer registra que está de plantão (ninguém fica parado sem dizer o porquê)
  for (const f of ['noticias', 'macro']) {
    const m = trabalha(f);
    if (m && now - (m.ultimaAcao?.t || 0) > 30 * 60e3)
      logar(
        m,
        now,
        f === 'macro'
          ? 'Plantão: calendário lido, nenhum evento de alto impacto nas próximas 2 horas.'
          : 'Plantão: notícias lidas, nada de alto impacto nas últimas 6 horas.',
      );
  }
}

// Decisões do Head que chegam do site para o turno 24 h
export function aplicarDecisoesHead(e, plat, decisoes, ctx) {
  const out = [];
  for (const d of decisoes.filter((x) => x.tipo === 'ligar').sort((a, b) => a.em - b.em)) {
    if (d.alvo === 'tudo') e.desligado = !d.valor;
    else if (d.alvo === 'mercado' && d.plat === plat) (e.mercadoOff = e.mercadoOff || {})[plat] = !d.valor;
    else if (d.alvo === 'area') for (const m of e.equipe[plat] || []) if (m.area === d.area) m.ligado = Boolean(d.valor);
    out.push(d.id);
  }
  for (const d of decisoes.filter((x) => x.tipo === 'autonomia').sort((a, b) => a.em - b.em)) {
    e.autonomia = d.valor;
    out.push(d.id);
  }
  for (const d of decisoes.filter((x) => x.tipo === 'conhecimento').sort((a, b) => a.em - b.em)) {
    const novo = normalizarConhecimento(d.valor);
    if (novo.em > (e.conhecimento?.em || 0)) e.conhecimento = { ...novo, placar: e.conhecimento?.placar || {} }; // o placar da prática é do turno
    out.push(d.id);
  }
  for (const d of decisoes.filter((x) => x.tipo === 'sugestao')) {
    const x = (e.sugestoes[plat] || []).find((y) => y.id === d.ideia && !y.decidida);
    if (!x) continue;
    x.decidida = d.ok ? 'aplicada' : 'ignorada';
    const t = (e.andares[plat] || []).find((a) => a.id === x.agente);
    if (d.ok && t) t.cfg[x.campo] = x.valor;
    out.push(d.id);
  }
  for (const d of decisoes.filter((x) => !x.tipo || x.tipo === 'ideia')) {
    const i = (e.ideias[plat] || []).find((x) => x.id === d.ideia && x.status === 'pendente');
    if (!i) {
      out.push(d.ideia); // expirou ou já foi decidida: a decisão é consumida
      continue;
    }
    if (d.ok) {
      const t = (e.andares[plat] || []).find((x) => x.id === i.traderId);
      const snap = ctx.snaps.get(`${i.symbol}|${i.tf}`);
      if (!t || !snap) continue;
      i.pareceres.push('Head: aprovado.');
      executarIdeia(i, t, snap.candles.at(-1).c, ctx.now, ctx.contratoDe(i.symbol));
    } else {
      Object.assign(i, { status: 'reprovada', motivoFinal: 'O Head não aprovou.' });
      e.sombras[plat].push({ ...i, vetadoPor: 'head' });
    }
    out.push(i.id);
  }
  return out;
}
