// Barra superior: tema, perfil e paleta de comandos (Ctrl+K).
import { $ } from '../comum/util.js';
import { switchTo } from './aovivo.js';
import { toast } from './avisos.js';
import { store, state, narrator } from './estado.js';
import { ensureMesa, setModule } from './modulos.js';
import { initPalette } from './paleta.js';

// ---------- tema escuro de alto contraste ----------
export function setupTema() {
  const on = store.getItem('npt-theme') === 'hc';
  document.body.classList.toggle('theme-hc', on);
  $('hcToggle').checked = on;
  $('hcToggle').onchange = (e) => setTema(e.target.checked);
}

function setTema(hc) {
  store.setItem('npt-theme', hc ? 'hc' : 'escuro');
  document.body.classList.toggle('theme-hc', hc);
  $('hcToggle').checked = hc;
  toast(hc ? 'Tema de alto contraste ligado.' : 'Tema escuro padrão.', 'info');
}

// ---------- perfil na barra ----------
export function setupProfile() {
  const b = $('profileBtn');
  const menu = $('profileMenu');
  const abrir = (open) => {
    menu.hidden = !open;
    b.setAttribute('aria-expanded', String(open));
  };
  b.onclick = (e) => {
    e.stopPropagation();
    abrir(menu.hidden);
  };
  document.addEventListener('pointerdown', (e) => !menu.hidden && !e.target.closest('.profile') && abrir(false));
  // abrir uma janela ou tela fecha o menu; ligar e desligar deixa ele aberto para ver o resultado
  menu.addEventListener('click', (e) => e.target.closest('a, #openNowBtn, #shortcutsBtn, #powerBtn') && abrir(false));
  menu.addEventListener('keydown', (e) => e.key === 'Escape' && (abrir(false), b.focus()));
}

// ---------- paleta de comandos (Ctrl+K) ----------
const TELAS = [
  ['mesa', 'Mesa de operação'],
  ['painel', 'Painel'],
  ['mercado', 'Mercado'],
  ['noticias', 'Notícias'],
  ['projecoes', 'Projeções'],
  ['conta', 'Conta demo'],
  ['bot', 'Bot'],
  ['cerebro', 'Cérebro'],
  ['diario', 'Diário'],
  ['relatorio', 'Relatório semanal (imprimir ou PDF)'],
  ['personalizar', 'Ajustes'],
];

export function setupPaleta() {
  initPalette(() => {
    const cmds = TELAS.map(([id, nome]) => ({
      titulo: `Ir para ${nome}`,
      grupo: 'Tela',
      palavras: id,
      acao: () => (location.hash = `#/${id}`),
    }));
    for (const p of state.cfg.plataformas)
      for (const a of p.ativos)
        cmds.push({
          titulo: `Trocar para ${a.symbol}`,
          grupo: `${p.nome} · ${a.curto}`,
          palavras: `${a.nome} ${a.curto} ativo`,
          acao: () =>
            (location.hash = `#/${state.view === 'mesa' || state.view === 'painel' || state.view === 'mercado' ? state.view : 'mesa'}?p=${p.id}&s=${encodeURIComponent(a.symbol)}`),
        });
    for (const tf of state.cfg.timeframes)
      cmds.push({ titulo: `Tempo gráfico ${tf}`, grupo: 'Gráfico', palavras: 'timeframe', acao: () => switchTo(state.symbol, tf) });
    cmds.push(
      {
        titulo: 'Comprar (boleta da Mesa)',
        grupo: 'Operar',
        palavras: 'compra buy b',
        acao: async () => {
          location.hash = '#/mesa';
          (await ensureMesa()).comprar();
        },
      },
      {
        titulo: 'Vender (boleta da Mesa)',
        grupo: 'Operar',
        palavras: 'venda sell s',
        acao: async () => {
          location.hash = '#/mesa';
          (await ensureMesa()).vender();
        },
      },
      {
        titulo: state.modules.bot ? 'Desligar o bot automático' : 'Ligar o bot automático',
        grupo: 'Bot (só demo)',
        palavras: 'robo automatico alternar',
        acao: () => {
          setModule('bot', !state.modules.bot);
          if (state.modules.bot && !state.modules.conta) setModule('conta', true);
          toast(state.modules.bot ? 'Bot automático ligado (só demo).' : 'Bot automático desligado.', 'info');
        },
      },
      {
        titulo: state.modules.conta ? 'Desligar a conta demo' : 'Ligar a conta demo',
        grupo: 'Conta demo',
        palavras: 'demo conta',
        acao: () => setModule('conta', !state.modules.conta),
      },
      {
        titulo: narrator.on ? 'Desligar a narração' : 'Ligar a narração',
        grupo: 'Voz',
        palavras: 'voz som falar',
        acao: () => $('voiceBtn').click(),
      },
      {
        titulo: document.body.classList.contains('theme-hc') ? 'Tema escuro padrão' : 'Tema de alto contraste',
        grupo: 'Aparência',
        palavras: 'tema contraste cor',
        acao: () => setTema(!document.body.classList.contains('theme-hc')),
      },
      { titulo: 'Atalhos de teclado', grupo: 'Ajuda', palavras: 'teclas ajuda', acao: () => $('shortcutsDlg').showModal() },
    );
    return cmds;
  });
  $('paletteBtn').onclick = () => initPalette.abrir?.();
}
