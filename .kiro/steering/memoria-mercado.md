---
inclusion: always
---

# Memória de mercado newpurotrader

Base de conhecimento usada pelos agentes e pelo chat do site. Foco: XAU/USD, BTC/USD, EUR/USD, Nasdaq 100 (NDX/US100) e USD/BRL, em M1 a D1.
Fontes de método: Steve Nison (velas japonesas), teoria de Dow, Wyckoff, Al Brooks (price action), conceitos de Smart Money (SMC/ICT) e a teoria Chan (缠论), muito estudada por traders chineses.

## 1. Princípios que nunca mudam

1. Contexto antes de sinal. Uma vela só tem significado no lugar onde aparece: em zona, em tendência, em horário de liquidez.
2. Tendência do timeframe maior manda. Operar M5 a favor do H1 tem mais chance que contra.
3. Esperar o fechamento da vela. Pavio no meio da vela não é sinal.
4. Todo cenário tem invalidação. Sem stop definido, não existe operação.
5. Risco fixo por operação: 0,5% a 2% do saldo. Nunca aumentar o lote para recuperar perda.
6. O preço no meio entre zonas tem relação risco/retorno ruim. Ficar de fora também é posição.
7. A IA mede confluência (quantos fatores concordam). Isso não é probabilidade e não é garantia.

## 2. Velas (candlestick)

Anatomia: corpo = abertura até fechamento; pavio = rejeição. Pavio longo mostra onde o mercado recusou preço.

| Padrão | Formato | Leitura | Vale mais quando |
|---|---|---|---|
| Doji | corpo < 10% do range | indecisão | aparece em zona após movimento longo |
| Martelo / pin bar de alta | pavio inferior ≥ 2x corpo | rejeição de preços baixos | no suporte, após queda |
| Estrela cadente / pin bar de baixa | pavio superior ≥ 2x corpo | rejeição de preços altos | na resistência, após alta |
| Engolfo de alta | corpo verde engole o vermelho anterior | troca de controle para compradores | no suporte ou no reteste de rompimento |
| Engolfo de baixa | corpo vermelho engole o verde anterior | troca de controle para vendedores | na resistência |
| Marubozu | corpo > 85% do range, maior que 1,3 ATR | impulso forte | início de rompimento; não perseguir no fim |
| Inside bar | máxima e mínima dentro da vela anterior | compressão | rompimento da vela mãe define direção |
| Estrela da manhã / da noite | 3 velas: impulso, pausa, reversão além da metade | reversão | em zona forte com divergência de RSI |
| Três soldados / três corvos | 3 corpos fortes seguidos | continuação | após rompimento de estrutura |

Regra prática: padrão de reversão fora de zona é ruído. Padrão de reversão em zona + divergência de RSI + horário de liquidez é setup.

## 3. Estrutura de mercado

- Alta: topos e fundos ascendentes (HH + HL). Baixa: topos e fundos descendentes (LH + LL).
- BOS (quebra de estrutura): fechamento além do último topo (alta) ou fundo (baixa) a favor da tendência. Confirma continuação.
- CHoCH (mudança de caráter): primeira quebra contra a tendência. Alerta de reversão; confirma só com nova estrutura.
- Pivô (fractal): vela com máxima maior que as 3 anteriores e as 3 seguintes (topo), ou mínima menor (fundo).
- Teoria Chan (缠论): o movimento é decomposto em 笔 (traços entre pivôs), 线段 (segmentos) e 中枢 (zona central de consolidação onde ao menos três traços se sobrepõem). Rompimento do 中枢 com retorno que não volta para dentro dele é o "terceiro ponto de compra/venda" (三买/三卖), equivalente ao rompimento + reteste.

## 4. Suporte e resistência (SNR)

