---
name: integracao-dados
description: "Como ligar o newpurotrader às fontes de preço (Twelve Data, Binance), notícia (Finnhub, Alpha Vantage, GDELT), IA (Claude) e, futuramente, corretora (MetaTrader 5, OANDA). Use para configurar chaves, trocar fonte ou diagnosticar feed caído."
---

# Integração de dados

| Ativo | Fonte de preço | Chave | Observação |
|---|---|---|---|
| BTC/USD | Binance WebSocket `@trade` | não | Se bloqueada na região: `data-stream.binance.vision` |
| XAU/USD, EUR/USD, USD/BRL | Twelve Data | `TWELVEDATA_API_KEY` | Grátis: consulta a cada 8 s. Pago: WebSocket (`TWELVEDATA_WS=1`) |
| NDX | Twelve Data | idem | Índice exige plano pago; no grátis use `NDX_PROXY=QQQ` |
| ETH/USD, SOL/USD | Binance | não | |
| PETR4, VALE3, ITUB4, BOVA11, IBOV | brapi.dev `/api/quote/{ticker}` → Yahoo Finance | opcional (`BRAPI_TOKEN`) | Sem chave a brapi atende só PETR4, VALE3, ITUB4 e MGLU3. Header `Authorization: Bearer`. Atraso de cerca de 15 min |
| WIN, WDO | brapi `^BVSP` / Yahoo `^BVSP` e `USDBRL=X` × 1.000 | não | **Referência**, não o contrato futuro: a tela avisa. Ajuste do último pregão via `/api/v2/futures/quote` (fim de dia; sem chave aceita só WIN e WDO) |

Cota da brapi: cache por tempo gráfico, uma requisição por chave mesmo com várias abas (promessa compartilhada), intervalo mínimo por plano (`BRAPI_PLANO`) e pausa de 5 min após 429. Erros 401/403/429/5xx viram mensagem em português no `motivoFallback`/`aviso` e a cadeia segue para o Yahoo e depois para o simulado. A chave nunca vai em URL, log ou resposta (`redact()` em `server/feeds/b3.js`).

Plataformas, ativos e contratos ficam em `server/platforms.js`. Ativo novo: cadastre em `ASSETS`, inclua na plataforma, defina o contrato e escreva o teste em `test/platforms.test.js`.

Notícias: `FINNHUB_API_KEY` (tempo real), `ALPHAVANTAGE_API_KEY` (histórico 1m/6m/1a com sentimento), GDELT sem chave (até ~3 meses).
Chat livre: `ANTHROPIC_API_KEY`.
Agentes Kiro: MCP hospedado da Twelve Data em `https://mcp.twelvedata.com/mcp` (login pelo navegador).

## Diagnóstico
1. Selo "SIMULADO" na tela → passe o mouse para ver o motivo, ou veja o log do servidor (`[hub] ... falhou`).
2. `curl -s localhost:8080/api/config` mostra quais chaves estão ativas.
3. Erro 429/limite: aumentar cache ou reduzir ativos abertos.

## Corretora (fora do escopo atual)
- MetaTrader 5 (as telas dos prints): pacote Python `MetaTrader5` roda só em Windows com o terminal aberto; dá para ler preço e enviar ordem.
- OANDA v20 REST/stream: forex, ouro e índices CFD, disponível conforme o país.
Execução automática só com confirmação explícita do trader, conta demo primeiro, e limite de perda diária no código.
