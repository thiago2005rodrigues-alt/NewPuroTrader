# Mapa do código

Leia assim: primeiro **onde fica cada coisa**, depois **a ordem em que tudo acontece**. Cada arquivo começa com uma ou duas linhas que dizem para que ele serve.

## 1. Quero mexer em… abra…

| Assunto | Arquivo |
|---|---|
| Botões Comprar e Vender, prévia, confirmação | `public/js/mesa/boleta.js` |
| O que acontece quando a ordem é enviada | `public/js/conta/boleta.js` |
| Contas de lote, stop, alvo, custos e lucro | `public/js/conta/demo.js` |
| Execução de ordem, stop e alvo conforme o preço anda | `public/js/conta/acompanhar.js` |
| Quando o bot entra ou não entra | `public/js/conta/bot.js` (regras) e `public/js/conta/robo.js` (disparo) |
| O que o cérebro aprende | `public/js/conta/cerebro.js` |
| Metas e disciplina | `public/js/conta/disciplina.js` (conta) e `public/js/conta/telas/metas.js` (tela) |
| Desenho das velas | `public/js/grafico/velas.js` |
| "Minha análise" e parecer | `public/js/grafico/parecer.js` e `server/engine/parecer.js` |
| Replay de um dia passado | `public/js/mesa/replay.js` e `server/replay.js` |
| Viés, zonas, cenários e força do sinal | `server/engine/analysis.js` |
| Preços (Binance, Twelve Data, B3) | `server/feeds/` |
| Notícias e calendário | `public/js/site/noticias.js`, `public/js/site/calendario.js` e `server/news/` |
| Textos dos balões ⓘ | `public/js/comum/explica.js` |
| Narração por voz | `public/js/site/voz.js`, `public/js/site/resumo-falado.js` e `server/ia/tts.js` |
| Login, senha e permissões | `server/acesso/` e `public/js/site/acesso.js` |
| Uma rota da API | `server/rotas/index.js` (lista) e `server/rotas/mercado.js` |
| Ativos, plataformas e contratos | `server/platforms.js` |
| Botão direito (menu) | `public/js/comum/menu-contexto.js` (o menu), `public/js/site/menus.js` (o que aparece no site) e `public/js/escritorio/tela/menus.js` (no Escritório) |
| Computador do funcionário e o porquê das operações | `public/js/escritorio/tela/computador.js` (tela) e `porqueDa` em `public/js/escritorio/equipe.js` (o que é guardado) |
| O prédio visto de fora e as pessoas | `public/js/escritorio/cena/exterior.js` e `criarPessoa` em `public/js/escritorio/cena/pecas.js` |
| TVs com as operações ao vivo | `public/js/escritorio/tela/teloes.js` (quem aparece) e `pintarOperacao` em `public/js/escritorio/cena/telas.js` (o desenho) |
| Estudos: vídeos e e-books da equipe | `public/js/escritorio/conhecimento.js` (as técnicas e o voto na decisão), `public/js/escritorio/estudo/` (ler arquivo, transcrever vídeo, achar as lições) e `public/js/escritorio/tela/estudo.js` (janela) |
| Cores e aparência | `public/css/style.css` (índice no começo do arquivo) |

## 2. Pastas do site (`public/js/`)

| Pasta | O que tem | Começa em |
|---|---|---|
| `site/` | casco do site: abertura, menu, dados ao vivo, chat, notícias, voz | `site/inicio.js` |
| `mesa/` | tela Mesa: lista, gráfico, boleta, painel do bot, gaveta, replay | `mesa/index.js` |
| `conta/` | conta demo, bot, cérebro, metas, diário e relatório | `conta/index.js` |
| `conta/telas/` | só o desenho das telas da conta | `conta/telas/index.js` |
| `grafico/` | velas e "Minha análise" | |
| `ferramentas/` | favoritos, desenho, alertas, atalhos, diário | `ferramentas/index.js` |
| `escritorio/` | o Escritório 3D (`tela/` é a página, `cena/` é o prédio) | `escritorio/inicio.js` |
| `admin/` | painel do admin | `admin/admin.js` |
| `comum/` | funções usadas por todos | |

Nomes que se repetem:
- **`inicio.js`** é o arquivo que liga tudo daquela parte.
- **`index.js`** é a porta de entrada: quem está fora da pasta importa dele.
- **`estado.js`** guarda os dados daquela parte.
- **`app`**, na conta e na Mesa, é o que o site entrega a elas: estado, gráfico, avisos e chamada à API.

A Mesa e a conta só são baixadas quando usadas. Quem as carrega é `site/modulos.js`.

## 3. Ordem: abrir o site

