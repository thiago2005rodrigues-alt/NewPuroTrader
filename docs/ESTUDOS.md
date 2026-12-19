# Estudos: formato das fontes e regras

O importador do `/admin#/estudos` aceita um JSON assim (esquema versão 1):

```json
{
  "versao": 1,
  "fontes": [
    { "id": "canal-x-aula-snr", "tipo": "youtube", "autor": "Canal X", "titulo": "Aula de suporte e resistência",
      "pais": "BR", "idioma": "pt-BR", "url": "https://www.youtube.com/watch?v=...", "data_estudo": "2026-12-19",
      "status": "estudada", "notas": "Resumo curto com palavras próprias." }
  ],
  "regras": [
    { "id": "canal-x-reteste", "fonte_id": "canal-x-aula-snr", "minuto": "12:30", "categoria": "suporte e resistência",
      "descricao": "Comprar no reteste do suporte quando a estrutura é de alta.",
      "condicao": { "todos": [ { "campo": "em_zona", "op": "igual", "valor": "suporte" },
                               { "campo": "estrutura", "op": "igual", "valor": "alta" } ] },
      "efeito": { "tipo": "confluencia", "direcao": "alta" }, "status": "em teste", "peso": 10 }
  ]
}
```

- **tipo**: youtube, livro, artigo, trader. **país**: BR, UK, US, outro. **status da fonte**: estudando, estudada, descartada.
- **categoria**: estrutura, suporte e resistência, vela, rompimento, falso rompimento, gestão de risco, sessão e horário, volume, psicologia, notícia.
- **descrição**: até 280 caracteres, com palavras próprias. Nunca copie trechos de livro ou vídeo.
- **minuto** (`mm:ss`) para vídeo, ou **pagina** (número) para livro.
- **efeito**:
  - `{ "tipo": "confluencia", "direcao": "alta" | "baixa" }` soma ou subtrai `peso` (1 a 30) na pontuação;
  - `{ "tipo": "filtro", "bloqueia": "compra" | "venda" | "todos" }` bloqueia o cenário.
- **status**: toda regra importada entra **em teste**. Ela só vira **ativa** quando junta a amostra mínima de resultados e o admin promove.
- **Campos da condição**:

  | Campo | Valores |
  |---|---|
  | `estrutura` | alta, baixa, lateral, indefinida |
  | `vies` | comprador, vendedor, neutro |
  | `em_zona` | suporte, resistencia, nenhuma |
  | `zona_toques` | número |
  | `zona_inversao` | true/false |
  | `rompimento` | rompimento_alta, rompimento_baixa, falso_rompimento_alta, falso_rompimento_baixa, nenhum |
  | `evento_estrutura` | BOS_alta, BOS_baixa, CHoCH_alta, CHoCH_baixa, nenhum |
  | `padrao_vies` | alta, baixa, neutro, nenhum |
  | `padrao` | lista com os nomes das velas |
  | `rsi` | número |
  | `divergencia` | alta, baixa, nenhuma |
  | `preco_vs_ema20`, `ema20_vs_ema50` | acima, abaixo |
  | `sessao` | lista: asia, londres, novayork, b3futuros, b3acoes |
  | `minutos_desde_abertura` | número |
  | `mercado_aberto` | true/false |
  | `volume_relativo` | número |
  | `rr_cenario` | número |
  | `amplitude_atr` | número |

- **Operadores**: igual, diferente, maior, menor, maior_igual, menor_igual, em (lista), contem.
