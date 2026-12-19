---
name: tdd-trading
description: "Ciclo teste primeiro para regras de análise, risco e notícias do newpurotrader, usando o runner nativo do Node. Inspirada nos skills de TDD de mattpocock/skills. Use ao criar ou mudar qualquer regra do motor."
---

# TDD para regras de trading

1. Vermelho: escreva em `test/engine.test.js` um caso pequeno com velas montadas à mão (`mk(o,h,l,c)`) ou manchete real, e o resultado esperado.
2. Rode `npm test` e veja falhar pelo motivo certo.
3. Verde: implemente o mínimo em `server/engine` ou `server/news`.
4. Refatore sem mudar comportamento; `npm test` de novo.
5. Teste também o caso que NÃO deve disparar (ex.: pavio fora de zona não é martelo válido).
6. Bug encontrado no gráfico real: primeiro reproduza em teste, depois corrija.
