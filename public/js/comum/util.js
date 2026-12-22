// Funções pequenas usadas por todas as páginas do site. Nada aqui guarda estado.
export const BRT = 'America/Sao_Paulo';
export const LADO = { compra: 'Compra', venda: 'Venda', aguardar: 'Aguardar' };

export const $ = (id) => document.getElementById(id);

// escapa texto antes de colocar em innerHTML
export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : null);

// data e hora curtas em Brasília, a partir de segundos (o tempo das velas)
export const quando = (t) =>
  t
    ? new Intl.DateTimeFormat('pt-BR', { timeZone: BRT, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(
        new Date(t * 1000),
      )
    : '—';
