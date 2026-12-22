// Cliques, formulários e teclas do Escritório.
import { ligarMenu } from '../comum/menu-contexto.js';
import { $ } from '../comum/util.js';
import { createAgente } from './agentes.js';
import { cerebroNovo } from './equipe.js';
import { estado, moedaDe } from './estado.js';
import { salvar } from './guardar.js';
import { ciclo } from './motor.js';
import { PREDIO } from './predio.js';
import { contratar, demitir, mudarAutonomia, zerarConta } from './tela/acoes.js';
import { trocarAndar } from './tela/andares.js';
import { decidirIdeia, decidirFala, decidirSugestao } from './tela/caixa.js';
import { abrirComputador, ligarComputador } from './tela/computador.js';
import { ligarEstudo } from './tela/estudo.js';
import { render } from './tela/index.js';
import { abrirMais, menuDaPagina } from './tela/menus.js';
import { abrirModal, fecharModal } from './tela/modal.js';
import { renderMural, abrirMural, fecharMural } from './tela/mural.js';
import { fecharPainel, renderPainel } from './tela/painel.js';
import { abrirEquipe, irParaPiso, ligarTudo, ligarMercado, ligarArea } from './tela/predio.js';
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
  $('escLista').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ag]');
    if (b) abrirComputador(b.dataset.ag);
  });
  $('pFechar').onclick = fecharPainel;
  $('pComputador').onclick = () => abrirComputador(estado.aberto);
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
  // com o prédio na tela, os andares são as placas; dentro de um andar, são os botões do elevador
  $('pular').onclick = (e) => {
    e.preventDefault();
    ($('predio').hidden ? document.querySelector('.esc-tag-andar') : $('predioLista').querySelector('button')).focus();
  };
  $('btnMais').onclick = abrirMais;
  $('btnPredio').onclick = () => irParaPiso(PREDIO);
  $('equipeFechar').onclick = () => {
    abrirEquipe(false);
    $('btnMais').focus();
  };
  ligarMenu(document.body, menuDaPagina);
  ligarComputador();
  ligarEstudo();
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
  document.querySelectorAll('input[name="autonomia"]').forEach((r) => r.addEventListener('change', () => mudarAutonomia(r.value)));
  $('radarForm').addEventListener('submit', (e) => {
    e.preventDefault();
    verEstudo(e.target.pessoa.value, e.target.symbol.value);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return; // a janela do computador fecha sozinha
    if (!$('caixa').hidden) fecharModal('caixa');
    else if (!$('radar').hidden) fecharModal('radar');
    else if (!$('mural').hidden) fecharMural();
    else if (estado.aberto) fecharPainel();
    else if (!$('equipe').hidden) $('equipeFechar').click();
    else if (estado.piso !== PREDIO) irParaPiso(PREDIO);
  });
  $('zMais').onclick = () => estado.cena?.zoomMais();
  $('zMenos').onclick = () => estado.cena?.zoomMenos();
  $('zReset').onclick = () => estado.cena?.resetar();
  $('btnNovo').onclick = contratar;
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
    toast('Ficha atualizada.');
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
  const daFicha = () => (estado.andares[estado.plat] || []).find((x) => x.id === estado.aberto);
  $('pZerar').onclick = () => zerarConta(daFicha());
  $('pDemitir').onclick = () => demitir(daFicha());
}
