---
name: render-ao-vivo
description: "Contrato de dados e regras de desempenho para levar a análise ao site em tempo real via Server-Sent Events (snapshot, tick, analysis, narration, status). Use ao mudar o que aparece na tela ou ao adicionar campo novo na análise."
---

# Renderização ao vivo

## Fluxo
fonte → `onTick` → `CandleSeries.tick` → ao fechar vela: `analyze()` + `narrate()` → SSE → navegador.

## Eventos SSE (`GET /api/stream?symbol=&tf=`)
| Evento | Quando | Conteúdo |
|---|---|---|
| `snapshot` | ao conectar | `candles`, `analysis`, `status`, últimas 15 narrações |
| `tick` | a cada 1 s | vela em formação |
| `analysis` | a cada vela fechada | análise completa |
| `narration` | quando algo novo acontece | `{ t, texto, tipo }` |
| `status` | a cada 30 s | fonte, simulado?, sessões, eventos de horário |

## Regras de desempenho
1. Um canal por ativo+timeframe, compartilhado por todos os navegadores (economiza cota de API).
2. Análise só no fechamento de vela; o tick só redesenha.
3. Canal sem cliente por 2 min é encerrado.
4. Payload de análise sem dados redundantes; séries alinhadas pelo índice da vela.
5. Gráfico em canvas com `devicePixelRatio`; redesenho total < 5 ms com 500 velas.
6. Campo novo na análise: adicionar em `analyze()`, testar, exibir em `renderAnalysis()` e, se for evento, em `narrate()`.
7. Nunca exibir dado simulado sem o selo "SIMULADO".
