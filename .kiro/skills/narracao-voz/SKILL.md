---
name: narracao-voz
description: "Regras do narrador do site: o que falar, em que ordem, com que frequência, e como funciona o botão voz ligada (fala + chat) e voz desligada (só chat). Use ao mudar mensagens da IA ou o módulo de voz."
---

# Narração ao vivo

## Comportamento
- Voz ligada: cada mensagem da IA aparece no chat e é falada (Web Speech API, pt-BR). O chat continua aceitando perguntas.
- Voz desligada: as mesmas mensagens só aparecem no chat.
- Fila de fala com no máximo 3 mensagens; as mais antigas são descartadas para a voz não ficar atrasada em relação ao preço.
- Preferência salva no navegador (`localStorage npt-voice`).

## Gatilhos (`narrate()` em `server/engine/analysis.js`)
mudança de estrutura, mudança de viés, rompimento/falso rompimento novo, BOS/CHoCH novo, padrão de vela novo, RSI entrando em extremo, divergência nova, preço entrando em zona, eventos de sessão.

## Estilo
"Ouro entrou na resistência 4.136 a 4.138, três toques. Observe a vela fechar." Curto, número, condicional.

## Melhorias opcionais
Voz neural (OpenAI TTS, ElevenLabs, Azure) via rota no servidor que devolve áudio; chave no `.env`.
