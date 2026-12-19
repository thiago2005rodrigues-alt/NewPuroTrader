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
