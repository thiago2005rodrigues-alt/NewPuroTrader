// Configuração do admin, aplicada por cima das preferências do usuário.
import { normalizeLayout, DEFAULT_LAYOUT } from '../comum/prefs.js';
import { $ } from '../comum/util.js';
import { state, store, chart, narrator } from './estado.js';

const PUB_DEFAULT = { dashboard: null, motores: {} };

export function applyPublicConfig(pub) {
  state.pub = pub && pub.dashboard ? pub : PUB_DEFAULT;
  const d = state.pub.dashboard;
  if (!d) return;
  const plats = state.cfg.plataformas
    .filter((p) => d.plataformas?.[p.id] !== false)
    .map((p) => ({ ...p, ativos: p.ativos.filter((a) => !(d.ativosOcultos || []).includes(a.symbol)) }))
    .filter((p) => p.ativos.length);
  if (plats.length) state.cfg.plataformas = plats;
  // sem layout salvo, vale a ordem padrão definida pelo admin
  if (!store.getItem('npt-layout') && Array.isArray(d.ordemPadrao))
    state.layout = normalizeLayout({ ...DEFAULT_LAYOUT, order: d.ordemPadrao });
  chart.layers = { medias: d.camadas?.medias !== false, zonas: d.camadas?.zonas !== false, rsi: d.camadas?.rsi !== false };
  if (d.camadas?.narracao === false || motorOff('voz')) {
    narrator.on = false;
    $('voiceBtn').hidden = true;
  }
}

export const motorOff = (id) => state.pub?.motores?.[id]?.ativo === false;

// Bloco liberado pelo admin? (o usuário só escolhe entre os liberados)
export function blockAllowed(id) {
  const d = state.pub?.dashboard;
  if (d && d.blocos?.[id] === false) return false;
  if (id === 'leitura' && motorOff('analise')) return false;
  if (id === 'calculadora' && motorOff('risco')) return false;
  if ((id === 'carrosseis' || id === 'termometro') && motorOff('noticias')) return false;
  if (id === 'termometro' && d?.camadas?.termometro === false) return false;
  return true;
}
