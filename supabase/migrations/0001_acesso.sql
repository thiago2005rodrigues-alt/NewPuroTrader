-- newpurotrader · 0001 acesso, admin, vídeos e auditoria
-- Todas as tabelas com RLS ligada e SEM política pública: só a service role (servidor) lê e grava.
-- Não aplique pelo app: a migração é aplicada manualmente (SQL Editor do Supabase ou CLI).

create extension if not exists pgcrypto;

create table if not exists public.usuarios (
  id            uuid primary key default gen_random_uuid(),
  nome          text not null unique check (nome = lower(nome) and nome ~ '^[a-z0-9_]{3,20}$'),
  senha_hash    text not null,
  status        text not null default 'pendente' check (status in ('pendente', 'aprovado', 'bloqueado')),
  criado_em     timestamptz not null default now(),
  aprovado_em   timestamptz,
  ultimo_acesso timestamptz
);
create index if not exists usuarios_status_idx on public.usuarios (status);

create table if not exists public.config_admin (
  chave         text primary key,
  valor         jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now()
);

create table if not exists public.videos (
  id            uuid primary key default gen_random_uuid(),
  titulo        text not null check (char_length(titulo) between 2 and 120),
  caminho       text not null,          -- caminho no bucket "videos" ou link https
  data_exibicao date not null,
  pulavel       boolean not null default false,
  criado_em     timestamptz not null default now()
);
create index if not exists videos_data_idx on public.videos (data_exibicao desc);

create table if not exists public.auditoria (
  id      bigint generated always as identity primary key,
  quando  timestamptz not null default now(),
  ator    text not null,
  acao    text not null,
  detalhe jsonb
);
create index if not exists auditoria_quando_idx on public.auditoria (quando desc);

-- Dados por usuário usados pelas próximas fases (conta demo, projeções, cérebro, diário, desenhos)
create table if not exists public.dados_usuario (
  usuario       text not null,
  chave         text not null,
  valor         jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now(),
  primary key (usuario, chave)
);

alter table public.usuarios      enable row level security;
alter table public.config_admin  enable row level security;
alter table public.videos        enable row level security;
alter table public.auditoria     enable row level security;
alter table public.dados_usuario enable row level security;
-- Nenhuma policy é criada de propósito: anon e authenticated não acessam nada.

revoke all on public.usuarios, public.config_admin, public.videos, public.auditoria, public.dados_usuario from anon, authenticated;

-- Bucket privado para os vídeos (até 100 MB, só mp4 e webm)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('videos', 'videos', false, 104857600, array['video/mp4', 'video/webm'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
