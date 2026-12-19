# newpurotrader

Site de leitura de mercado ao vivo com IA para **XAU/USD, BTC/USD, EUR/USD, Nasdaq 100 e USD/BRL**.

- Gráfico de velas ao vivo com EMA 20/50, zonas de suporte e resistência (SNR), pivôs e RSI.
- Leitura automática: estrutura (alta/baixa/lateral, BOS, CHoCH), padrões de vela, rompimentos, falsos rompimentos, divergência de RSI e sessões (Ásia, Londres, Nova York, Nasdaq).
- Até 3 cenários condicionais com entrada, stop, alvo, R:R e invalidação.
- Narrador com **voz ligada** (fala + chat) ou **voz desligada** (só chat ao vivo). O chat aceita perguntas.
- **6 quadros de notícias**: ao vivo, 7 dias, 1 mês, 6 meses, 1 ano e termômetro consolidado, com impacto 0-100 e direção para o ativo escolhido.
- Calculadora de lote por risco fixo.
- 10 agentes e 23 skills do Kiro em `.kiro/` (17 do projeto + 6 de design e acessibilidade de terceiros, ver `.kiro/skills/TERCEIROS.md`), mais a memória de mercado em `.kiro/steering/memoria-mercado.md`.
- Visual próprio: símbolo da vela-P, ciano escuro e grafite, Archivo. Regras em `.kiro/skills/design-newpurotrader/SKILL.md`.

O site **não envia ordens**. Ele lê o mercado; quem decide e clica é o trader.

## Rodar

Requisito: Node 22 ou mais novo. Não há dependências para instalar.

```bash
cp .env.example .env      # preencha as chaves (veja abaixo)
npm start                 # http://localhost:8080
npm run demo              # força dados simulados, para testar sem chaves
npm test                  # 21 testes (motor + API da Vercel)
```

## Publicar na Vercel

1. Em https://vercel.com/new clique em **Import** no repositório `NewPuroTrader`.
2. Deixe o Framework Preset como **Other**. O `vercel.json` já define tudo (pasta `public/`, função `api/index.js`, testes no build).
3. Em **Environment Variables** adicione `TWELVEDATA_API_KEY`, `FINNHUB_API_KEY`, `ALPHAVANTAGE_API_KEY`, `NDX_PROXY=QQQ` e, se quiser o chat livre, `ANTHROPIC_API_KEY`.
4. Clique em **Deploy**. Cada push na `main` publica de novo sozinho.

Diferença da Vercel para o modo local: a Vercel não mantém um processo ligado o tempo todo, então o site pede uma
atualização a cada **5 s no BTC** e a cada **30 s em ouro, forex e Nasdaq** (120 s no H1 para cima), em vez de receber tick a tick.
Esse intervalo protege a cota grátis da Twelve Data (800 créditos/dia ≈ 6,5 h de tela aberta em um ativo intraday).
A CDN da Vercel guarda cada resposta por esse tempo, então vários visitantes gastam a mesma chamada.
Para tick a tick, rode `npm start` num servidor contínuo (Render, Railway, Fly.io ou VPS).

## Chaves (todas têm plano grátis)

| Variável | Para quê | Sem ela |
|---|---|---|
| `TWELVEDATA_API_KEY` | preço de ouro, EUR/USD, USD/BRL, Nasdaq | esses ativos ficam em modo SIMULADO |
| `FINNHUB_API_KEY` | notícias em tempo real | usa Alpha Vantage/GDELT |
| `ALPHAVANTAGE_API_KEY` | notícias de 1 mês, 6 meses e 1 ano com sentimento | 6m/1a mostram exemplos |
| `ANTHROPIC_API_KEY` | chat livre com Claude | chat responde por regras |

BTC usa a Binance, sem chave. Quando uma fonte falha, o indicador no topo mostra **Simulado, sem dados reais** (em amarelo) e os quadros de notícia mostram **exemplo**; dado simulado nunca aparece como real.

## Estrutura

```
api/index.js            função única da Vercel
vercel.json             configuração da Vercel
server/
  index.js              servidor local (SSE ao vivo + estáticos)
  routes.js             rotas da API (locais e Vercel)
  snapshot.js           análise sem estado (Vercel)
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
.kiro/agents/           10 agentes
.kiro/skills/           23 skills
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
