# O Escritório (`/escritorio`)

Um edifício em 3D isométrico onde cada **pessoa da equipe é um bot** que opera a própria conta demo. Inspirado nos painéis de "firma" de robôs, no visual ciano do newpurotrader.


## Como navegar

1. **O prédio inteiro** aparece primeiro, com a equipe visível pelo vidro. É só o nosso prédio, sem cidade em volta. Clique num andar (ou na placa dele) para entrar; "Ver o prédio" ou Esc volta.
2. **O computador de cada um.** Clique na pessoa ou na mesa dela: abre o gráfico que ela está olhando, o que está pensando agora e o histórico de operações. Cada operação abre com o **porquê**: a análise, o debate (a favor e contra), quem conferiu, como terminou e o que foi aprendido. As abas "Ficou de fora" e "O que aprendeu" mostram as ideias barradas e as lições. O texto completo fica nas 30 operações mais recentes de cada trader.
3. **Botão direito** (toque longo no celular, Shift+F10 no teclado): na pessoa abre computador, ficha, ligar/desligar, personalizar; no andar, entrar ou desligar a área; no resto da tela, o mesmo menu do botão **Mais** (resultado do dia, Caixa do Head, radar, lista da equipe, contratar, música e foto).

4. **TVs das salas.** Cada TV mostra uma operação ao vivo: quem está operando, compra ou venda, o resultado e o gráfico com entrada, stop e alvo. A mais nova aparece primeiro; TV livre mostra quem está analisando; com mais de cinco operações elas revezam a cada 10 segundos. Clique na TV para abrir o computador da pessoa.

**Teste demo guiado pelos bots.** Por padrão a equipe decide tudo sozinha na conta demo. Para voltar a aprovar as ideias, desmarque "Bots decidem tudo na demo" no menu Mais ou escolha outra autonomia na Caixa do Head.


## Ensinar a equipe com e-books (e, depois, vídeos)

> **Vídeo e áudio ainda desligados.** Falta no repositório a biblioteca `public/vendor/voz/transformers.min.js`, barrada pela proteção de segredos do GitHub (alarme falso). Com ela no lugar, troque `LE_VIDEO` para `true` em `public/js/escritorio/estudo/arquivos.js`. Até lá, use a legenda do vídeo.

Abra em **Mais → Ensinar a equipe** ou clique na estante do andar Research. Aceita vídeo e áudio (MP4, MOV, WEBM, MKV, MP3…), PDF com texto, EPUB, Word, texto e legenda (SRT, VTT).

- **O arquivo não sai do seu computador.** Ele é lido no navegador, aos pedaços, e descartado no fim. A fala do vídeo é transcrita ali mesmo, com o modelo aberto Whisper, baixado uma vez (uns 100 MB; mais em computador com placa de vídeo). O texto também é descartado: ficam só o nome do material e as lições.
- **O que a equipe entende.** O leitor reconhece 19 técnicas que os operadores sabem aplicar (tendência, suporte e resistência, rompimento, falso rompimento, velas, divergência, médias, volume, horário, notícias…) e os números de risco que o autor ensina. Não é uma IA que entende qualquer estratégia: técnica fora dessa lista é ignorada, e o site avisa se não achou nenhuma.
- **Como entra na decisão.** A cada ideia, as lições votam a favor ou contra no debate, com o nome do material no porquê da operação. Os limites de risco só ficam mais apertados, nunca mais soltos.
- **A prática decide.** Cada lição tem um placar na demo. Com 20 operações e média pior que −0,1 vez o risco, ela é pausada sozinha.
- **Turno 24 h.** O site manda as lições para o turno e repete enquanto a página estiver aberta, até ele confirmar. Sem banco de dados (Supabase) essa entrega pode demorar algumas voltas. As lições e o nome do material ficam no branch `escritorio-estado`, que é público se o repositório for público.
- **Sem login no site**, quem tem o link também consegue ensinar a equipe do turno 24 h.

