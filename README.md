# newpurotrader

Site de leitura de mercado ao vivo com IA, em quatro plataformas:

| Plataforma | Ativos | Conta | Fonte |
|---|---|---|---|
| MetaTrader 5 | XAU/USD, EUR/USD, USD/BRL, Nasdaq 100, BTC/USD | US$ | Twelve Data e Binance |
| B3 | WIN, WDO, IBOV, PETR4, VALE3, ITUB4, BOVA11 | R$ | brapi.dev, depois Yahoo Finance (atraso de cerca de 15 min) |
| Cripto | BTC, ETH, SOL, BNB, XRP | US$ | Binance |
| Nasdaq | Nasdaq 100, QQQ, Nvidia, Apple, Microsoft, Tesla (pregão regular de NY, 9h30 às 16h ET) | US$ | Twelve Data |

WIN e WDO usam o Ibovespa à vista (^BVSP) e o dólar à vista (USDBRL=X × 1.000) como **referência**, e a tela avisa que não é a cotação do contrato futuro. O ajuste oficial do último pregão do contrato vigente (brapi `/api/v2/futures/quote`) aparece como informação extra.
O pregão da B3 respeita o calendário de feriados de 2026 e 2027.

- Menu lateral recolhível (gaveta no celular) com Mesa, Painel, Mercado, Notícias, Projeções, Conta demo, Bot, Cérebro IA, Diário e Personalizar, em rotas por hash (`#/painel`, `#/mercado`…).
- Botão de liga/desliga do dashboard: desligado, para gráfico, notícias, voz, bot e cérebro, e lembra a escolha.
- Painel personalizável: mostrar/ocultar blocos, ordem, largura e predefinições (Completo, Foco no gráfico, Notícias, Mínimo).
- Gráfico de velas ao vivo com médias, zonas de suporte e resistência, pivôs e RSI; leitura de estrutura, padrões, rompimentos e sessões.
- Até 3 cenários condicionais com entrada, stop, alvo, risco:retorno e invalidação.
- Narração por voz que liga e desliga; o chat ao vivo continua aberto.
- Notícias: dois carrosséis com imagem no Painel (recentes para a esquerda, contexto para a direita) e a tela Notícias com 6 quadros (ao vivo, 7 dias, 1 mês, 6 meses, 1 ano e termômetro).
- Calculadora de lote por plataforma: lote de CFD, contratos de WIN (R$ 0,20/ponto) e WDO (R$ 10/ponto), ações em lote de 100 + fracionário, frações de cripto.
- Agentes e skills do Kiro em `.kiro/`, memória de mercado em `.kiro/steering/memoria-mercado.md`, visual em `.kiro/skills/design-newpurotrader/SKILL.md`.

## Conta demo, projeções, bot e cérebro (só simulação)
- **Conta demo:** local, sincronizada com o servidor quando há login. Saldo inicial de US$ 10.000, ou R$ 50.000 na B3.
  - Tipos de ordem: a mercado, limite e stop. O lote sai do risco % pela especificação do contrato.
  - Gestão: zero a zero, parcial e fechamento por stop ou alvo pela máxima e mínima das velas (inclusive as que passaram com a aba fechada).
  - Custos configuráveis; métricas, curva de capital e CSV. A lógica fica em `public/js/conta/demo.js`.
- **Projeções:** cada operação congela o plano e o gráfico desenha entrada, stop, alvo e as zonas de risco e retorno em qualquer tempo gráfico, com o resultado em moeda e em R. O cenário favorecido aparece tracejado.
- **Bot** (`public/js/conta/bot.js`):
  - opera só na conta demo, com força do sinal mínima, alvo mínimo em vezes o risco, horário, máximo de posições, pausa após perdas, perda diária máxima e opção de exigir regra ativa;
  - registra o porquê de cada decisão;
  - nunca envia ordem real.
- **Cérebro** (`public/js/conta/cerebro.js`):
  - estatística do próprio histórico por ativo, tempo gráfico, sessão, viés, padrão e regra;
  - rastreia o cenário favorecido como projeção virtual;
  - só sugere com amostra mínima e nunca aplica nada sozinho.
- Os desfechos alimentam a estatística das regras em `/admin#/estudos`. Dado simulado não abre, não fecha e não conta resultado.

