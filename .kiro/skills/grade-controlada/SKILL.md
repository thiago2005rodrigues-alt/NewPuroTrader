---
name: grade-controlada
description: "Regras para operar grade (grid) e preço médio com limite de níveis, stop único e sem martingale. Use quando o trader quiser abrir várias ordens no mesmo ativo ou \"fazer preço médio\"."
---

# Grade controlada

1. Defina antes: direção (só a favor do timeframe maior), zona SNR onde a grade fica, número de níveis (máx. 4), espaçamento (≥ 0,5 ATR do timeframe de entrada).
2. Lote igual em todos os níveis. Martingale (dobrar lote) é vetado.
3. Stop único para todos os níveis, além da zona + 0,3 ATR.
4. Some a perda de todos os níveis no stop: total ≤ 2% do saldo. Se passar, reduza níveis ou lote.
5. Alvo: próxima zona ou fechamento parcial por nível.
6. Se a estrutura do timeframe maior virar contra (CHoCH), feche a grade. Não adicione níveis.

Cálculo da perda total:
```
perda = Σ |entrada_i − stop| × lote × valor_por_ponto_por_lote
```
Exemplo ouro: compras 0,01 em 4.100, 4.095, 4.090; stop 4.084 → (16 + 11 + 6) × 0,01 × 100 = US$33.