## O edifício: um andar por função

| Andar | Quem fica | O que tem |
|---|---|---|
| **5 · Cobertura: Sala do Head** | você, o estrategista, o quant e o coach (diretoria) | sua mesa dourada com a Caixa, o telão com o dia do mercado e a vista da cidade |
| **4 · Mesa de Operações** | os traders: scalpers, daytraders e holders | as três bancadas, o telão na parede e a faixa de cotações |
| **3 · Research** | notícias, personalidades, técnico e macro na bancada de análise; Bruno (altista) e Bia (baixista) na mesa de debate | a tela do debate com a convicção de cada lado e a biblioteca de livros |
| **2 · Risco e Controle** | gestor de risco, compliance e controller | a tela de risco (perda do dia x limite de 3%, posições abertas, vetos), o cofre da conta real (bloqueada) e o alarme que pisca quando a mesa para |
| **1 · Lounge** | quem ganhou descanso (dopamina) ou foi desligado | sofás, TV, sinuca, pingue-pongue, café e cápsulas de descanso |
| **T · Térreo: Recepção** | ninguém trabalha aqui | o painel de chaves e a tela de segurança |

O **elevador** (à esquerda da tela, ou a faixa de botões no celular) leva a qualquer andar. Na tela do prédio, a placa de cada andar mostra quantas pessoas estão nele. As pessoas também usam o elevador: quem entra em descanso caminha até a porta, desce e aparece no lounge.

### Recepção: liga e desliga, longe da mesa

Na recepção ficam as chaves do prédio:
- **Escritório inteiro**: desligado, nenhum mercado abre ideia nova.
- **Cada mercado** (MetaTrader 5, B3, Cripto, Nasdaq): desliga só aquele.
- **Cada andar** (Research, Risco e Controle, Diretoria): sem research ou sem estrategista não sai ideia; sem o risco, toda ideia sobe para você aprovar.

Desligar nunca abandona posição aberta: o stop e o alvo continuam vigiados até fechar. A recepção também mostra onde o bot opera (todos em demo; conta real bloqueada), o estado da segurança (login, turno 24 h, quantos traders estão graduados) e o livro da recepção com as últimas decisões. No turno 24 h, cada chave vai pela fila do Head e vale em até 5 minutos.

## O que tem na tela

| Parte | O que mostra |
|---|---|
| **Mercados** (topo) | 01 MetaTrader 5 (USD), 02 B3 (BRL), 03 Cripto da Binance (USD) e 04 Nasdaq, com ações e ETFs dos EUA (USD). Cada mercado tem os próprios traders e soma só a própria moeda. |
| **Resultado de hoje** (cartão no topo) | Fechado + em aberto do mercado escolhido, no dia de Brasília. Clique para ver a curva, o drawdown e a tabela por trader. |
| **Bancadas** | **Scalpers** (M1/M5, risco 0,5%, alvo de 1,2× o risco), **Daytraders** (M15/H1, risco 1%, alvo de 1,5×), **Holders** (H4/D1, risco 1%, alvo de 2×). |
| **Pessoas** | Trabalhando: na mesa do andar da função, digitando. Em descanso ou desligada: desce de elevador até o lounge. Acima de cada uma: nome e resultado do dia. |
| **Telão** | Resultado do dia do andar com a curva em degraus, em aberto, lançamentos, semana e traders operando. A faixa acima passa o resultado de cada trader. |
| **Resultado do dia** (cartão do topo, telão ou menu Mais) | Curva do dia com dica por mouse, toque ou setas do teclado, aba de drawdown, maior e menor resultado, DD máximo, tabela por trader e o aviso do turno (local ou 24 h). |
| **Ficha da pessoa** (botão direito na pessoa → Ver a ficha) | Equity, fechado hoje, semana, total, a última decisão com o motivo, curva do trader, últimos movimentos e **Personalizar**: nome, número, cor, bancada, ativo, tempo gráfico, ligar ou desligar, zerar a conta demo e demitir. |
| **Contratar** | Até 12 traders por andar. |
| **Música, efeitos e foto** | Música lo-fi gerada no navegador, efeito sonoro quando um trader fecha no alvo ou no stop, e a foto do escritório em PNG. |

