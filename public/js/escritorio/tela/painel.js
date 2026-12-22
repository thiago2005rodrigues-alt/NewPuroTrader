// Ficha de um trader ou membro da equipe: curta, com os detalhes em blocos recolhidos.
import { $, esc } from '../../comum/util.js';
import { statsAgente, BANCADAS } from '../agentes.js';
import { humorNovo, descansando, minutosDescanso, FUNCOES, AREAS, SKILLS, cerebroNovo, graduacao } from '../equipe.js';
import { hhmm, equipeDoAndar, estado, tradersDoAndar, opts, fmtMoeda, platCfg } from '../estado.js';
import { grafico } from './grafico.js';
import { render } from './index.js';

function renderHumor(a) {
  const now = Date.now();
  const h = a.humor || humorNovo();
  $('pDopa').textContent = `${Math.round(h.dopamina)}%`;
  $('pDopaBar').style.width = `${Math.round(h.dopamina)}%`;
  $('pNivel').textContent = String(h.nivel);
  $('pXp').textContent = String(h.xp);
  $('pDescanso').textContent = descansando(a, now)
    ? `☕ ${minutosDescanso(a, now)} min · ${h.motivo || ''}`
    : h.filaMin
      ? `${h.filaMin} min de descanso na fila`
      : '';
}

function renderPainelEquipe(m) {
  const f = FUNCOES[m.funcao];
  $('pBancada').textContent = AREAS[m.area].nome;
  $('pNome').textContent = `${m.nome} · ${f.cargo}`;
  $('pSub').textContent = `${descansando(m, Date.now()) ? 'No descanso' : 'Trabalhando'} · função ${f.sigla}`;
  $('pFuncao').hidden = false;
  $('pSkill').textContent = f.skill;
  $('pEntradas').textContent = f.entradas.join(', ');
  $('pSaidas').textContent = f.saidas.join(', ');
  $('pKpi').textContent = f.kpi;
  $('pInsp').textContent = f.inspiracao;
  renderHumor(m);
  $('pCerebroBox').hidden = true;
  $('pGradBox').hidden = true;
  $('pSkillsBox').hidden = false;
  $('pSkills').innerHTML = (SKILLS[m.funcao] || []).map((k) => `<code>${esc(k)}</code>`).join('');
  $('pKpis').hidden = true;
  $('pGraficoBloco').hidden = true;
  $('pPersonalizar').hidden = true;
  $('pDecisao').textContent = m.ultimaAcao
    ? `Última ação (${hhmm(m.ultimaAcao.t)}): ${m.ultimaAcao.texto}`
    : 'Aguardando o próximo ciclo do comitê.';
  $('pSobre').textContent =
    'Esta função não opera conta própria: ela analisa, aprova, veta, confere e sugere. Quem executa são os traders, sempre na conta demo. Recompensa: descanso quando o trabalho dela vira resultado dentro do plano.';
  $('pLog').innerHTML =
    (m.log || [])
      .slice(-10)
      .reverse()
      .map((l) => `<li><time>${hhmm(l.t)}</time>${esc(l.texto)}</li>`)
      .join('') || '<li>Nenhuma ação ainda.</li>';
}

