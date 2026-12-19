---
name: radar-noticias-horizontes
description: "Coleta notícias do ativo nos horizontes ao vivo (6h), 7 dias, 1 mês, 6 meses e 1 ano, remove duplicadas, pontua impacto (0-100) e direção, e preenche os 6 quadros do site. Use ao atualizar ou investigar o painel de notícias."
---

# Radar de notícias por horizonte

## Fontes por horizonte (`server/news/providers.js`)
| Horizonte | 1ª fonte | 2ª | 3ª | Cache |
|---|---|---|---|---|
| Ativos da B3 (todos os horizontes) | Google Notícias RSS em português | Alpha Vantage | GDELT | igual ao horizonte |
| Ao vivo (6h) | Finnhub `/news` | Alpha Vantage | GDELT | 3 min |
| 7 dias | Finnhub | Alpha Vantage | GDELT | 30 min |
| 1 mês | Alpha Vantage `NEWS_SENTIMENT` | GDELT | — | 3 h |
| 6 meses | Alpha Vantage | — | — | 12 h |
| 1 ano | Alpha Vantage | — | — | 24 h |
Sem nenhuma fonte: itens de EXEMPLO, sempre marcados.

## Pontuação (`server/news/impact.js`)
impacto = importância do tema × relevância para o ativo × peso da fonte × recência × bônus por nº de temas.
Direção = soma(fatores da notícia × exposição do ativo). Fatores: usd, risco, refugio, eur, brl, cripto, tech.
Regras com `anuladoPor` evitam leitura errada (ex.: "corte adiado" não é "corte").

## Imagens
Cada item sai com `imagem`: `image` do Finnhub, `banner_image` da Alpha Vantage, `socialimage` do GDELT ou a og:image da página (`server/news/ogimage.js`: só http/https, portas 80/443, bloqueio de localhost e IPs privados em cada redirecionamento, timeout de 2,5 s, cache de 24 h). Sem imagem, o front mostra o placeholder da vela-P.

## Os 6 quadros
1–5: um por horizonte, ordenados por impacto. 6: termômetro consolidado (−1 a +1, recente pesa mais).

## Para adicionar um tema
1. Escreva o teste com a manchete real e a direção esperada para cada ativo.
2. Adicione a regra em `RULES` com `peso`, `f` e `tema`.
3. Rode `npm test`.
