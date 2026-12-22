// Mural com a curva do andar.
import { $, esc } from '../../comum/util.js';
import { statsAndar } from '../agentes.js';
import { tradersDoAndar, opts, moedaDe, platCfg, fmtMoeda, estado } from '../estado.js';
import { grafico } from './grafico.js';

export function renderMural(st = statsAndar(tradersDoAndar(), opts())) {
  const m = moedaDe();
  $('muralTitulo').textContent = `${platCfg().nome} · fechados hoje`;
  $('mRealizado').textContent = fmtMoeda(st.fechadoHoje, m);
  $('mRealizado').classList.toggle('down', st.fechadoHoje < 0);
  $('mDetalhe').textContent =
    `Fechado: ${fmtMoeda(st.fechadoHoje, m, true)} · em aberto agora: ${fmtMoeda(st.aberto, m, true)} · semana: ${fmtMoeda(st.semana, m, true)}`;
  $('mLanc').textContent = `${st.lancamentosHoje} lançamentos`;
  grafico($('mGrafico'), estado.abaM === 'drawdown' ? st.ddSerie : st.curva, { modo: estado.abaM, moeda: m });
  $('mMaior').textContent = fmtMoeda(st.maior, m);
  $('mMenor').textContent = fmtMoeda(st.menor, m);
  $('mDD').textContent = fmtMoeda(st.ddMax, m);
  $('mTabela').innerHTML = tradersDoAndar()
    .map((a) => {
      const s = st.porAgente[a.id];
      const c = (v) => `<td class="${v > 0 ? 'up' : v < 0 ? 'down' : ''}">${fmtMoeda(v, s.moeda, true)}</td>`;
      return `<tr><td>${a.numero} · ${esc(a.nome)}</td><td>${a.fonte === 'mt5' ? 'MT5' : `${esc(a.symbol)} ${esc(a.tf)}`}</td>${c(s.fechadoHoje)}${c(s.semana)}<td>${s.acerto == null ? '—' : `${Math.round(s.acerto * 100)}% (${s.operacoes})`}</td></tr>`;
    })
    .join('');
}

export function abrirMural() {
  $('mural').hidden = false;
  renderMural();
  $('muralFechar').focus();
}

export function fecharMural() {
  $('mural').hidden = true;
  $('cardHoje').focus();
}
