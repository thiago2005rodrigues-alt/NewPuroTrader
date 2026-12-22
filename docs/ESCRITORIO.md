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