1. `index.html` carrega `site/inicio.js`.
2. `boot()` pede a sessão e a configuração ao mesmo tempo. Se o login é obrigatório e a pessoa não entrou, mostra a tela de acesso e para aqui.
3. `start()` mostra o casco: barra, menu e blocos vazios.
4. `init()` liga cada parte e chama `route()`, que abre a tela do endereço (`#/mesa`, `#/painel`…).
5. `switchTo()` escolhe o ativo e começa a receber dados.
6. A conta demo e a Mesa são carregadas, se estiverem em uso.

## 4. Ordem: chega um preço ou uma vela

Tudo em `site/aovivo.js`. No computador os dados chegam sozinhos (SSE); na Vercel o navegador consulta de tempos em tempos.

**Análise nova:**

1. O gráfico recebe as velas (`chart.setData`).
2. A leitura é redesenhada: viés, força e cenários (`renderAnalysis`).
3. A conta demo confere ordens, stop e alvo (`conta/acompanhar.js`).
4. Se fechou uma vela nova, o cérebro registra o cenário e **depois** o bot decide se entra.
5. A Mesa atualiza a boleta, o painel do bot e a gaveta.
6. O resumo falado sai, se a leitura mudou.

**Só o preço mudou:** gráfico → preço na tela → stop e alvo da conta demo → Mesa → alertas de preço.

Dado simulado não executa, não fecha e não conta resultado.

## 5. Ordem: a vida de uma ordem

Tudo é simulação: **nenhuma ordem vai para corretora**.

```
preencher → prévia → confirmar → enviar → [esperar o preço] → posição aberta → fechar → registrar
```

| # | Etapa | Função | Arquivo |
|---|---|---|---|
| 1 | Preencher a boleta ou arrastar as linhas no gráfico | `daLinha`, `planoBoleta` | `mesa/boleta.js` |
| 2 | Prévia: lote pelo risco %, perda e ganho | `previaOrdem` | `conta/boleta.js` |
| 3 | Pedir confirmação (B compra, S vende, Esc cancela) | `pedirConfirmacao` | `mesa/boleta.js` |
| 4 | Enviar e guardar o que o bot dizia na hora | `enviarOrdem` | `conta/boleta.js` |
| 5a | **A mercado:** abre a posição na hora | `openPosition` | `conta/demo.js` |
| 5b | **Limite ou stop:** fica em Ordens até o preço chegar | `placeOrder` | `conta/demo.js` |
| 6 | A cada vela ou preço: executa a ordem, confere stop e alvo | `processCandles`, `processLive` | `conta/demo.js` |
| 7 | Ajustar: mover linhas, zero a zero, cancelar | `moverLinha`, `zeroAZero`, `cancelarOrdem` | `conta/boleta.js` |
| 8 | Fechar à mão | `fecharPos` | `conta/boleta.js` |
| 9 | Avisar e registrar no cérebro e nos Estudos | `handleEvents` | `conta/acompanhar.js` |

- O fechamento à mão não entra na estatística do cérebro nem dos Estudos: só stop e alvo contam.
- No replay a boleta é a mesma, mas a conta é outra. `contaEmUso()`, em `mesa/estado.js`, escolhe entre demo e replay.

## 6. Ordem: um pedido à API

`server/index.js` (computador) e `api/index.js` (Vercel) chamam a mesma função, `handleApi`, em `server/rotas/index.js`:

1. Confere o cabeçalho de segurança `X-NPT`.
2. Lê o corpo do pedido.
3. Dados do usuário (`/api/dados/...`).
4. Rotas públicas: `health`, `mercados`, `config`, `public-config`.
5. Escritório, personalidades, estudos e contas. Cada um confere a própria permissão.
6. Rotas de mercado (`server/rotas/mercado.js`): exigem login, se ele estiver ativo.

Para criar uma rota de mercado, inclua uma linha em `ROTAS_DE_MERCADO`.

## 7. Ordem: um ciclo do Escritório

`escritorio/motor.js`, a cada 5 segundos:

1. Busca o radar de personalidades e as notícias.
2. Busca as velas dos ativos do andar.
3. `turnoAndar()`, em `turno.js`: o comitê analisa, debate e decide.
4. Mostra os avisos, salva e redesenha.

No modo 24 h, o passo 3 roda no GitHub Actions (`scripts/escritorio-turno.mjs`) com o mesmo `turno.js`, e a página só mostra o resultado.

## 8. Ao criar ou mover um arquivo do site

- Inclua o arquivo em `CASCO`, em `public/sw.js`, e aumente a versão do cache.
- Se a abertura do site usa o arquivo, inclua também um `modulepreload` em `public/index.html`.
- `npm test` avisa se faltar algum dos dois, ou se uma porta de entrada não exportar o que é usado.
