-- Fase 5: cache dos áudios da voz ElevenLabs.
-- Bucket privado "tts" (só a service role do servidor lê e grava; o navegador recebe o áudio pela rota /api/tts).
-- O uso diário de caracteres fica em public.config_admin, chave 'tts_uso' (tabela criada na 0001).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tts', 'tts', false, 1048576, array['audio/mpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