## Mesa de operação (tela inicial, `#/mesa`)
- **Botão direito** no gráfico (comprar, vender ou criar alerta naquele preço, linha, imagem), no ativo, nas linhas de posição e histórico, nos blocos do Painel e no resto da tela. No celular, toque longo.
- **Três colunas redimensionáveis** (arraste ou setas no separador, fica salvo): lista de ativos com preço, variação, aberto/fechado, favoritos e busca; gráfico grande; boleta e painel do bot. Embaixo do gráfico, uma gaveta recolhível com Posições, Ordens pendentes, Histórico, Diário, Log do bot e Pareceres. Abaixo de 1100 px vira uma coluna, com Comprar e Vender fixos no rodapé.
- **Boleta ligada ao gráfico:**
  - Comprar e Vender, tipo a mercado, limite ou stop, e lote pelo risco % com a especificação da plataforma.
  - Stop e alvo podem ser digitados ou arrastados no gráfico, e os dois ficam sincronizados.
  - Prévia do risco em moeda e em R, do ganho no alvo e da força do sinal, e confirmação curta antes de enviar.
  - "Usar cenário do bot", "Pedir parecer" e atalhos **B** (compra), **S** (venda) e **Esc** (cancela).
- **Painel do bot:**
  - semáforo "Operar agora: sim, esperar ou não operar" com o motivo;
  - viés, força do sinal, risco, cenário favorecido com gatilho e invalidação;
  - regras de estudo que disparam, com link para a fonte em `/admin#/estudos`, e horários de alto impacto;
  - bot automático, só na demo, com a última decisão.
- **Toda ordem guarda o que o bot dizia** (viés, força, cenário, parecer) e se você **seguiu ou contrariou** o bot. Cérebro, Histórico e Estudos comparam os dois casos.
- **No gráfico:**
  - posições e ordens com stop e alvo arrastáveis e o P&L ao vivo na linha;
  - Zero a zero e Fechar direto na linha;
  - marcas de entrada e saída nas velas;
  - 1, 2 ou 4 gráficos com ativos ou tempos diferentes.
- **Estudos ligados à Mesa:** cada regra mostra as operações em que disparou, com o desfecho. "Ver no gráfico" abre a Mesa na vela exata (`#/mesa?s=...&tf=...&t=...`).
- **Em todo o site:**
  - barra superior com plataforma, ativo atual e preço, comandos, liga/desliga, voz e perfil;
  - paleta de comandos com **Ctrl+K**, toasts discretos e tema escuro de alto contraste;
  - a tela Ajustes também configura a Mesa.

## Relatório semanal (imprimir ou PDF)
A tela `#/relatorio` abre pelo Diário ou pela paleta. Ela mostra a semana escolhida: operações, acerto, resultado, R médio, quantas seguiram o plano, a curva da semana, "você e o bot" (seguiu, contrariou, sem sinal), o resultado por ativo, as etiquetas, o que escapou do plano, os pareceres e a lista de operações com as notas. O botão **Imprimir ou salvar em PDF** usa o navegador, e a versão impressa sai em fundo branco, sem o menu. Operações do replay não entram.

## Metas e disciplina (conta demo)
No Diário você define as metas: risco máximo por operação, número máximo de operações por dia e perda máxima do dia.
- **Seguir o plano:** a operação abriu com stop, o risco ficou dentro da meta e o stop nunca foi afastado da entrada depois de abrir (aproximar para proteger vale).
- **O que aparece:** o status de hoje, a tabela por semana (quantas seguiram o plano, dias acima do limite, o que escapou) e um ranking das **suas** semanas por disciplina.
- **O que não entra:** o lucro nunca entra na pontuação. Arriscar mais ou operar mais não sobe nada.
- **Na boleta da Mesa:** um aviso aparece quando o risco passa da meta, quando você chega ao limite de operações ou quando a perda do dia passa do limite. A boleta não bloqueia: a decisão continua sua.

## Replay de mercado (na Mesa)
O ícone de replay no cabeçalho do gráfico reproduz um dia passado vela a vela, a 0,5, 1, 2 ou 5 velas por segundo. **Espaço** toca ou pausa e **→** avança uma vela.
- A leitura do bot de cada vela é calculada só com as velas até ela, sem nada do futuro (rota `/api/replay?symbol=&tf=&dia=`).
- Você opera pela mesma boleta numa **conta de replay** separada, que não mistura com a conta demo, o cérebro nem os Estudos.
- Ordens, stop e alvo andam com as velas do replay. Dado simulado não opera.

