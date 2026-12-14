-- Assistente Vi (WhatsApp): horário de funcionamento, configuração da Vi, conversas e mensagens.
-- O webhook do WhatsApp grava com a chave de serviço (ignora RLS); a equipe só lê pela RLS.

-- Horário de funcionamento por dia da semana (0 = domingo ... 6 = sábado).
-- Formato: {"1": ["08:00", "18:00"], ...}; dia ausente = fechado.
alter table public.clinics
  add column if not exists business_hours jsonb not null default
    '{"1":["08:00","18:00"],"2":["08:00","18:00"],"3":["08:00","18:00"],"4":["08:00","18:00"],"5":["08:00","18:00"]}'::jsonb,
  add column if not exists timezone text not null default 'America/Sao_Paulo';

-- Configuração da Vi: os campos de "Configure seu agente", guardados como JSON.
create table public.vi_config (
  clinic_id uuid primary key references public.clinics (id) on delete cascade,
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) default auth.uid()
);

-- Uma conversa por telefone por clínica.
create table public.wa_conversations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id) on delete cascade,
  phone text not null,                 -- só dígitos, com DDI (ex.: 5511999998888)
  contact_name text,                   -- nome do perfil no WhatsApp
  patient_id uuid references public.patients (id) on delete set null,
  status text not null default 'vi'
    check (status in ('vi', 'aguardando_secretaria', 'secretaria', 'encerrada')),
  handoff_reason text,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (clinic_id, phone)
);
create index on public.wa_conversations (clinic_id, last_message_at desc);

create table public.wa_messages (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id) on delete cascade,
  conversation_id uuid not null references public.wa_conversations (id) on delete cascade,
  direction text not null check (direction in ('in', 'out', 'acao')),
  author text not null default 'paciente' check (author in ('paciente', 'vi', 'secretaria', 'sistema')),
  body text not null,
  wa_message_id text unique,           -- id da Meta: evita processar a mesma mensagem duas vezes
  meta jsonb,
  created_at timestamptz not null default now()
);
create index on public.wa_messages (conversation_id, created_at);

alter table public.vi_config enable row level security;
alter table public.wa_conversations enable row level security;
alter table public.wa_messages enable row level security;

create policy vi_config_select on public.vi_config for select using (public.is_member(clinic_id));
create policy vi_config_write on public.vi_config for all
  using (public.has_role(clinic_id, '{admin}')) with check (public.has_role(clinic_id, '{admin}'));

create policy wa_conversations_select on public.wa_conversations for select
  using (public.has_role(clinic_id, '{admin,recepcao}'));
create policy wa_conversations_update on public.wa_conversations for update
  using (public.has_role(clinic_id, '{admin,recepcao}')) with check (public.has_role(clinic_id, '{admin,recepcao}'));

create policy wa_messages_select on public.wa_messages for select
  using (public.has_role(clinic_id, '{admin,recepcao}'));

-- Ações da Vi na agenda ficam na auditoria (user_id nulo = Vi).
create trigger audit_appointments after insert or update or delete on public.appointments
for each row execute function public.audit_row();
