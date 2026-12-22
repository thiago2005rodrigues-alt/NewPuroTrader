// Liga os balões ⓘ a cada bloco e junta os números que eles mostram.
import { initInfo, addInfo } from '../comum/baloes.js';
import { $ } from '../comum/util.js';
import { resumoParecer } from '../ferramentas/desenho.js';
import { state, asset, plat, decimals, narrator } from './estado.js';
import { tradingMod, allTrades, mesaMod } from './modulos.js';
import { blockEl } from './navegacao.js';
import { sessoesAbertas } from './resumo-falado.js';

const INFO_BLOCOS = {
  sessoes: 'Sessões de mercado',
  grafico: 'Gráfico',
  leitura: 'Leitura agora',
  chat: 'Ao vivo',
  carrosseis: 'Notícias',
  termometro: 'Termômetro do noticiário',
  calculadora: 'Calculadora de lote',
  conta: 'Conta demo',
};

const INFO_TELAS = { projecoes: 'Projeções', conta: 'Conta demo', bot: 'Bot', cerebro: 'Cérebro', diario: 'Diário' };

function infoData() {
  const s = state.snap;
  const a = s?.analysis;
  const cs = s?.candles;
  const at = asset();
  const mods = tradingMod?.resumoModulos?.() || {};
  const ativas = (a?.confluencia?.fatores || []).filter((f) => f.regra).length;
  return {
    symbol: state.symbol,
    nome: at?.curto,
    tf: state.tf,
    moeda: plat()?.moeda,
    decimals: decimals(),
    preco: cs?.at(-1)?.c ?? null,
    variacaoPct: cs?.length > 1 ? ((cs.at(-1).c - cs.at(-2).c) / cs.at(-2).c) * 100 : null,
    simulado: s?.status?.simulado,
    fonte: s?.status?.fonteNome,
    atrasoMin: s?.status?.atrasoMin,
    analise: a,
    mercado: s?.status?.mercado ? { sessoes: sessoesAbertas(), observacao: s.status.mercado.observacao } : null,
    termometro: state.news?.termometro || null,
    noticias: state.news ? { recentes: state.news.recentes, contexto: state.news.contexto } : null,
    narracao: narrator.on,
    vozPremium: narrator.premium && narrator.lastRemote === 'elevenlabs',
    calc: state.calcResumo || null,
    favs: document.querySelectorAll('#favBar .fav-chip').length,
    regras: ativas || a?.regras?.observacoes?.length ? { ativas, obs: a?.regras?.observacoes?.length || 0 } : null,
    diario: tradingMod ? allTrades().length : 0,
    parecer: resumoParecer(),
    boleta: mesaMod?.resumoMesa() || null,
    semaforo: mesaMod?.semaforoAtual() || null,
    ...mods,
  };
}

export function setupInfo() {
  initInfo(infoData);
  for (const [id, nome] of Object.entries(INFO_BLOCOS)) {
    const el = blockEl(id);
    const host = id === 'grafico' ? el.querySelector('.stage-icons') : el.querySelector('.block-head') || el;
    addInfo(host, id === 'chat' ? 'chat' : id, nome);
  }
  addInfo(document.querySelector('.price-row'), 'preco', 'Preço');
  addInfo(document.querySelector('.bias-top'), 'vies', 'Viés e força do sinal');
  addInfo($('scenariosHead'), 'cenarios', 'Cenários');
  addInfo(document.querySelector('.quickbar'), 'operar', 'Operar agora');
  for (const [id, nome] of Object.entries(INFO_TELAS)) addInfo(document.querySelector(`[data-view="${id}"] .vhead`), id, nome);
  addInfo($('parecerCard'), 'parecer', 'Parecer da sua análise');
  addInfo($('boleta').querySelector('.block-head'), 'boleta', 'Boleta');
  addInfo($('botPanel').querySelector('.block-head'), 'painelbot', 'Painel do bot');
}
