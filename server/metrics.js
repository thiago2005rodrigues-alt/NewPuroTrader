// Saúde dos motores: último sucesso, último erro e contagem de chamadas por fonte (memória da instância).
// Mensagens passam por redact antes de chegar aqui; nada de chave ou URL com token.
const m = new Map();

export function record(fonte, ok, detalhe = '') {
  const x = m.get(fonte) || { fonte, chamadas: 0, erros: 0, ultimoSucesso: null, ultimoErro: null, ultimoErroEm: null, limite429: 0 };
  x.chamadas++;
  if (ok) x.ultimoSucesso = new Date().toISOString();
  else {
    x.erros++;
    x.ultimoErro = String(detalhe).slice(0, 300);
    x.ultimoErroEm = new Date().toISOString();
    if (/429/.test(detalhe)) x.limite429++;
  }
  m.set(fonte, x);
}

export function snapshotMetrics() {
  return Object.fromEntries([...m.entries()].map(([k, v]) => [k, { ...v }]));
}

export const _resetMetrics = () => m.clear();
