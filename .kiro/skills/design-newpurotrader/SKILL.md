---
name: design-newpurotrader
description: "Sistema visual do newpurotrader: símbolo, paleta ciano escuro e grafite, tipografia Archivo, regra de flutuação, padrões do gráfico e checklist de acessibilidade. Use antes de mudar qualquer tela, cor, componente ou texto da interface."
---

# Design do newpurotrader

Direção: terminal de leitura de mercado, técnico e silencioso. O gráfico é o protagonista; o resto da tela fica quieto.
Base: skills frontend-design (Anthropic), ui-ux-pro-max, web-design-guidelines (Vercel), ui-typography (bencium) e accessibility-scan/fix (AccessLint), todas em `.kiro/skills/`.

## Símbolo
`public/assets/logo.svg`: uma vela japonesa cujo pavio é a haste da letra P. Corpo em `--cyan-700`, curva do P em `--cyan-400`, pavio em grafite.
Wordmark "newpurotrader" em minúsculas, Archivo 700 com largura 118 (`font-variation-settings: 'wdth' 118`). Sempre com `translate="no"`.

## Paleta (`public/css/style.css`, `:root`)
| Token | Hex | Uso |
|---|---|---|
| `--bg` | #05141a | fundo da página (abismo ciano) |
| `--surface` | #0a1f27 | área do gráfico, campos |
| `--raised` | #0f2c36 | cenário favorecido, caixa do chat |
| `--line` / `--line-strong` | #17343d / #24505b | divisórias, bordas em hover |
| `--ink` / `--ink-2` / `--ink-3` | #e2ecef / #a3b5bb / #7d939a | texto principal, secundário, rótulos |
| `--cyan-900` / `-700` / `-400` / `-200` | #0a4f59 / #0e7f8f / #38bfd1 / #a6e6ee | estado ativo, botões, foco, texto sobre ciano |
| `--up` / `--down` / `--warn` | #3ccf91 / #f0727a / #e2ad4f | alta, baixa, aviso |

Todos os pares de texto passam WCAG AA (menor: `--ink-3` sobre `--raised`, 4,54:1). Cor nunca é o único sinal: alta tem vela vazada e baixa cheia; direção de notícia tem texto ("Pressiona alta").

## Tipografia
Uma família: Archivo (variável em peso e largura). Largura 112–118 só no preço grande e no wordmark. Números sempre com `tabular-nums` e formato `pt-BR` (4.123,72). Sem caixa alta em rótulos, sem eyebrow acima de títulos.

## Regra de flutuação
Só flutua (blur + `--float`) o que está sobreposto e é consultado o tempo todo: o painel de preço sobre o gráfico e a caixa de pergunta do chat. Todo o resto é plano, separado por linhas finas. No celular, o painel de preço deixa de flutuar e fica acima do gráfico.

## Estrutura da página
- Barra superior: menu, marca, seletor de plataforma (select nativo), estado dos dados, narração e o botão grande de liga/desliga do dashboard.
- Menu lateral com as 8 telas; no desktop recolhe para ícones, abaixo de 900 px vira gaveta (fecha com Esc e no fundo escurecido).
- Painel em grade de 2 colunas; cada bloco tem largura normal (1 coluna) ou larga (2 colunas). Blocos: sessões, gráfico, leitura e cenários, chat, carrosséis, termômetro, calculadora, conta demo.
- Os blocos são elementos únicos que a rota move entre o Painel e a tela Mercado. Não duplique o gráfico.
- Estado dos dados sempre visível: na barra no desktop e dentro do painel do preço no celular. Simulado é sempre amarelo.

## Carrosséis de notícias
- Dois trilhos: recentes (ao vivo e 7 dias) andam para a esquerda; contexto (1 mês a 1 ano) para a direita.
- Trilho duplicado e animação de translateX até −50%; o espaço entre cartões é margem do cartão (não `gap`) para o loop não pular.
- Pausa com mouse, foco de teclado e botão Pausar/Continuar. Com `prefers-reduced-motion`, sem animação: rolagem manual com setas.
- Cartão: imagem à esquerda (placeholder ciano com a vela-P quando faltar ou quebrar), título e resumo de até 2 linhas, selo de impacto, direção, fonte e hora. A cópia do trilho fica fora do leitor de tela e do Tab.

## Movimento
Um único movimento automático: o preço pisca verde ou vermelho por 0,7 s quando muda. O ponto "ao vivo" pulsa. Nada de entrada animada de blocos. `prefers-reduced-motion` desliga tudo.

## Gráfico
Espaço livre de 120 px à direita da última vela para os rótulos das zonas ("Resistência 9×", "Suporte 7× ↺"). Rótulos que ficariam a menos de 13 px um do outro são omitidos (fica o da zona mais forte). Zonas em ciano translúcido com a borda do lado que importa.

## Checklist antes de publicar
1. `npm test` verde.
2. Capturas em 1440×1000 e 390×844 sem rolagem horizontal.
3. Foco visível em todos os controles (Tab pela página inteira).
4. Rodar a skill web-design-guidelines nos arquivos alterados e accessibility-scan na página publicada.
5. Textos: voz ativa, sentence case, `…` em carregamento, erro diz o que fazer.