## A equipe e o comitê (os 90% que o escritório faz sozinho)

Cada trader tem uma função de mesa profissional, com skill, entradas, saídas e métrica (veja o painel de cada um):

| Sala | Função | O que faz |
|---|---|---|
| Research | **Repórter de Mercado** | Lê as notícias ao vivo, separa as de alto impacto e marca quem falou. |
| Research | **Analista de Personalidades** | Cruza a fala de hoje com o histórico da mesma pessoa e leva para você aprovar. |
| Research | **Analista Técnico** | Estrutura, zonas, padrões e cenário favorecido com gatilho e invalidação. |
| Research | **Economista-chefe** | Sessões, calendário, janelas de dado forte e mercado fechado. |
| Diretoria | **Estrategista (PM)** | Junta tudo numa ideia com tese, entrada, stop e alvo, e escolhe o trader. |
| Risco e Controle | **Gestor de Risco** | Aprova ou veta: exposição do andar, mesmo ativo em dois traders, perda do dia, alvo mínimo. |
| Risco e Controle | **Compliance** | Só demo, mercado aberto, sem janela de dado forte, respeita a autonomia. |
| Risco e Controle | **Controller** | Confere o resultado e fecha o relatório do andar a cada 10 min. |
| Diretoria | **Quant** | Mede traders e regras e sugere ajustes, que só valem se você aplicar. |
| Diretoria | **Coach de Performance** | Dá a dopamina: descanso, XP e pausas de revisão. |
| Execução | **Traders** (Scalpers, Daytraders, Holders) | Executam as ideias liberadas na conta demo, sempre com stop. |

Fluxo a cada vela fechada: **Técnico → Estrategista → Risco → Compliance → (você, se precisar) → Trader → Controller**. Ideia vetada vira "sombra": se ela teria batido o stop, o veto salvou dinheiro e quem vetou é recompensado.

## A rédea: Caixa do Head (os seus 10%)

- **Autonomia Manual**: toda ideia espera você.
- **Autonomia 90%**: a equipe decide sozinha e só sobe para você o que tem **fala de personalidade aprovada contra**, **notícia forte contra**, **força abaixo de 50** ou quando o Gestor de Risco ou o Compliance estão no descanso.
- **Autonomia Total na demo** (padrão): decide tudo, sempre passando por risco e compliance.
- Na Caixa você **Aprova** ou **Não aprova** ideias, falas de personalidades e sugestões do Quant. Ideia esperando há mais de 30 min expira.

## Radar de personalidades

- Registro de quem mexe no mercado: Trump, Kevin Warsh (Fed), Bessent, Lagarde, Galípolo, Haddad, Lula, Hugo Motta, Alcolumbre, Musk, Saylor, Larry Fink, Buffett, Jensen Huang, CZ e outros. Cargos mudam: o registro fica em `server/personalidades/registro.js`.
- Quando uma notícia de hoje cita alguém, o radar mostra o que o preço fez **1, 7 e 30 dias** depois das falas parecidas dessa pessoa, calculado com as velas diárias reais, junto com a leitura do mercado agora (viés e demanda de compra ou venda).
- A memória começa com falas curadas (`biblioteca/falas.json`) e cresce com cada fala que você **aprova**. Reprovar tira a fala da memória.
- Só falas aprovadas entram nas ideias, a favor ou contra.
- Correlação não é causa: no mesmo dia acontecem outras coisas. O radar mostra a estatística e você decide.

## Dopamina (recompensa o processo, não só o lucro)