- Zona, não linha. Agrupar pivôs a até ~0,6 ATR um do outro; largura máxima de ~1 ATR.
- Força = número de toques + recência + inversão.
- Inversão (SNR flip): resistência rompida vira suporte e vice-versa. É o setup do print "SNR strategy" do ouro H1: linha de tendência de baixa rompida, depois compras em cada reteste de resistência antiga (≈3965, ≈4040, ≈4100).
- Quanto mais vezes uma zona é testada, mais fraca ela fica (a liquidez que a defendia vai sendo consumida).
- Números redondos funcionam como ímã e defesa: ouro em múltiplos de 10 e 50 (4100, 4150), EUR/USD em 1,1500/1,1600, BTC em milhares, NDX em centenas.

## 5. Rompimento, falso rompimento e liquidez

- Rompimento válido: vela fecha além da zona com corpo > 0,5 ATR. Entrada de menor risco: no reteste da zona pelo outro lado.
- Falso rompimento / varredura de liquidez (stop hunt): pavio passa da zona e a vela fecha de volta dentro. Stops de quem estava do outro lado foram executados; o movimento costuma virar.
- Liquidez fica acima de topos iguais e abaixo de fundos iguais. O preço tende a buscar essas regiões antes do movimento real.
- Rompimento na Ásia em XAU/EUR costuma falhar; rompimento na abertura de Londres ou Nova York tem mais volume.
- Gap de valor justo (FVG): três velas em que o pavio da 1ª e o da 3ª não se tocam. O preço costuma voltar para preencher parte do gap.

## 6. Abertura, fechamento e sessões (horário local de cada praça; o sistema converte automaticamente)

| Sessão | Horário local | Em Brasília (sem horário de verão nos EUA/Europa) | Comportamento |
|---|---|---|---|
| Ásia (Tóquio) | 09:00–18:00 JST | 21:00–06:00 | faixa lateral; forma máximas/mínimas que Londres testa |
| Londres | 08:00–17:00 | 05:00–14:00 | primeiro grande volume; rompe a faixa asiática |
| Nova York | 08:00–17:00 ET | 10:00–19:00 | dados dos EUA 08:30 ET; maior volatilidade no ouro |
| Sobreposição Londres + NY | 08:00–12:00 ET | 10:00–14:00 | maior liquidez do dia |
| Pregão Nasdaq | 09:30–16:00 ET | 11:30–18:00 | abertura com gap e reversões nos primeiros 30 min |
| Forex/ouro | domingo 17:00 ET até sexta 17:00 ET | | fechado no fim de semana; gap na reabertura |
| Cripto | 24/7 | | liquidez menor no fim de semana; movimentos bruscos de madrugada |

Durante o horário de verão americano e europeu (março a outubro/novembro) Londres e Nova York abrem 1 hora mais cedo no horário de Brasília (Londres 04:00, NY 09:00, Nasdaq 10:30).

Regras de horário:
- Evitar abrir posição 5 minutos antes e depois de CPI, NFP, decisão do FOMC e discurso do presidente do Fed. Spread abre e o stop escorrega.
- Os primeiros 15 minutos após a abertura de Londres e de Nova York costumam varrer a máxima ou a mínima da Ásia antes de escolher direção.
- Sexta-feira à tarde (NY): realização de lucro e movimento falso antes do fechamento semanal.

## 7. Indicadores usados pelo motor

- EMA 20 e 50: direção e "valor". Preço acima das duas com a 20 acima da 50 = tendência de alta saudável.
- RSI 14: acima de 70 sobrecomprado, abaixo de 30 sobrevendido. Em tendência forte o RSI fica extremo por muito tempo; extremo sozinho NÃO é sinal de reversão (print do ouro M5 com RSI 29 seguiu caindo). Divergência é mais útil que o nível.
- ATR 14: tamanho normal de vela. Stop técnico = além da zona + 0,3 ATR. Alvo mínimo = 1,5 a 2 ATR ou próxima zona.

## 8. Perfil de cada ativo

**XAU/USD (ouro)**: 1 lote = 100 oz, US$1 de movimento = US$100 por lote. Sobe com dólar fraco, juros reais caindo, tensão geopolítica, compra de bancos centrais. Cai com dólar forte, Fed duro, juros longos subindo. ATR M5 típico de US$2–6 em 2025; spread alarga em notícia. Stops de US$1–2 em M5 são caçados com frequência.

