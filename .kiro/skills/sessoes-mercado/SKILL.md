---
name: sessoes-mercado
description: "Informa abertura e fechamento de Ásia, Londres, Nova York, pregão da Nasdaq, fim de semana do forex e janelas de dados dos EUA, já tratando horário de verão. Use para saber se é hora de operar e o que esperar da sessão."
---

# Sessões de mercado

Fonte da verdade: `server/engine/sessions.js → marketStatus(classe)`. Ele usa o fuso de cada praça (Intl), então o horário de verão é automático.

| Sessão | Local | Esperado |
|---|---|---|
| Ásia | 09:00–18:00 Tóquio | faixa lateral; marca máxima/mínima da Ásia |
| Londres | 08:00–17:00 Londres | varre um lado da faixa asiática e define tendência |
| Nova York | 08:00–17:00 NY | dados 08:30 ET; ouro mais volátil |
| Nasdaq | 09:30–16:00 NY | gap e reversões nos primeiros 30 min |
| Forex/ouro | fecha sex 17:00 ET, abre dom 17:00 ET | gap de domingo |
| Cripto | 24/7 | liquidez baixa no fim de semana |

Regras:
1. Notícia de alto impacto em ≤ 30 min: cenário "aguardar".
2. Só Ásia aberta e ativo EUR/USD: preferir operar faixa ou não operar.
3. Primeiros 15 min de Londres/NY: esperar a varredura e a vela de confirmação.
4. Sexta após 14:00 ET: reduzir lote ou não abrir posição nova.
