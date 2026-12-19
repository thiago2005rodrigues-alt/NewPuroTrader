---
name: leitura-velas
description: "Lê as últimas velas fechadas e identifica padrões (doji, martelo, estrela cadente, engolfo, marubozu, inside bar, estrela da manhã/noite) com o contexto que dá peso a eles. Use ao analisar qualquer gráfico de velas ou print."
---

# Leitura de velas

1. Use só velas FECHADAS. A vela em formação muda até o último segundo.
2. Meça cada vela: corpo = |fechamento − abertura|; range = máxima − mínima; pavio superior e inferior.
3. Compare com o ATR(14): vela > 1,3 ATR é impulso; < 0,5 ATR é pausa.
4. Classifique pelos critérios exatos do motor (`server/engine/analysis.js → candlePatterns`):
   - Doji: corpo/range < 0,10
   - Martelo: pavio inferior ≥ 2× corpo, pavio superior ≤ 0,6× corpo, range > 0,6 ATR
   - Estrela cadente: espelho do martelo
   - Engolfo: corpo atual cobre todo o corpo anterior de cor oposta e é maior
   - Marubozu: corpo/range > 0,85 e range > 1,3 ATR
   - Inside bar: máxima e mínima dentro da vela anterior
   - Estrela da manhã/noite: impulso, vela pequena (< 0,4 do corpo da 1ª), reversão além da metade da 1ª
5. Dê peso pelo contexto (sem contexto = ruído):
   - +2 se está em zona SNR
   - +1 se a favor da tendência do timeframe maior
   - +1 se acontece em Londres/NY
   - +1 se há divergência de RSI
6. Saída: `{ padrao, vies, peso, onde: "zona X / meio do nada", texto }`.

Erro comum: ler RSI < 30 como compra. Em tendência de baixa forte o RSI fica abaixo de 30 por muitas velas.
