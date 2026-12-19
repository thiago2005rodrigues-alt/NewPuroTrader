---
name: backtest-cenarios
description: "Roda no histórico os cenários do motor (reteste de SNR, rompimento + reteste, falso rompimento) e mede acerto, R:R, expectativa e drawdown, com spread e slippage. Use antes de confiar em regra nova."
---

# Backtest de cenários

1. Baixe ≥ 2.000 velas do ativo/timeframe (Twelve Data `time_series` ou Binance `klines`).
2. Ande vela a vela: em cada fechamento chame `analyze(velas[0..i])`. Nunca use vela futura.
3. Para cada cenário com `entrada/stop/alvo`, simule ordem limitada válida por N velas (ex.: 12).
4. Desconte spread + slippage. Se stop e alvo caem na mesma vela, conte como stop.
5. Métricas: trades, % acerto, R médio, expectativa = %acerto × R_ganho − %erro × 1, maior sequência de perdas, drawdown em R.
6. Treino 70% / validação 30%. Reportar as duas.
7. Grave em `backtests/<ativo>-<tf>-<data>.json` e resuma em português.
