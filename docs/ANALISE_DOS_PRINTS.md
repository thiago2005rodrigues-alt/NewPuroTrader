# Análise dos prints enviados

Leitura feita a partir das imagens; os preços são aproximados (±0,5). Os três gráficos são de XAU/USD (ouro), nos dias 9 e 10 de julho.

---

## Print 2: XAUUSD.c M5 (MetaTrader 5, conta em USD)

**O que está na tela**
- Bid 4.119,16 / Ask 4.119,57 → spread de US$0,41.
- Duas compras de 0,01 lote: uma perto de **4.073,8** (+US$45,39) e outra perto de **4.098,6** (+US$20,99).
- Linha de SL em **4.077,5**, acima da primeira entrada: o stop dela já foi levado para o lucro.
- Sequência: varredura até ~4.072 (pavio longo), alta até ~4.114,6, recuo até ~4.099 (fundo mais alto), consolidação 4.110–4.114 e vela vertical rompendo 4.114 até 4.119+.

**Leitura**
- Estrutura de alta no M5: fundo 4.072 → fundo mais alto 4.099 → rompimento do topo 4.114,6 (BOS de alta).
- A primeira compra foi na varredura de liquidez embaixo; a segunda, no fundo mais alto. As duas entradas estão em pontos tecnicamente corretos.
- 4.110–4.115 (topo antigo + consolidação) passa a ser a zona de inversão (resistência que vira suporte).

**Posicionamento a partir daqui**
| Situação | O que fazer |
|---|---|
| Quer adicionar | Não comprar em 4.119 depois de vela vertical. Esperar reteste em 4.112–4.115 com rejeição; stop abaixo de 4.108; alvo 4.125/4.130 (números redondos). |
| Proteger as posições | Subir o stop da 2ª compra para abaixo de 4.099 (último fundo). Manter o da 1ª no lucro. |
| Invalidação | Fechamento M5 abaixo de 4.108 tira a força do rompimento; abaixo de 4.099 quebra a estrutura. |

---

## Print 3: XAUUSD M5 (MetaTrader 5 em russo)

**O que está na tela**
- Duas vendas de **0,5 lote**: em **4.137,45** e **4.136,02**. SL em **4.138,85**.
- Preço atual **4.116,72**. RSI(14) = **29,46**.
- Sequência: pico até ~4.138, rejeição forte, queda até ~4.120, lateral 4.120–4.125 e rompimento da lateral para baixo.

**Conta das posições**
- Lucro aberto ≈ (4.137,45 − 4.116,72) × 50 + (4.136,02 − 4.116,72) × 50 ≈ **US$1.036 + US$965 ≈ US$2.000**.
- Risco inicial ≈ (4.138,85 − 4.137,45) × 50 + (4.138,85 − 4.136,02) × 50 ≈ **US$70 + US$141 ≈ US$211**. R:R ≈ 9 para 1.
- Stop de US$1,4 a US$2,8 no ouro M5 é muito curto: menor que o ATR normal. Funcionou porque a entrada foi exatamente na rejeição do topo, mas na maioria das vezes um spread alargado já pega esse stop.
- 1 lote total exige conta grande: com risco de 1%, US$211 de risco pede saldo de ~US$21.000.

**Leitura**
- Topo em varredura (pico com pavio) → impulso de baixa → lateral na Ásia → perda da lateral = continuação de baixa.
- RSI 29 não é sinal de compra aqui. Em tendência forte o RSI fica abaixo de 30 por várias velas.

**Posicionamento a partir daqui**
| Situação | O que fazer |
|---|---|
| Proteger | Levar o stop para acima de 4.125,5 (topo da lateral rompida) ou para o preço de entrada. |
| Realizar parcial | 4.115 (número redondo) e na próxima zona de suporte do H1. |
| Nova venda | Só no reteste de 4.120–4.125 por baixo, com rejeição. Não vender no fundo com RSI 29. |
| Invalidação | Fechamento M5 de volta acima de 4.125,5. |

---

## Print 4: XAUUSD H1 "SNR strategy"

**O que está na tela**
- Linha de tendência de baixa rompida perto de 3.990.
- Três zonas marcadas: **~3.965–3.975**, **~4.030–4.040** e **~4.100–4.110**.
- Compras: 0,05 em **3.981,50** (+US$1.059), 0,10 em **4.030,39** (+US$1.621), 0,08 em **4.111,16** (+US$651).
- Preço **4.192,56**, RSI(14) **77,91**.

**Leitura**
- É a estratégia de inversão de SNR: cada resistência rompida virou suporte e cada reteste com pavio de rejeição (os círculos) foi uma entrada.
- Estrutura H1 de alta limpa: fundos e topos ascendentes desde o rompimento da linha de tendência.
- Hoje o preço está a ~80 dólares da última zona com RSI 78: não é ponto de entrada.

**Posicionamento a partir daqui**
| Situação | O que fazer |
|---|---|
| Nova compra | Esperar o próximo reteste: a área de 4.140–4.155 (consolidação antes do último impulso) ou a zona 4.100–4.110. Pavio de rejeição no H1 + stop abaixo da zona + 0,3 ATR. |
| Proteger | Stop das três compras abaixo de 4.100 (perda da zona = quebra da estrutura H1). |
| Atenção | Divergência de RSI no próximo topo (preço mais alto, RSI mais baixo) é o primeiro aviso de fim do movimento. |
| Invalidação | Fechamento H1 abaixo de 4.100. |

---

## O que os três prints ensinam (e o motor do site já faz)

1. **Entrar em zona, não no meio**: os melhores preços dos três prints estão em zona ou em varredura de liquidez.
2. **Rompimento + reteste**: print 4 inteiro, e a zona 4.110–4.115 do print 2.
3. **Varredura de liquidez marca o extremo**: o fundo em 4.072 (print 2) e o topo em 4.138 (print 3).
4. **RSI extremo não é reversão**: print 3 (29) e print 4 (78) continuaram a favor da tendência.
5. **Stop tem que caber no ATR**: o stop de US$1,4 do print 3 é exceção que deu certo, não regra.
6. **Lote tem que caber na conta**: 0,01 (print 2) é adequado para conta pequena; 0,5 + 0,5 (print 3) exige conta de ~US$20 mil para risco de 1%.

Conteúdo educacional. Não é recomendação de investimento.
