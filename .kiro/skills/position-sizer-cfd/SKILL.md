---
name: position-sizer-cfd
description: "Calcula lote por risco fixo para ouro, forex, índice CFD e cripto a partir de saldo, risco %, entrada, stop e alvo. Adaptação para CFD/forex da ideia do skill position-sizer (tradermonty/claude-trading-skills), que trata ações. Use sempre que houver entrada e stop definidos."
---

# Position sizer para CFD/forex/cripto

Implementação: `server/engine/risk.js → positionSize()` e rota `POST /api/risk`.

## Fórmula
```
risco_em_dinheiro = saldo × risco% / 100
perda_por_lote    = |entrada − stop| × valor_por_ponto_por_lote
lotes             = floor((risco_em_dinheiro / perda_por_lote) / passo) × passo
```

| Ativo | 1 lote | US$ por 1,0 de preço por lote | Lote mín. |
|---|---|---|---|
| XAU/USD | 100 oz | 100 | 0,01 |
| EUR/USD | 100.000 EUR | 100.000 (US$10 por pip) | 0,01 |
| BTC/USD | 1 BTC | 1 | 0,01 |
| US100 | 1 contrato | 1 (varia por corretora) | 0,1 |
| USD/BRL | 100.000 USD | 100.000 (P&L em BRL) | 0,01 |

## Exemplo (print do ouro M5)
Saldo US$1.000, risco 1%, entrada 4.114, stop 4.106 → perda/lote = 8 × 100 = 800 → 10/800 = 0,0125 → **0,01 lote**, risco real US$8.

## Regras
- Risco > 5%: bloqueado. Lote abaixo do mínimo: avisar que o stop está largo demais para a conta.
- Sempre conferir o valor do contrato na especificação da corretora.
- Kelly fracionado (¼ Kelly) só com ≥ 100 trades registrados pelo auditor-backtest.