## Backtest das regras de estudo
Em `/admin#/estudos`, o botão **Rodar backtest** escolhe um ativo e um tempo gráfico. O motor refaz a leitura a cada vela do histórico e avalia cada regra com as mesmas condições do site.
- **Simulação:** entrada no fechamento da vela, stop de 1 ATR e alvo de 2 ATR, com até 30 velas. Stop e alvo na mesma vela contam como stop.
- **Sobreposição:** um sinal novo da mesma regra só conta depois que o anterior resolve.
- **Regra de filtro:** acerta quando a operação que ela bloquearia daria prejuízo.
- **Relatório por regra:** sinais, acerto, expectativa (R médio), total de R e rebaixamento máximo, com aviso de amostra pequena.
- **Limites:** sem custos nem slippage, e dado simulado é marcado como sem valor. Resultado passado não garante resultado futuro.

## Calendário econômico
- Fonte pública e gratuita: a semana atual do ForexFactory em JSON (`nfs.faireconomy.media`, troque com `CALENDARIO_URL`), com cache de 1 hora. Se a fonte cair, o site usa a última cópia boa; sem nenhuma cópia, volta para os horários fixos.
- Os eventos são filtrados pelas moedas que mexem com cada ativo (USD para quase tudo, EUR no EUR/USD, BRL na B3 e no USD/BRL). A rota é `/api/calendario?symbol=`.
- Os eventos de alto impacto aparecem no gráfico como linhas verticais, também no futuro, à direita da última vela. Entram no semáforo do painel do bot, que manda esperar a 30 minutos de um evento, e no parecer da IA.

## Clareza, voz e análise própria
- **ⓘ em cada card** (preço, viés, leitura, cenários, chat, calculadora, notícias, termômetro, sessões, conta demo, bot, cérebro, estudos, projeções, Operar agora e Minha análise): balão com o que o card diz agora, em linguagem simples, e como usar. Abre com o mouse, com Enter ou Espaço e com toque; fecha com Esc; nunca cobre o gráfico. Os textos ficam em `public/js/comum/explica.js`.
- **Números sem mistério:** "Força do sinal: Fraca, Moderada ou Forte" (com a barra e o número pequeno), "Risco baixo, médio ou alto" pela distância do stop em ATR e pelo risco:retorno, e o risco:retorno escrito como "para cada R$ 1 arriscado, alvo de R$ 2,10". Cenários com alvo menor que 1,5 vez o risco aparecem como **fracos**, em cinza, atrás de "Ver mais".
- **Resumo falado** a cada vela fechada que muda a leitura e a cada abertura ou fechamento de sessão: horário e sessão, viés e força, gatilho, risco, stop e invalidação. Exemplo: "Londres abriu. Ouro com viés de compra moderado. Entrada só com fechamento acima de 4.120; risco médio, stop em 4.108."
- **O Escritório** (`/escritorio`): o nosso prédio em 3D, onde cada pessoa da equipe é um bot com a própria conta demo. Você vê o prédio inteiro, escolhe o andar para entrar e abre o **computador** de cada um: gráfico, histórico de operações e o porquê de cada uma. TVs nas salas mostram cada operação ao vivo, e a equipe aprende com os seus vídeos e e-books, lidos no seu computador sem subir para o site. Botão direito abre as opções. Um andar por função (Sala do Head no topo, Mesa de Operações, Research com o debate, Risco e Controle, Lounge e a Recepção no térreo, que liga e desliga cada mercado e cada andar), nos mercados MT5, B3, Cripto (Binance) e Nasdaq, telão com o resultado do dia, resultado do dia com a curva, ficha de cada pessoa e personalização. Cada trader tem cérebro (aprende por contexto na demo), um debate altista x baixista antes de cada ideia e um painel de graduação para a conta real. Com o workflow **Escritório 24h** do GitHub Actions a equipe trabalha a cada ~5 min mesmo com o site fechado. Contas MT5 suas entram pelo EA de relatório (somente leitura). Guia: [docs/ESCRITORIO.md](docs/ESCRITORIO.md).
- **Voz ElevenLabs** (opcional) nos resumos, pela rota `POST /api/tts`, com cache e limite diário no admin. Sem chave ou com erro, usa a voz do navegador. Variáveis `ELEVENLABS_API_KEY` e `ELEVENLABS_VOICE_ID` (veja [docs/SETUP_ACESSO.md](docs/SETUP_ACESSO.md)).
- **Minha análise** (tecla A): marque entrada, stop e alvo no gráfico (linhas arrastáveis, compra ou venda) e clique em **Pedir parecer da IA**. `POST /api/parecer` responde **Boa, Arriscada ou Ruim** com motivos ✓ e ✗: zonas a favor ou contra, estrutura, risco:retorno, stop em ATR, sessão e liquidez, horários de dados e notícias de alto impacto, regras de estudo ativas e conflito com o cenário favorecido. Com `ANTHROPIC_API_KEY`, o Claude só redige o texto final; o veredito é sempre das regras. **Testar na conta demo** abre a posição com esses níveis. O desfecho de cada parecer entra no Cérebro.
- **Primeiro carregamento:** o casco e os esqueletos aparecem antes dos dados; configuração e snapshot saem em paralelo; conta demo, bot, cérebro, diário, carrossel e parecer só carregam quando a tela ou o bloco abre; o gráfico redesenha uma vez por quadro.

