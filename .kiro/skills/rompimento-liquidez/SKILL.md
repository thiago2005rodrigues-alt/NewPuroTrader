---
name: rompimento-liquidez
description: "Distingue rompimento verdadeiro de falso rompimento e varredura de liquidez (stop hunt), e indica a entrada de menor risco (reteste). Use quando o preço estiver passando de uma zona, topo ou fundo."
---

# Rompimento x falso rompimento

| Caso | Regra | Ação |
|---|---|---|
| Rompimento de alta | anterior fechou ≤ topo da zona; atual fecha > topo + 0,1 ATR com corpo > 0,5 ATR | esperar reteste por cima; entrada no topo da zona |
| Rompimento de baixa | espelho | esperar reteste por baixo |
| Falso rompimento de alta | pavio > topo da zona + 0,15 ATR e fechamento de volta abaixo do topo | viés vendedor; stop acima do pavio |
| Falso rompimento de baixa | pavio < fundo − 0,15 ATR e fechamento de volta acima | viés comprador; stop abaixo do pavio |

Reforços:
- Topos iguais / fundos iguais logo antes = liquidez acumulada. Varredura deles é mais confiável.
- Rompimento na abertura de Londres ou NY > rompimento na Ásia.
- Volume (quando houver, ex.: BTC) acima da média de 20 velas confirma.
- Teoria Chan: rompimento do 中枢 seguido de recuo que não volta para dentro = 三买/三卖 (mesmo que rompimento + reteste).

Nunca entre na vela de rompimento depois que ela já andou > 1,5 ATR: o stop fica longe e o R:R ruim.
