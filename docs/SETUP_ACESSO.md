# Acesso, admin e vídeo do dia: configuração

## Como funciona
- **Modo aberto (padrão):** sem `SESSION_SECRET` e `ADMIN_PASSWORD`, o site fica aberto como antes. O painel `/admin` abre só para leitura e avisa que está em modo aberto. Assim um deploy nunca tranca o dono para fora.
- **Login ativo:** com as duas variáveis, o site pede conta.
  - Quem não tem conta faz o pedido em **Pedir acesso** e espera o admin aprovar.
  - O admin entra em `/admin` com `ADMIN_USER` e `ADMIN_PASSWORD`.

## Variáveis (Vercel → Settings → Environment Variables, nos três ambientes, depois Redeploy)
| Variável | Obrigatória para | Como gerar |
|---|---|---|
| `SESSION_SECRET` | login | texto aleatório longo, por exemplo `openssl rand -base64 48`. Trocar desconecta todo mundo |
| `ADMIN_PASSWORD` | login e admin | senha forte, só sua (12+ caracteres) |
| `ADMIN_USER` | opcional | nome do admin; padrão `admin` |
| `SUPABASE_URL` | guardar contas de verdade | Supabase → Project Settings → API → Project URL |
| `SUPABASE_SERVICE_KEY` | guardar contas de verdade | Supabase → Project Settings → API → `service_role` (secreta, nunca no front) |
| `ELEVENLABS_API_KEY` | opcional: voz ElevenLabs nos resumos | elevenlabs.io → Profile → API Keys (secreta, fica só no servidor) |
| `ELEVENLABS_VOICE_ID` | opcional: voz ElevenLabs nos resumos | elevenlabs.io → Voices → escolha uma voz que fale português → Copy voice ID |

Sem as duas da ElevenLabs, a narração usa a voz do navegador. Com elas, só os resumos importantes (vela fechada que muda a leitura e abertura ou fechamento de sessão) vão para a ElevenLabs.
- O limite diário de caracteres e o modelo (Flash v2.5 ou Multilingual v2) ficam em `/admin` → **Motores → Voz**, que também mostra o uso do dia.
- Cada áudio fica em cache pelo hash do texto: na memória da instância e, com Supabase, no bucket privado `tts` (migração `0002_tts.sql`). Texto repetido não gasta caracteres.
- Sem chave, limite estourado ou erro da ElevenLabs, o navegador troca sozinho para a própria voz.

Sem Supabase, contas, configurações e vídeos ficam num arquivo local.
- **No seu computador** (`.data/store.json`) isso funciona bem.
- **Na Vercel** o arquivo fica em `/tmp`, que **some** quando a instância reinicia. O admin mostra esse aviso.

## Passos do dono
1. Crie um projeto no Supabase (plano grátis serve).
2. Copie a URL e a chave `service_role`.
3. Cadastre as 5 variáveis na Vercel e faça **Redeploy**.
4. A migração `supabase/migrations/0001_acesso.sql` será aplicada pelo Claude (ou cole no SQL Editor do Supabase). Ela cria:
   - as tabelas `usuarios`, `config_admin`, `videos`, `auditoria` e `dados_usuario`, com RLS ligada e sem política pública;
   - o bucket privado `videos` (até 100 MB, mp4 e webm).
5. Aplique também `supabase/migrations/0002_tts.sql` (bucket privado `tts` para o cache da voz).
6. Opcional: cadastre `ELEVENLABS_API_KEY` e `ELEVENLABS_VOICE_ID` e faça **Redeploy**.
7. Abra `/admin`, entre e aprove os pedidos em **Acessos**.

## Segurança
- **Senha:** guardada com `scrypt` e salt aleatório. A comparação é em tempo constante.
- **Sessão:** cookie `HttpOnly`, `Secure` (em https) e `SameSite=Lax`, assinado com HMAC-SHA256 pelo `SESSION_SECRET`, válido por 7 dias.
  - Redefinir a senha invalida as sessões antigas do usuário.
  - Bloquear tira o acesso na próxima consulta (até 30 s).
- **Tentativas de login:** 5 falhas em 10 min, por IP e por usuário, bloqueiam por 10 min.
  - Credencial errada recebe sempre a mesma mensagem genérica.
  - "Pendente" e "bloqueado" só aparecem depois da senha certa.
- **Voz:** a `ELEVENLABS_API_KEY` só existe no servidor. A rota `/api/tts` nunca devolve a chave nem o corpo de erro da ElevenLabs (só o código HTTP), e o admin mostra apenas se ela está configurada.
- **CSRF:** todo POST exige o cabeçalho `X-NPT: 1`, e a API não libera CORS.
- **Cabeçalhos:** CSP (só scripts do próprio site; fontes do Google; imagens e vídeos https), `X-Content-Type-Options`, `Referrer-Policy`, `frame-ancestors 'none'`.
- **Cache:** com login ativo, os dados de mercado não vão para o cache público da CDN.
- **Vídeos:**
  - O navegador do admin envia o arquivo direto ao Storage por uma URL assinada (não passa pelo limite de corpo da Vercel).
  - Para assistir, o servidor gera uma URL assinada de 1 hora.
