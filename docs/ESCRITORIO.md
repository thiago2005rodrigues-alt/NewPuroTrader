# O Escritório (`/escritorio`)

Um escritório em 3D isométrico onde cada **robô é um agente** que opera a própria conta. Inspirado nos painéis de "firma" de robôs, no visual ciano do newpurotrader.

## O que tem na tela

| Parte | O que mostra |
|---|---|
| **Andares** (topo) | Um andar por plataforma: 01 MetaTrader 5 (USD), 02 B3 (BRL), 03 Cripto (USD). Cada andar soma só a própria moeda. |
| **Fechados hoje** | Soma do resultado realizado do andar no dia (horário de Brasília). Troque para **Abertos** (resultado das posições abertas agora) ou **Ambos**. |
| **Bancadas** | **Scalpers** (M1/M5, risco 0,5%, alvo de 1,2× o risco), **Daytraders** (M15/H1, risco 1%, alvo de 1,5×), **Holders** (H4/D1, risco 1%, alvo de 2×). |
| **Robôs** | Em operação (posição ou ordem aberta): sentado na bancada, digitando. Em descanso: no lounge (sinuca, pingue-pongue, sofá, café). Acima de cada um: número, nome e resultado do dia. |
| **Telão** | Resultado do dia do andar com a curva em degraus, em aberto, lançamentos, semana e agentes operando. A faixa acima passa o resultado de cada agente. |
| **Mural** (clique no telão ou em "Fechado hoje") | Curva do dia com dica por mouse, toque ou setas do teclado, aba de drawdown, maior e menor resultado, DD máximo e tabela por agente. |
| **Painel do agente** (clique no robô ou na lista) | Equity, fechado hoje, semana, total, a última decisão com o motivo, curva do agente, últimos movimentos e **Personalizar personagem**: nome, número, cor, bancada, ativo, tempo gráfico, ligar ou desligar, zerar a conta demo e demitir. |
| **Contratar** | Até 12 agentes por andar. |
| **Música, efeitos e foto** | Música lo-fi gerada no navegador, efeito sonoro quando um agente fecha no alvo ou no stop, e a foto do escritório em PNG. |

## A equipe e o comitê (os 90% que o escritório faz sozinho)

Cada robô tem uma função de mesa profissional, com skill, entradas, saídas e métrica (veja o painel de cada um):

| Sala | Função | O que faz |
|---|---|---|
| Research | **Repórter de Mercado** | Lê as notícias ao vivo, separa as de alto impacto e marca quem falou. |
| Research | **Analista de Personalidades** | Cruza a fala de hoje com o histórico da mesma pessoa e leva para você aprovar. |
| Research | **Analista Técnico** | Estrutura, zonas, padrões e cenário favorecido com gatilho e invalidação. |
| Research | **Economista-chefe** | Sessões, calendário, janelas de dado forte e mercado fechado. |
| Diretoria | **Estrategista (PM)** | Junta tudo numa ideia com tese, entrada, stop e alvo, e escolhe o trader. |
| Risco e Controle | **Gestor de Risco** | Aprova ou veta: exposição do andar, mesmo ativo em dois robôs, perda do dia, alvo mínimo. |
| Risco e Controle | **Compliance** | Só demo, mercado aberto, sem janela de dado forte, respeita a autonomia. |
| Risco e Controle | **Controller** | Confere o resultado e fecha o relatório do andar a cada 10 min. |
| Diretoria | **Quant** | Mede traders e regras e sugere ajustes, que só valem se você aplicar. |
| Diretoria | **Coach de Performance** | Dá a dopamina: descanso, XP e pausas de revisão. |
| Execução | **Traders** (Scalpers, Daytraders, Holders) | Executam as ideias liberadas na conta demo, sempre com stop. |

Fluxo a cada vela fechada: **Técnico → Estrategista → Risco → Compliance → (você, se precisar) → Trader → Controller**. Ideia vetada vira "sombra": se ela teria batido o stop, o veto salvou dinheiro e quem vetou é recompensado.

