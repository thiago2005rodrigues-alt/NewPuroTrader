# newpurotrader

Site de leitura de mercado ao vivo com IA para **XAU/USD, BTC/USD, EUR/USD, Nasdaq 100 e USD/BRL**.

- Gráfico de velas ao vivo com EMA 20/50, zonas de suporte e resistência (SNR), pivôs e RSI.
- Leitura automática: estrutura (alta/baixa/lateral, BOS, CHoCH), padrões de vela, rompimentos, falsos rompimentos, divergência de RSI e sessões (Ásia, Londres, Nova York, Nasdaq).
- Até 3 cenários condicionais com entrada, stop, alvo, R:R e invalidação.
- Narrador com **voz ligada** (fala + chat) ou **voz desligada** (só chat ao vivo). O chat aceita perguntas.
- **6 quadros de notícias**: ao vivo, 7 dias, 1 mês, 6 meses, 1 ano e termômetro consolidado, com impacto 0-100 e direção para o ativo escolhido.
- Calculadora de lote por risco fixo.
- 9 agentes e 16 skills do Kiro em `.kiro/`, mais a memória de mercado em `.kiro/steering/memoria-mercado.md`.

O site **não envia ordens**. Ele lê o mercado; quem decide e clica é o trader.

## Rodar

Requisito: Node 22 ou mais novo. Não há dependências para instalar.

```bash
cp .env.example .env      # preencha as chaves (veja abaixo)
npm start                 # http://localhost:8080
npm run demo              # força dados simulados, para testar sem chaves
npm test                  # 16 testes do motor
```

## Chaves (todas têm plano grátis)

| Variável | Para quê | Sem ela |
|---|---|---|
| `TWELVEDATA_API_KEY` | preço de ouro, EUR/USD, USD/BRL, Nasdaq | esses ativos ficam em modo SIMULADO |
| `FINNHUB_API_KEY` | notícias em tempo real | usa Alpha Vantage/GDELT |
| `ALPHAVANTAGE_API_KEY` | notícias de 1 mês, 6 meses e 1 ano com sentimento | 6m/1a mostram exemplos |
| `ANTHROPIC_API_KEY` | chat livre com Claude | chat responde por regras |

BTC usa a Binance, sem chave. Quando uma fonte falha, a tela mostra **SIMULADO** ou **exemplo**; dado simulado nunca aparece como real.

## Estrutura

```
server/
  index.js              rotas HTTP + SSE
  config.js             ativos, timeframes, chaves (.env)
  feeds/providers.js    Binance, Twelve Data, simulador
  feeds/hub.js          um canal ao vivo por ativo+timeframe
  engine/analysis.js    estrutura, SNR, velas, rompimentos, cenários, narração
  engine/sessions.js    sessões e horários (horário de verão automático)
  engine/risk.js        lote por risco
  news/providers.js     Finnhub, Alpha Vantage, GDELT por horizonte
  news/impact.js        pontuação de impacto e direção por ativo
  llm.js                chat (Claude ou regras)
public/                 site (HTML, CSS, JS puro, gráfico em canvas, voz)
test/                   testes do motor
.kiro/agents/           9 agentes
.kiro/skills/           16 skills
.kiro/steering/         memória de mercado
docs/ANALISE_DOS_PRINTS.md   leitura dos 3 gráficos enviados
SUPER_PROMPT.md         prompt mestre + mapa de agentes e skills
biblioteca/             coloque aqui seus e-books (base de conhecimento dos agentes)
```

## Usar os agentes no Kiro

Os agentes e as skills já estão em `.kiro/agents/` e `.kiro/skills/`. Ao abrir este repositório como workspace no Kiro, eles aparecem em **Agent Config → Agents** e **Skills**. Se preferir, use **Add file** na tela de agentes e envie cada `.md` de `.kiro/agents/`.

Skills externas recomendadas (instale pela linha de comando do seu computador):
```bash
npx skills add mattpocock/skills          # grill-me, tdd, handoff originais
npx skills add nansen-ai/nansen-cli       # skills oficiais do Nansen
```

## Aviso

Conteúdo educacional. Os cenários mostram confluência de fatores técnicos e de notícia, não probabilidade nem garantia. Operar com alavancagem pode causar perda maior que o depósito.
