// Resumo falado: sai quando uma vela fechada muda a leitura ou quando uma sessão abre ou fecha.
import { velaImportante, resumoHermes, mudancasSessao } from '../comum/explica.js';
import { addMsg } from './chat.js';
import { motorOff } from './config-admin.js';
import { state, plat, timeFmt, asset, decimals } from './estado.js';

const NOME_SESSAO = { asia: 'Ásia', londres: 'Londres', novayork: 'Nova York', b3futuros: 'B3', b3acoes: 'B3 ações' };

export function sessoesAbertas() {
  return (state.snap?.status?.mercado?.sessions || [])
    .filter((x) => x.ativa && plat().sessoes.includes(x.id))
    .map((x) => NOME_SESSAO[x.id] || x.nome);
}

export function hermes({ evento = null } = {}) {
  const s = state.snap;
  const a = s?.analysis;
  if (!state.power || !a?.pronto || motorOff('voz') || state.replayOn) return;
  const vela = s.candles.at(-2)?.t;
  const importante = evento || state.hermesVela == null || (vela !== state.hermesVela && velaImportante(state.hermesPrev, a));
  if (vela !== state.hermesVela) {
    state.hermesPrev = a;
    state.hermesVela = vela;
  }
  if (!importante) return;
  const texto = resumoHermes({
    evento,
    hora: timeFmt.format(new Date()).replace(':', 'h'),
    sessoes: sessoesAbertas(),
    nome: asset().curto,
    analise: a,
    decimals: decimals(),
  });
  if (!texto || texto === state.lastHermesTexto) return;
  state.lastHermesTexto = texto;
  addMsg(texto, 'ia', Date.now(), true, true);
}

// sessões que abrem ou fecham viram um resumo (conferido a cada status e a cada minuto)
export function checkSessoes() {
  const agora = sessoesAbertas();
  if (state.sessoesAntes) {
    const mud = mudancasSessao(state.sessoesAntes, agora);
    if (mud.length) hermes({ evento: mud.join('. ') });
  }
  state.sessoesAntes = agora;
}