## Gráfico à vista (Fase 6)
- Em 1280×720 o gráfico inteiro aparece sem rolar, com pelo menos 60% da altura da tela.
  - Operar agora ocupa uma linha só e os ativos ficam numa faixa fina.
  - As sessões viram uma faixa recolhível com o resumo (hora, sessões abertas, aviso).
  - Os tempos gráficos ficam no cabeçalho do gráfico.
- Ferramentas de desenho numa barra vertical de ícones à esquerda do gráfico, com dica no mouse e no foco. Alerta, PNG e Tela cheia viram ícones no canto superior direito.
- HUD do preço compacto, com o selo da fonte numa linha. O gráfico reserva a faixa do HUD, então as velas não ficam embaixo dele. Abaixo de 1100 px o HUD vai para cima do gráfico.
- Eixo do tempo em horário de Brasília, com rótulos em horários redondos. Quando o dia muda aparece a data em destaque (ex.: "qui 18"); no D1, o mês.
- brapi: 429 de frequência pausa 1 minuto, 429 de cota do plano pausa 5 minutos, e 429 de requisição simultânea só tenta de novo. Cada caso tem mensagem própria.
  - O selo mostra só "Ao vivo, Yahoo Finance (reserva), atraso de cerca de 15 min"; o detalhe técnico fica no tooltip.
  - Os chips da B3 mostram preço e variação vindos de uma única chamada `/api/quote/PETR4,VALE3,...`, com cache de 60 s (rota `/api/cotacoes`).
- Sistema visual com espaçamento de 4/8/12/16/24/32 e cards em superfície em vez de borda. Números usam fonte tabular maior, o ciano fica só para estado ativo, e as transições duram 150 ms.

## Mercado direto e ferramentas
- **Operar agora:** barra de favoritos (estrela no ativo) com atalhos de teclado **1 a 9** e link direto, por exemplo `#/mercado?p=b3&s=WDO&tf=M5`.
- Cada ativo mostra **aberto ou fechado**, a sessão atual e quanto falta para abrir ou fechar. O botão **Mercado aberto agora** lista o que está aberto e destaca o ativo com mais liquidez no momento (`/api/mercados`).
- O site lembra o último ativo e o tempo gráfico de cada plataforma.
- Gráfico: OHLC e variação no cursor; linha horizontal, linha de tendência e retângulo salvos por ativo; régua; tela cheia; exportar PNG; viés do H1 (ou D1) ao lado do tempo gráfico atual.
- **Alertas de preço** com som e notificação do navegador (só depois de você permitir). Funcionam com a página aberta.
- **Diário:** nota e tags em cada operação da conta demo e relatório semanal (resultado, acerto, R médio, por tag e por ativo).
- **PWA:** dá para instalar o site. O service worker guarda só o casco (HTML, CSS, JS, ícones), nunca dados de mercado, `/api` ou `/admin`.
- Tema de fonte maior e tela de atalhos (tecla **?**). `/api/health` informa se o servidor está de pé.

## Estudos (regras com fonte)
- `biblioteca/fontes.json` e `biblioteca/regras.json` (esquema versionado, validado em `server/estudos/schema.js`).
- Cada regra tem condição objetiva que o motor avalia (`server/engine/regras.js`).
  - **Ativa:** vira fator da confluência, com a fonte no porquê, ou filtro que bloqueia o cenário.
  - **Em teste:** aparece só como observação.