- Acertou **seguindo o plano** (saiu no alvo): **10 min** de descanso, **15 min** com 1,5R ou mais e **20 min** com 2,5R ou mais, mais dopamina e XP.
- Perdeu **respeitando o stop**: sem punição, ganha um pouco de dopamina e XP de disciplina.
- Lucro **fora do plano** não ganha descanso.
- Duas perdas seguidas: pausa de revisão de 15 min.
- A equipe ganha 10 min quando uma ideia dela fecha no alvo, e o Gestor de Risco ganha quando um veto evita um stop.
- O Coach nunca deixa mais de 40% da equipe descansando ao mesmo tempo: o resto fica na fila.
- Descansando, a pessoa vai para o lounge com ☕ e os minutos no rótulo. Se quem faltar for o técnico ou o estrategista, aquela vela fica sem ideia. Se for o risco ou o compliance, a ideia sobe para você.

## Como a equipe opera

- Cada trader usa o **mesmo motor de leitura do site** (estrutura, zonas, padrões, regras ativas dos Estudos) e o **mesmo bot da conta demo**, com o filtro e o risco do estilo da bancada.
- Ele decide **uma vez por vela fechada**: entra só no cenário favorecido, com a força mínima e o alvo mínimo do estilo, e respeita a pausa por perdas seguidas e a perda diária máxima.
- Toda operação tem stop. Stop e alvo são conferidos vela a vela, inclusive nas velas que passaram com a aba fechada.
- **A equipe trabalha enquanto o escritório está aberto** (a Vercel não mantém processo ligado). Ao voltar, eles conferem stop e alvo do que ficou aberto.
- Dinheiro simulado (US$ 10.000 por trader no MT5 e na Cripto, R$ 50.000 na B3). Se a fonte de preço cair, o aviso amarelo de **dados simulados** aparece.
- Com login ativo, os traders ficam salvos na sua conta (`/api/dados/escritorio`). Sem login, ficam no navegador.

## Cérebro, debate e graduação (como cada trader aprende na demo)

- **Debate altista x baixista.** Antes de cada ideia, Bruno (pesquisador altista) e Bia (pesquisadora baixista) montam os melhores argumentos de cada lado com os fatores da confluência, as falas que você aprovou no radar e a demanda de compra x venda. Se o lado contrário chega a 65 de convicção, a ideia é descartada e o motivo fica na Caixa.
- **Cérebro de cada trader.** Toda operação fechada é guardada no contexto em que aconteceu (sessão + viés + força do sinal). Com 20 operações no mesmo contexto, o trader passa a **evitar** o que perde (expectativa abaixo de -0,1R) ou a **preferir** o que ganha (acima de +0,3R, com 5 pontos a menos de força mínima). Cada fechamento vira uma lição escrita no ficha. Dá para desligar o "aprender sozinho" de cada um; o que ele já aprendeu fica guardado.
- **Dado simulado não ensina nada.** Se a fonte de preço cair e o site usar dado simulado, aquele ativo fica parado: ninguém opera e ninguém aprende com dado falso.
- **Graduação para a conta real.** Nenhum trader vai para dinheiro real sem cumprir todos os critérios na demo: 200 operações, 30 dias, expectativa de pelo menos +0,1R, fator de lucro de 1,2, rebaixamento de no máximo 10%, as últimas 50 operações no positivo e 100% das saídas dentro do plano (stop ou alvo). Mesmo graduado, o real ainda exige um conector de corretora (ainda não existe) e a sua dupla confirmação.
- **Skills.** Cada função usa skills de trading com licença MIT (pasta `.kiro/skills`, origem em `TERCEIROS.md`) e tem o seu "cérebro" escrito em `.kiro/agents/escritorio-*.md`: missão, procedimento, o que aprende e os limites.

## Turno 24 horas (a equipe trabalha com o site fechado)

