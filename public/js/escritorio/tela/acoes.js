// O que o Head pode fazer com a equipe: contratar, demitir, ligar, zerar a conta e dar mais ou menos autonomia.
import { api } from '../../comum/api.js';
import { $ } from '../../comum/util.js';
import { MAX_AGENTES, createAgente } from '../agentes.js';
import { AUTONOMIAS, cerebroNovo, humorNovo } from '../equipe.js';
import { estado, moedaDe, platCfg, store } from '../estado.js';
import { salvar } from '../guardar.js';
import { renderAndares } from './andares.js';
import { render } from './index.js';
import { abrirPainel, fecharPainel } from './painel.js';
import { toast } from './util.js';

// no turno 24 h quem manda na equipe é o servidor: a página só mostra
function noServidor() {
  if (estado.modo24h) toast('No turno 24 h a equipe é definida no servidor. Desligue o turno para mudar pelo navegador.');
  return estado.modo24h;
}

export function contratar() {
  if (noServidor()) return;
  const lista = estado.andares[estado.plat];
  if (lista.length >= MAX_AGENTES) return toast(`Limite de ${MAX_AGENTES} traders por mercado.`);
  const at = platCfg().ativos.find((x) => x.contrato);
  const numero = Math.max(0, ...lista.map((a) => a.numero)) + 1;
  const ag = createAgente(
    { numero, nome: `Trader ${numero}`, bancada: 'daytraders', symbol: at.symbol, tf: 'M15' },
    { plataforma: estado.plat, moeda: moedaDe() },
  );
  Object.assign(ag, { humor: humorNovo(), cerebro: cerebroNovo() });
  lista.push(ag);
  salvar();
  renderAndares();
  abrirPainel(ag.id, { personalizar: true });
  toast(`Trader ${numero} contratado. Escolha o ativo e o estilo.`);
}

export function demitir(a) {
  if (noServidor() || !a || !confirm(`Demitir ${a.nome}? A conta demo e o histórico somem do escritório.`)) return;
  estado.andares[estado.plat] = estado.andares[estado.plat].filter((x) => x.id !== a.id);
  salvar();
  if (estado.aberto === a.id) fecharPainel();
  renderAndares();
  render();
}

export function zerarConta(a) {
  if (noServidor() || !a || !confirm(`Zerar a conta demo de ${a.nome}? O histórico será apagado.`)) return;
  a.conta = createAgente(a, { plataforma: estado.plat, moeda: moedaDe() }).conta;
  a.log = [];
  salvar();
  render();
}

export function ligarAgente(a, valor) {
  if (noServidor()) return;
  a.ligado = valor;
  salvar();
  render();
  toast(valor ? `${a.nome} volta a operar na demo.` : `${a.nome} não abre operação nova. O que está aberto continua com stop e alvo.`);
}

export async function mudarAutonomia(valor) {
  estado.autonomia = valor;
  store.setItem('npt-esc-autonomia', valor);
  document.querySelectorAll('input[name="autonomia"]').forEach((r) => (r.checked = r.value === valor));
  $('autonomiaTexto').textContent = AUTONOMIAS[valor];
  toast(AUTONOMIAS[valor]);
  render();
  if (!estado.modo24h) return salvar();
  const r = await api('/api/escritorio/head', { method: 'POST', body: { tipo: 'autonomia', plat: estado.plat, valor } });
  if (!r.ok) toast(r.data.erro || 'Não foi possível enviar a autonomia.');
}