- `/admin#/estudos`:
  - totais e linha do tempo das fontes;
  - acertos e erros reais de cada regra, com aviso de amostra pequena;
  - promoção para ativa só com amostra mínima e por ação do admin;
  - importador de JSON com prévia.
- As 12 regras do repositório são **exemplos** (marcadas como tal) e começam em teste.

## Acesso e admin
- Entrada animada da vela-P, tela **Entrar / Pedir acesso** e vídeo do dia depois de entrar.
- Painel em `/admin`: Acessos, Vídeo do dia, Dashboard (vale para todos), Motores, Agentes e skills, Auditoria.
- O login só liga com `SESSION_SECRET` e `ADMIN_PASSWORD` no ambiente. Sem eles o site fica aberto e o admin, só leitura.
- Contas e configurações ficam no Supabase (`SUPABASE_URL`, `SUPABASE_SERVICE_KEY`) ou, sem ele, num arquivo local.
- Passo a passo e segurança: [docs/SETUP_ACESSO.md](docs/SETUP_ACESSO.md). Migração: `supabase/migrations/0001_acesso.sql`.

O site **não envia ordens**. Ele lê o mercado; quem decide e clica é o trader.

## Rodar

Requisito: Node 22 ou mais novo. Não há dependências para instalar.

```bash
cp .env.example .env      # preencha as chaves (veja abaixo)
npm start                 # http://localhost:8080
npm run demo              # força dados simulados, para testar sem chaves
npm test                  # 237 testes (motor, plataformas, brapi, notícias, preferências, acesso, estudos, demo, ferramentas, clareza, parecer, voz e API)
```

## Acessibilidade (WCAG 2.2 AA)
O CI roda o axe-core com as regras WCAG 2.0, 2.1 e 2.2 nível A e AA em todas as telas (1440 e 390 px), na tela de acesso, nas 8 seções do admin e nos diálogos (paleta, replay). O teste falha com qualquer violação.
- **Teclado:** tudo funciona sem mouse. Os separadores da Mesa mudam de largura pelas setas e informam o valor (`aria-valuenow`). As abas da gaveta trocam pelas setas. Esc fecha balões, diálogos e a confirmação da boleta.
- **Leitor de tela:**
  - balões ⓘ ligados por `aria-describedby`;
  - toasts e prévias em regiões `aria-live`;
  - o gráfico (canvas) tem uma descrição atualizada com ativo, preço, estrutura, viés e força do sinal;
  - tabelas e listas que rolam recebem foco e nome.
- **Reflow:** nada pede rolagem lateral em 320 px (WCAG 1.4.10).
- **Contraste:** o tema escuro passa no nível AA, e há um tema de alto contraste em Ajustes.

## Desempenho (Core Web Vitals)
Medido no Chromium da sandbox com 300 ms de latência em cada `/api` e a CPU 4 vezes mais lenta. O teste de navegador do CI confere os limites (LCP < 2,5 s, CLS < 0,1, INP < 200 ms) na Mesa, em 1440 e 390 px, e no Painel.

| Tela | LCP | CLS | INP |
|---|---|---|---|
| Mesa 1440 | 1,34 s | 0,038 | 56 ms |
| Mesa 390 | 1,27 s | 0,070 | 48 ms |
| Painel 1440 | 0,61 s | 0,012 | 48 ms |
| Notícias 1440 | 1,05 s | 0,014 | 40 ms |
| Diário 1440 | 0,71 s | 0,007 | 24 ms |

## Testes de navegador (CI)
`.github/workflows/ci.yml` roda em cada push e PR. Primeiro `npm test`; depois instala o Playwright só no CI (fora do `package.json`) e roda `npm run test:e2e`. Os testes cobrem:
- a Mesa;
- a boleta: confirmação com B, Esc, posição, zero a zero e fechar;
- o bot automático e a paleta Ctrl+K;
- o login (pedido de acesso, aprovação no admin, entrada e senha errada);
- o admin (Motores > Voz e Estudos).

Para rodar no seu computador: `npm i --no-save playwright && npx playwright install chromium && npm run test:e2e`.

## Publicar na Vercel

