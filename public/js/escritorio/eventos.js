// Cliques, formulários e teclas do Escritório.
import { api } from '../comum/api.js';
import { $ } from '../comum/util.js';
import { MAX_AGENTES, createAgente } from './agentes.js';
import { AUTONOMIAS, humorNovo, cerebroNovo } from './equipe.js';
import { estado, store, platCfg, moedaDe } from './estado.js';
import { salvar } from './guardar.js';
import { ciclo } from './motor.js';
import { trocarAndar, renderAndares } from './tela/andares.js';
import { decidirIdeia, decidirFala, decidirSugestao } from './tela/caixa.js';
import { render } from './tela/index.js';
import { abrirModal, fecharModal } from './tela/modal.js';
import { renderMural, abrirMural, fecharMural } from './tela/mural.js';
import { abrirPainel, fecharPainel, renderPainel } from './tela/painel.js';
import { irParaPiso, ligarTudo, ligarMercado, ligarArea } from './tela/predio.js';
import { verEstudo } from './tela/radar.js';
import { toast } from './tela/util.js';

// ---------- eventos ----------
export function ligarEventos() {
  $('andares').addEventListener('click', (e) => {
    const b = e.target.closest('[data-andar]');
    if (b) trocarAndar(b.dataset.andar);
  });
  $('predioLista').addEventListener('click', (e) => {
    const b = e.target.closest('[data-piso]');
    if (b) irParaPiso(b.dataset.piso);
  });
  $('recTudo').addEventListener('change', (e) => ligarTudo(e.target.checked));
  $('recepcao').addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.mercado) ligarMercado(t.dataset.mercado, t.checked);
    else if (t.dataset.area) ligarArea(t.dataset.area, t.checked);
  });
  $('modoTotal').addEventListener('click', (e) => {
    const b = e.target.closest('[data-modo]');
    if (!b) return;
    estado.modo = b.dataset.modo;
    $('modoTotal')
      .querySelectorAll('button')
      .forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    render();
  });
  $('escLista').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ag]');
    if (b) abrirPainel(b.dataset.ag);
  });
  $('pFechar').onclick = fecharPainel;
  $('pVoltar').onclick = fecharPainel;
  for (const [aba, chave, fn] of [
    ['pAba', 'abaP', renderPainel],
    ['mAba', 'abaM', () => renderMural()],
  ]) {
    $(aba).addEventListener('click', (e) => {
      const b = e.target.closest('[data-aba]');
      if (!b) return;
      estado[chave] = b.dataset.aba;
      $(aba)
        .querySelectorAll('button')
        .forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      fn();
    });
  }
  $('cardHoje').onclick = abrirMural;
  $('muralFechar').onclick = fecharMural;
  $('mural').addEventListener('click', (e) => e.target === $('mural') && fecharMural());
  $('btnHead').onclick = () => abrirModal('caixa');
  $('btnRadar').onclick = () => abrirModal('radar');
  document.querySelectorAll('[data-fechar]').forEach((b) => (b.onclick = () => fecharModal(b.dataset.fechar)));
  for (const id of ['caixa', 'radar']) $(id).addEventListener('click', (e) => e.target === $(id) && fecharModal(id));
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ideia],[data-fala],[data-sug]');
    if (!b) return;
    const ok = b.dataset.ok === '1';
    if (b.dataset.ideia) decidirIdeia(b.dataset.ideia, ok);
    else if (b.dataset.fala) decidirFala(b.dataset.fala, ok);
    else decidirSugestao(b.dataset.sug, ok);
  });
  document.querySelectorAll('input[name="autonomia"]').forEach((r) =>
    r.addEventListener('change', () => {
      estado.autonomia = r.value;
      store.setItem('npt-esc-autonomia', r.value);
      if (estado.modo24h)
        api('/api/escritorio/head', { method: 'POST', body: { tipo: 'autonomia', plat: estado.plat, valor: r.value } }).then(
          (x) => !x.ok && toast(x.data.erro || 'Não foi possível enviar a autonomia.'),
        );
      $('autonomiaTexto').textContent = AUTONOMIAS[r.value];
      toast(AUTONOMIAS[r.value]);
    }),
  );
  $('radarForm').addEventListener('submit', (e) => {
    e.preventDefault();
    verEstudo(e.target.pessoa.value, e.target.symbol.value);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!$('caixa').hidden) fecharModal('caixa');
    else if (!$('radar').hidden) fecharModal('radar');
    else if (!$('mural').hidden) fecharMural();
    else if (estado.aberto) fecharPainel();
  });
  $('zMais').onclick = () => estado.cena?.zoomMais();
  $('zMenos').onclick = () => estado.cena?.zoomMenos();
  $('zReset').onclick = () => estado.cena?.resetar();
  $('btnMusica').onclick = () => $('btnMusica').setAttribute('aria-pressed', String(estado.som.musica(!estado.som.tocando())));
  $('btnSom').onclick = () => $('btnSom').setAttribute('aria-pressed', String(estado.som.efeitos(!estado.som.efeitosLigados())));
  $('btnFoto').onclick = () => {
    if (!estado.cena) return;
    const a = document.createElement('a');
    a.href = estado.cena.pngDataUrl();
    a.download = `escritorio-newpurotrader-${estado.plat}.png`;
    a.click();
  };
  $('btnNovo').onclick = () => {
    if (estado.modo24h) return toast('No turno 24 h a equipe é definida no servidor. Desligue o turno para contratar pelo navegador.');
    const lista = estado.andares[estado.plat];
    if (lista.length >= MAX_AGENTES) return toast(`Limite de ${MAX_AGENTES} agentes por andar.`);
    const at = platCfg().ativos.find((x) => x.contrato);
    const numero = Math.max(0, ...lista.map((a) => a.numero)) + 1;
    const ag = createAgente(
      { numero, nome: `Agente ${numero}`, bancada: 'daytraders', symbol: at.symbol, tf: 'M15' },
      { plataforma: estado.plat, moeda: moedaDe() },
    );
    Object.assign(ag, { humor: humorNovo(), cerebro: cerebroNovo() });
    lista.push(ag);
    salvar();
    renderAndares();
    abrirPainel(ag.id);
    $('pPersonalizar').open = true;
    toast(`Agente ${numero} contratado. Escolha o ativo e o estilo dele.`);
  };
  $('pForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const a = (estado.andares[estado.plat] || []).find((x) => x.id === estado.aberto);
    if (!a) return;
    const f = e.target;
    const mudouMercado = a.symbol !== f.symbol.value || a.tf !== f.tf.value;
    if (mudouMercado && a.conta.posicoes.length)
      return toast('Feche ou espere as posições abertas antes de trocar o ativo ou o tempo gráfico.');
    const novaBanc = f.bancada.value;
    Object.assign(a, {
      nome: f.nome.value.trim().slice(0, 24) || a.nome,
      numero: Math.max(1, Math.min(999, Math.round(+f.numero.value) || a.numero)),
      cor: f.cor.value,
      symbol: f.symbol.value,
      tf: f.tf.value,
      ligado: f.ligado.checked,
    });
    if (novaBanc !== a.bancada) {
      const novo = createAgente({ ...a, bancada: novaBanc, cfg: undefined }, { plataforma: estado.plat, moeda: moedaDe() });
      a.bancada = novaBanc;
      a.cfg = novo.cfg;
    }
    if (mudouMercado) {
      a.conta.ordens = [];
      a.ultimaVelaDecidida = null;
    }
    salvar();
    render();
    toast('Agente atualizado.');
    if (mudouMercado) ciclo();
  });
  $('pAprender').onchange = (e) => {
    const a = (estado.andares[estado.plat] || []).find((x) => x.id === estado.aberto);
    if (!a || estado.modo24h) return;
    a.cerebro = a.cerebro || cerebroNovo();
    a.cerebro.aprender = e.target.checked;
    salvar();
    toast(
      e.target.checked
        ? `${a.nome} volta a aprender sozinho na demo.`
        : `${a.nome} para de ajustar sozinho (o que já aprendeu fica guardado).`,
    );
  };
  $('pZerar').onclick = () => {
    const a = (estado.andares[estado.plat] || []).find((x) => x.id === estado.aberto);
    if (!a || !confirm(`Zerar a conta demo de ${a.nome}? O histórico dele será apagado.`)) return;
    a.conta = createAgente(a, { plataforma: estado.plat, moeda: moedaDe() }).conta;
    a.log = [];
    salvar();
    render();
  };
  $('pDemitir').onclick = () => {
    const lista = estado.andares[estado.plat];
    const a = lista.find((x) => x.id === estado.aberto);
    if (!a || !confirm(`Demitir ${a.nome}? A conta demo dele some do escritório.`)) return;
    estado.andares[estado.plat] = lista.filter((x) => x.id !== a.id);
    salvar();
    fecharPainel();
    renderAndares();
  };
}