## A rédea: Caixa do Head (os seus 10%)

- **Autonomia Manual**: toda ideia espera você.
- **Autonomia 90%** (padrão): o escritório decide sozinho e só sobe para você o que tem **fala de personalidade aprovada contra**, **força abaixo de 50** ou quando o Gestor de Risco ou o Compliance estão no descanso.
- **Autonomia Total na demo**: decide tudo, sempre passando por risco e compliance.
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
- Descansando, o robô vai para o lounge com ☕ e os minutos no rótulo. Se quem faltar for o técnico ou o estrategista, aquela vela fica sem ideia. Se for o risco ou o compliance, a ideia sobe para você.

## Como os robôs operam

- Cada robô usa o **mesmo motor de leitura do site** (estrutura, zonas, padrões, regras ativas dos Estudos) e o **mesmo bot da conta demo**, com o filtro e o risco do estilo da bancada.
- Ele decide **uma vez por vela fechada**: entra só no cenário favorecido, com a força mínima e o alvo mínimo do estilo, e respeita a pausa por perdas seguidas e a perda diária máxima.
- Toda operação tem stop. Stop e alvo são conferidos vela a vela, inclusive nas velas que passaram com a aba fechada.
- **Os robôs trabalham enquanto o escritório está aberto** (a Vercel não mantém processo ligado). Ao voltar, eles conferem stop e alvo do que ficou aberto.
- Dinheiro simulado (US$ 10.000 por agente no MT5 e na Cripto, R$ 50.000 na B3). Se a fonte de preço cair, o aviso amarelo de **dados simulados** aparece.
- Com login ativo, os agentes ficam salvos na sua conta (`/api/dados/escritorio`). Sem login, ficam no navegador.

## Colocar as suas contas MT5 no escritório (somente leitura)

O EA `mql5/NewPuroTrader_Relatorio.mq5` lê o histórico da sua conta e manda ao site o saldo, o patrimônio e o resultado de cada operação fechada. Ele **não abre, não fecha e não altera ordens**. A conta aparece como um robô de visor dourado, marcado "MT5 real" ou "MT5 demo".

1. Na Vercel, em **Settings → Environment Variables**, cadastre `ESCRITORIO_TOKEN` com um texto aleatório de 32 caracteres ou mais (nos três ambientes) e faça **Redeploy**.
2. No MT5: **Ferramentas → Opções → Expert Advisors**, marque **Permitir WebRequest para as URLs listadas** e adicione `https://newpurotrader.vercel.app` (ou o seu domínio).
3. Copie `NewPuroTrader_Relatorio.mq5` para a pasta `MQL5/Experts` (Arquivo → Abrir pasta de dados), compile no MetaEditor (F7) e arraste o EA para qualquer gráfico da conta.
4. Nas entradas do EA, cole o mesmo `ESCRITORIO_TOKEN` e escolha apelido, bancada (`scalpers`, `daytraders` ou `holders`), número e cor.
5. O EA envia a cada 30 segundos. Se a conta parar de enviar por mais de 5 minutos, o painel do agente avisa "relatório atrasado".

Segurança: o token é comparado em tempo constante e nunca sai do servidor; o login inteiro da conta não aparece no site (só os 4 últimos dígitos); são guardados até 20 contas e 35 dias de operações.

## Limites, sem rodeio

- Resultado passado, de robô ou de gente, não garante resultado futuro. Os números do escritório mostram o que aconteceu, inclusive as perdas.
- O site não executa ordens em corretora real. Para um robô operar dinheiro de verdade, ele precisa rodar dentro do seu MT5 (um EA de execução), na sua conta e sob sua responsabilidade. Recomendamos testar meses em demo antes.
- Administrar dinheiro de terceiros ou vender sinais e robôs no Brasil tem regras da CVM. Para uso próprio, na sua conta, não se aplica.
