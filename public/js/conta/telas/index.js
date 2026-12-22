// Redesenha a tela aberta (Conta, Projeções, Bot, Cérebro ou Diário).
import { app, dados } from '../estado.js';
import { renderBot } from './bot.js';
import { renderCerebro } from './cerebro.js';
import { renderConta } from './conta.js';
import { renderMetas } from './metas.js';
import { renderProjecoes } from './projecoes.js';
import { renderMini } from './resumo.js';

// ---------- telas ----------
export function renderAll() {
  if (!app || !dados.demo) return;
  renderMini();
  const v = app.state.view;
  if (v === 'conta') renderConta();
  if (v === 'projecoes') renderProjecoes();
  if (v === 'bot') renderBot();
  if (v === 'cerebro') renderCerebro();
  if (v === 'diario' || v === 'conta') renderMetas();
}