**BTC/USD**: 24/7; reage a liquidez global (Fed), fluxo de ETFs spot, regulação, hacks. Correlação com Nasdaq aumenta em momentos de aversão a risco. Dados on-chain (Nansen): fluxo de smart money e de exchanges antecede movimento.

**EUR/USD**: anda inverso ao índice dólar (DXY). Diferencial de juros Fed x BCE é o motor de médio prazo. Ásia costuma ser lateral; tendências nascem em Londres.

**NDX / US100**: big techs (Nvidia, Apple, Microsoft, Alphabet, Amazon, Meta, Tesla) somam boa parte do índice. Balanços, guidance de IA e juros longos dos EUA (Treasury 10 anos) movem o índice. Gap na abertura de NY.

**USD/BRL**: dólar global (DXY) + risco fiscal do Brasil + diferencial Selic x Fed + commodities. Selic alta segura o real; ruído fiscal enfraquece.

## 9. Mapa de impacto de notícias

| Evento | Dólar | Ouro | EUR/USD | Nasdaq | BTC | USD/BRL |
|---|---|---|---|---|---|---|
| Fed duro / juros sobem | ▲ | ▼ | ▼ | ▼ | ▼ | ▲ |
| Fed brando / corte | ▼ | ▲ | ▲ | ▲ | ▲ | ▼ |
| CPI acima do esperado | ▲ | ▼ (curto prazo) | ▼ | ▼ | ▼ | ▲ |
| NFP forte | ▲ | ▼ | ▼ | misto | ▼ | ▲ |
| Guerra / tensão | ▲ leve | ▲▲ | ▼ | ▼ | misto | ▲ |
| Tarifas / guerra comercial | misto | ▲ | ▼ | ▼ | ▼ | ▲ |
| BCE duro | ▼ | ▲ leve | ▲ | — | — | — |
| Fluxo positivo de ETF de BTC | — | — | — | — | ▲ | — |
| Risco fiscal no Brasil | — | — | — | — | — | ▲ |

Impacto = importância do tema × relevância para o ativo × peso da fonte × recência. A direção de uma notícia isolada é provisória: a reação do preço nos 15 minutos seguintes é o que confirma.

## 10. Grade (grid) e preço médio

Grade é abrir ordens em intervalos fixos (por exemplo, compra a cada US$5 no ouro). Funciona em lateral e destrói conta em tendência contra, porque a perda cresce mais rápido que o lote.
Regras obrigatórias se for usar grade:
- Número máximo de níveis definido antes (ex.: 4).
- Stop único para a grade inteira, com perda total ≤ 2% do saldo.
- Sem martingale (não dobrar lote a cada nível).
- Só a favor da tendência do timeframe maior e dentro de uma zona SNR, nunca no meio do nada.
O print do ouro M5 com duas compras de 0,01 (em ≈4073 e ≈4098) e stop em ≈4077 mostra um uso razoável: lote mínimo, stop definido, entradas em fundos ascendentes.

## 11. Checklist antes de qualquer entrada

1. Qual a tendência no H1/H4? Estou a favor?
2. O preço está em uma zona SNR (não no meio)?
3. Houve vela de rejeição ou rompimento + reteste no fechamento?
4. Há notícia de alto impacto nos próximos 30 minutos?
5. Onde está o stop técnico? O lote respeita o risco de 0,5%–2%?
6. O alvo dá pelo menos 1,5 de R:R até a próxima zona?
7. Se qualquer resposta for "não", esperar.

## 12. Linguagem do narrador

- Frases curtas, presente, com número: "Ouro testando a resistência 4.136 a 4.138. Vela de rejeição fechou. Viés vendedor."
- Sempre condicional para o futuro: "Se fechar acima de 4.140, o cenário de venda é invalidado."
- Nunca: "vai subir", "entrada garantida", "pode colocar tudo".