1. Em https://vercel.com/new clique em **Import** no repositório `NewPuroTrader`.
2. Deixe o Framework Preset como **Other**. O `vercel.json` já define tudo (pasta `public/`, função `api/index.js`, testes no build).
3. Em **Environment Variables** adicione `TWELVEDATA_API_KEY`, `FINNHUB_API_KEY`, `ALPHAVANTAGE_API_KEY`, `NDX_PROXY=QQQ` e, se quiser, `BRAPI_TOKEN` (segunda fonte da B3) e `ANTHROPIC_API_KEY` (chat livre).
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
| `BRAPI_TOKEN` (opcional) | brapi.dev como fonte principal de toda a B3 e das notícias da B3 | brapi só para PETR4, VALE3 e ITUB4; o resto vem do Yahoo Finance; se tudo falhar, modo simulado |
| `BRAPI_PLANO` (opcional) | intervalo mínimo entre consultas: `gratuito` 60 s, `startup` 30 s, `pro` 15 s | `gratuito` |
| `ANTHROPIC_API_KEY` | chat livre com Claude e texto do parecer | chat e parecer respondem por regras |
| `ESCRITORIO_TOKEN` (opcional, 24+ caracteres) | contas MT5 suas no Escritório, enviadas pelo EA `mql5/NewPuroTrader_Relatorio.mq5` | o Escritório mostra só os robôs de conta demo; também é o token do turno 24 h (o mesmo valor vai no secret do GitHub Actions) |
| `ELEVENLABS_API_KEY` e `ELEVENLABS_VOICE_ID` (opcionais) | voz ElevenLabs nos resumos importantes | voz do navegador |

BTC, ETH e SOL usam a Binance, sem chave. A B3 tenta a brapi.dev, depois o Yahoo Finance. As notícias da B3 vêm da brapi (`/api/v2/news` e `/api/v2/news/market`, com imagem quando a notícia tem) e, se faltar, do RSS do Google Notícias. O indicador no topo mostra a fonte que respondeu e o atraso; se a brapi falhar (401, 403, 429 ou 5xx), o motivo aparece em português ao passar o mouse. Quando uma fonte falha, o indicador no topo mostra **Simulado, sem dados reais** (em amarelo) e os quadros de notícia mostram **exemplo**; dado simulado nunca aparece como real.

## Estrutura

Onde fica cada coisa e em que ordem tudo acontece (abrir o site, chegar um preço, enviar uma ordem): **[docs/MAPA_DO_CODIGO.md](docs/MAPA_DO_CODIGO.md)**.

```
api/index.js            função única da Vercel
vercel.json             configuração da Vercel
server/
  index.js              servidor local (SSE ao vivo + estáticos)
  config.js             ativos, timeframes, chaves (.env)
  platforms.js          plataformas, ativos e contratos (MT5, B3, Cripto, Nasdaq)
  rotas/                rotas da API (locais e Vercel)
  acesso/               login, senhas, sessão e configuração do admin
  feeds/                preços: Binance, Twelve Data, B3 (brapi.dev → Yahoo) e simulador
  engine/               leitura do gráfico, sessões, risco, mercados abertos e parecer
  snapshot.js           análise sem estado (Vercel)
  replay.js             um dia passado, vela a vela
  news/                 notícias, impacto, imagens de capa e calendário econômico
  ia/                   chat (Claude ou regras) e voz ElevenLabs
  estudos/              biblioteca de regras e backtest
  escritorio/           contas MT5 e estado do turno 24 h
  personalidades/       radar de falas que mexem com o mercado
  store/                onde os dados ficam: Supabase ou arquivo JSON
public/                 site (HTML, CSS, JS puro, gráfico em canvas)
  js/site/              casco do site: abertura, menu, dados ao vivo, chat, notícias, voz
  js/mesa/              tela Mesa: lista, boleta, painel do bot, gaveta, replay
  js/conta/             conta demo, bot, cérebro, metas, diário e relatório
  js/grafico/           velas e "Minha análise"
  js/ferramentas/       favoritos, desenho, alertas e atalhos
  js/escritorio/        o Escritório 3D
  js/admin/             painel do admin
  js/comum/             funções e textos usados por todos
  sw.js                 service worker (só o casco do site)
scripts/                turno 24 h do Escritório
test/                   testes do motor, da API e das ligações entre módulos
test-e2e/               testes no navegador
docs/                   mapa do código, acesso, estudos e Escritório
.kiro/agents/           agentes do Kiro
.kiro/skills/           skills do Kiro
.kiro/steering/         memória de mercado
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
