// Porta de entrada da conta demo: tudo o que o site, a Mesa e o parecer usam sai daqui.
// Tudo é simulação: nenhuma ordem vai para corretora.
export { initTrading } from './inicio.js';
export { onAnalysis, onTick } from './acompanhar.js';
export { operarCenario, registrarParecer, testarPlano } from './operar.js';
export { previaOrdem, enviarOrdem, moverLinha, zeroAZero, cancelarOrdem, fecharPos } from './boleta.js';
export { mesaDados, resultadoPos, pareceres, resumoModulos, allTrades } from './consultas.js';
export { renderAll } from './telas/index.js';
export { renderMetas, metasAtuais, avisosDisciplina } from './telas/metas.js';