export function renderPainel() {
  const eqm = equipeDoAndar().find((x) => x.id === estado.aberto);
  if (eqm) return renderPainelEquipe(eqm);
  const a = tradersDoAndar().find((x) => x.id === estado.aberto);
  if (!a) return fecharPainel();
  $('pFuncao').hidden = true;
  $('pKpis').hidden = false;
  $('pGraficoBloco').hidden = false;
  $('pSkillsBox').hidden = a.fonte === 'mt5';
  $('pSkills').innerHTML = SKILLS.trader.map((k) => `<code>${esc(k)}</code>`).join('');
  $('pCerebroBox').hidden = a.fonte === 'mt5';
  $('pGradBox').hidden = a.fonte === 'mt5';
  if (a.fonte !== 'mt5') {
    renderHumor(a);
    const c = a.cerebro || cerebroNovo();
    $('pAprender').checked = c.aprender !== false;
    $('pAprender').disabled = estado.modo24h;
    const nCtx = Object.keys(c.ctx).length;
    $('pCerebroTxt').textContent =
      `${nCtx} contextos medidos (sessão + viés + força). ${c.evitar.length ? `Evita: ${c.evitar.map((x) => x.replace(/\|/g, ', ')).join('; ')}. ` : ''}${c.preferir.length ? `Prefere: ${c.preferir.map((x) => x.replace(/\|/g, ', ')).join('; ')}. ` : ''}Ajusta sozinho só depois de 20 operações no mesmo contexto e só na demo.`;
    $('pLicoes').innerHTML =
      c.licoes
        .slice(-6)
        .reverse()
        .map((l) => `<li><time>${hhmm(l.t)}</time>${esc(l.texto)}${l.ajuste ? ` <b>${esc(l.ajuste)}</b>` : ''}</li>`)
        .join('') || '<li>Nenhuma lição ainda: ela vem depois da primeira operação fechada.</li>';
    const g = graduacao(a);
    $('pGradTxt').innerHTML = `<b class="${g.apto ? 'up' : ''}">${g.apto ? 'Apto' : 'Ainda não apto'}</b>. ${esc(g.resumo)}`;
    $('pGrad').innerHTML = g.itens
      .map(
        (i) =>
          `<li class="${i.ok ? 'ok' : ''}"><span class="ic">${i.ok ? '✓' : '○'}</span><span>${esc(i.nome)} <span class="muted">(${esc(i.meta)})</span></span><span class="v">${i.valor ?? '—'}</span>${i.prog != null ? `<span class="pb"><i style="width:${Math.round(i.prog * 100)}%"></i></span>` : ''}</li>`,
      )
      .join('');
  }
  const s = statsAgente(a, opts());
  const b = BANCADAS[a.bancada];
  const m = s.moeda;
  $('pBancada').textContent = `Bancada ${b.nome}`;
  $('pNome').textContent = `${a.numero} ${a.nome}`;
  $('pSub').textContent =
    a.fonte === 'mt5'
      ? `Conta MT5 ${a.real ? 'REAL' : 'demo'} (somente leitura) · ${s.status === 'operando' ? 'Em operação' : 'Sem posição aberta'}${s.desatualizado ? ' · relatório atrasado' : ''}`
      : `Conta demo · ${a.symbol} ${a.tf} · ${a.ligado === false ? 'Desligado' : s.status === 'operando' ? 'Em operação' : 'Em descanso'}`;
  const put = (id, v, sinal = true) => {
    $(id).textContent = fmtMoeda(v, m, sinal);
    $(id).className = `num ${v > 0 ? 'up' : v < 0 ? 'down' : ''}`;
  };
  $('pEquity').textContent = fmtMoeda(s.equity, m);
  put('pHoje', s.fechadoHoje);
  put('pSemana', s.semana);
  put('pTotal', s.total);
  $('pDecisao').textContent =
    a.fonte === 'mt5'
      ? 'Esta conta é operada pelo seu MT5. O site só mostra o que o EA de relatório envia.'
      : a.ultimaDecisao
        ? `Última decisão (${hhmm(a.ultimaDecisao.t)}): ${a.ultimaDecisao.entrou ? 'entrou. ' : 'ficou de fora. '}${a.ultimaDecisao.motivo}`
        : 'Aguardando a próxima vela fechada para decidir.';
  $('pPersonalizar').hidden = a.fonte === 'mt5';
  $('pRealizado').textContent = fmtMoeda(s.fechadoHoje, m);
  $('pRealizado').classList.toggle('down', s.fechadoHoje < 0);
  $('pLanc').textContent = `${s.lancamentosHoje} lançamento${s.lancamentosHoje === 1 ? '' : 's'}`;
  grafico($('pGrafico'), estado.abaP === 'drawdown' ? s.ddSerie : s.curva, { modo: estado.abaP, moeda: m });
  $('pMaior').textContent = fmtMoeda(s.maior, m);
  $('pMenor').textContent = fmtMoeda(s.menor, m);
  $('pDD').textContent = fmtMoeda(s.ddMax, m);
  $('pSobre').textContent =
    a.fonte === 'mt5'
      ? 'Números enviados pelo EA NewPuroTrader_Relatorio rodando no seu MetaTrader 5. Ele só lê o histórico e manda para o site: não abre, não fecha e não altera ordens.'
      : `Conta demo simulada pelo newpurotrader. Estilo ${b.nome.toLowerCase()}: ${b.desc} Entra só no cenário favorecido com força mínima ${a.cfg.pontuacaoMin}, alvo de pelo menos ${String(a.cfg.rrMin).replace('.', ',')} vez o risco e ${String(a.cfg.riscoPct).replace('.', ',')}% do saldo por operação. Acerto até agora: ${s.acerto == null ? 'sem operações' : `${Math.round(s.acerto * 100)}% em ${s.operacoes}`}. Resultado passado não garante resultado futuro.`;
  $('pLog').innerHTML =
    (a.log || [])
      .slice(-8)
      .reverse()
      .map((l) => `<li><time>${hhmm(l.t)}</time>${esc(l.texto)}</li>`)
      .join('') || '<li>Nenhum movimento ainda.</li>';
  // formulário (só preenche quando não está sendo editado)
  const f = $('pForm');
  if (a.fonte !== 'mt5' && !f.contains(document.activeElement)) {
    f.nome.value = a.nome;
    f.numero.value = a.numero;
    f.cor.value = a.cor;
    f.bancada.value = a.bancada;
    f.symbol.innerHTML = platCfg()
      .ativos.filter((x) => x.contrato)
      .map((x) => `<option value="${esc(x.symbol)}">${esc(x.symbol)} · ${esc(x.curto || x.nome)}</option>`)
      .join('');
    f.symbol.value = a.symbol;
    f.tf.innerHTML = estado.cfg.timeframes.map((t) => `<option>${t}</option>`).join('');
    f.tf.value = a.tf;
    f.ligado.checked = a.ligado !== false;
  }
}

export function abrirPainel(id, { personalizar = false } = {}) {
  estado.aberto = id;
  $('painel').hidden = false;
  $('pPersonalizar').open = personalizar;
  renderPainel();
  render();
  (personalizar ? $('pForm').nome : $('painel')).focus();
  estado.cena?.focar(id);
}

export function fecharPainel() {
  const id = estado.aberto;
  estado.aberto = null;
  $('painel').hidden = true;
  estado.cena?.resetar();
  render();
  const item = document.querySelector(`[data-ag="${CSS.escape(id || '')}"]`);
  (item?.offsetParent ? item : $('btnMais')).focus();
}