O GitHub Actions roda o workflow **Escritório 24h** a cada ~5 minutos (de graça em repositório público). Ele usa o mesmo código do navegador (`public/js/escritorio/turno.js`), busca os preços pelo próprio site (mesmas chaves e cache da Vercel) e grava o estado no branch `escritorio-estado`, sempre com um único commit. A Vercel ignora esse branch.

- Cripto (Binance, sem cota) é lido a cada turno. Ouro, câmbio e Nasdaq (Twelve Data) a cada vela ou 10 minutos, o que for maior, para caber nas 800 consultas por dia.
- Com o turno ligado, a página mostra "● Turno 24 h ligado" e só exibe o estado. Aprovar ou recusar uma ideia, decidir uma sugestão ou mudar a autonomia manda a decisão para a fila `/api/escritorio/head`; o turno aplica em até 5 minutos.
- Se o turno ficar mais de 20 minutos sem rodar, a página volta sozinha para o modo local (a equipe trabalha enquanto a página está aberta).

Para ligar, você faz uma vez (eu não mexo em senhas):
1. Na Vercel, a variável `ESCRITORIO_TOKEN` (24+ caracteres) já usada pelo EA do MT5.
2. No GitHub, em Settings → Secrets and variables → Actions, o secret `ESCRITORIO_TOKEN` com o mesmo valor. Sem login ativo no site, ele é opcional.
3. Opcional: a variável `NPT_SITE` se o endereço do site mudar.
4. Em Actions, abrir **Escritório 24h** e clicar em **Run workflow** para o primeiro turno.

A fila de decisões do Head fica no armazenamento do site. Na Vercel sem Supabase ele é temporário: uma decisão pode se perder se a instância reiniciar antes do próximo turno (ela vale por 2 dias). Com o Supabase ativo isso não acontece.

## Colocar as suas contas MT5 no escritório (somente leitura)

O EA `mql5/NewPuroTrader_Relatorio.mq5` lê o histórico da sua conta e manda ao site o saldo, o patrimônio e o resultado de cada operação fechada. Ele **não abre, não fecha e não altera ordens**. A conta aparece como um robô de visor dourado, marcado "MT5 real" ou "MT5 demo".

1. Na Vercel, em **Settings → Environment Variables**, cadastre `ESCRITORIO_TOKEN` com um texto aleatório de 32 caracteres ou mais (nos três ambientes) e faça **Redeploy**.
2. No MT5: **Ferramentas → Opções → Expert Advisors**, marque **Permitir WebRequest para as URLs listadas** e adicione `https://newpurotrader.vercel.app` (ou o seu domínio).
3. Copie `NewPuroTrader_Relatorio.mq5` para a pasta `MQL5/Experts` (Arquivo → Abrir pasta de dados), compile no MetaEditor (F7) e arraste o EA para qualquer gráfico da conta.
4. Nas entradas do EA, cole o mesmo `ESCRITORIO_TOKEN` e escolha apelido, bancada (`scalpers`, `daytraders` ou `holders`), número e cor.
5. O EA envia a cada 30 segundos. Se a conta parar de enviar por mais de 5 minutos, o ficha avisa "relatório atrasado".

Segurança: o token é comparado em tempo constante e nunca sai do servidor; o login inteiro da conta não aparece no site (só os 4 últimos dígitos); são guardados até 20 contas e 35 dias de operações.

## Limites, sem rodeio

- Resultado passado, de robô ou de gente, não garante resultado futuro. Os números do escritório mostram o que aconteceu, inclusive as perdas.
- O site não executa ordens em corretora real. Para um robô operar dinheiro de verdade, ele precisa rodar dentro do seu MT5 (um EA de execução), na sua conta e sob sua responsabilidade. Recomendamos testar meses em demo antes.
- Administrar dinheiro de terceiros ou vender sinais e robôs no Brasil tem regras da CVM. Para uso próprio, na sua conta, não se aplica.
