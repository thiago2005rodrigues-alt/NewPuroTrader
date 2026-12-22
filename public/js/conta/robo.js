// Bot automático (só conta demo): a cada vela fechada decide se entra e registra o porquê. As regras ficam em bot.js.
import { decide } from './bot.js';
import { app, conta, dados, agoraHHMM, hojeInicioMs, save } from './estado.js';
import { operarCenario } from './operar.js';

export function runBot() {
  const st = app.state;
  const acc = conta();
  const r = decide({
    analysis: st.snap.analysis,
    conta: acc,
    cfg: dados.bot.cfg,
    symbol: st.symbol,
    agora: agoraHHMM(),
    hojeInicioMs: hojeInicioMs(),
    mercadoAberto: st.snap.status?.mercado?.aberto !== false,
  });
  const log = (texto, entrou) => {
    dados.bot.log.unshift({ t: Date.now(), symbol: st.symbol, tf: st.tf, texto, entrou });
    dados.bot.log = dados.bot.log.slice(0, 200);
    save('bot');
  };
  if (r.entrar) {
    try {
      operarCenario(r.cenario, { origem: 'bot', riscoPct: r.riscoPct });
      log(`Entrou: ${r.motivo}`, true);
    } catch (e) {
      log(`Não entrou: ${e.message}`, false);
    }
  } else if (r.motivo !== dados.lastBotMotivo) log(`Não entrou: ${r.motivo}`, false);
  dados.lastBotMotivo = r.motivo;
}
