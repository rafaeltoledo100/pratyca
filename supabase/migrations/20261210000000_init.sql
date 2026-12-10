-- Prátyca · esquema inicial (multi-clínica)
-- Cada linha de dado de clínica carrega clinic_id e é protegida por RLS:
-- um usuário só enxerga as clínicas das quais é membro.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------
create type public.member_role as enum ('admin', 'profissional', 'recepcao', 'financeiro');
create type public.specialty as enum ('psicologia', 'fonoaudiologia', 'terapia_ocupacional', 'psiquiatria');
create type public.appointment_status as enum ('agendada', 'confirmada', 'realizada', 'falta', 'cancelada');
create type public.appointment_modality as enum ('presencial', 'online');
create type public.record_kind as enum ('anamnese', 'evolucao', 'plano_terapeutico', 'adendo');
create type public.document_kind as enum ('laudo', 'atestado', 'pedido_exame', 'relatorio', 'receituario', 'termo', 'outro');
create type public.entry_type as enum ('entrada', 'saida', 'repasse');
create type public.entry_recurrence as enum ('fixa', 'pontual');

-- ---------------------------------------------------------------------------
-- Clínicas e membros
-- ---------------------------------------------------------------------------
create table public.clinics (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  cnpj text,
  phone text,
  address text,
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  created_at timestamptz not null default now()
);

create table public.memberships (
  clinic_id uuid not null references public.clinics (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.member_role not null default 'profissional',
  created_at timestamptz not null default now(),
  primary key (clinic_id, user_id)
);
create index on public.memberships (user_id);

-- Funções de apoio às políticas. SECURITY DEFINER evita recursão de RLS em memberships.
create or replace function public.is_member(p_clinic uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.memberships m where m.clinic_id = p_clinic and m.user_id = auth.uid());
$$;

create or replace function public.has_role(p_clinic uuid, p_roles public.member_role[])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.memberships m
    where m.clinic_id = p_clinic and m.user_id = auth.uid() and m.role = any (p_roles)
  );
$$;

-- ---------------------------------------------------------------------------
-- Cadastros da clínica
-- ---------------------------------------------------------------------------
create table public.professionals (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  full_name text not null,
  specialty public.specialty not null,
  council_number text,               -- CRP, CRFa, CREFITO, CRM
  repasse_percent numeric(5,2) not null default 50 check (repasse_percent between 0 and 100),
  color text not null default '#1F5BFF',
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index on public.professionals (clinic_id);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id) on delete cascade,
  name text not null,
  description text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index on public.rooms (clinic_id);

create table public.patients (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id) on delete cascade,
  full_name text not null check (length(trim(full_name)) > 0),
  birth_date date,
  cpf text,
  phone text,
  email text,
  insurance text,                    -- convênio ou "Particular"
  allergies text,
  notes text,
  active boolean not null default true,
  lgpd_consent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.patients (clinic_id, full_name);

create table public.guardians (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id) on delete cascade,
  patient_id uuid not null references public.patients (id) on delete cascade,
  full_name text not null,
  relationship text,                 -- mãe, pai, avó...
  phone text,
  email text,
  cpf text,
  financial_responsible boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.guardians (patient_id);

-- ---------------------------------------------------------------------------
-- Agenda
-- ---------------------------------------------------------------------------
create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id) on delete cascade,
  patient_id uuid not null references public.patients (id) on delete cascade,
  professional_id uuid not null references public.professionals (id) on delete restrict,
  room_id uuid references public.rooms (id) on delete set null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status public.appointment_status not null default 'agendada',
  modality public.appointment_modality not null default 'presencial',
  price numeric(12,2),
  notes text,
  created_by uuid references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index on public.appointments (clinic_id, starts_at);
create index on public.appointments (professional_id, starts_at);

-- Impede dois atendimentos ativos no mesmo horário para o mesmo profissional ou a mesma sala.
create or replace function public.check_appointment_conflict()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.status in ('cancelada') then
    return new;
  end if;
  if exists (
    select 1 from public.appointments a
    where a.id <> new.id
      and a.clinic_id = new.clinic_id
      and a.status <> 'cancelada'
      and tstzrange(a.starts_at, a.ends_at) && tstzrange(new.starts_at, new.ends_at)
      and (a.professional_id = new.professional_id or (new.room_id is not null and a.room_id = new.room_id))
  ) then
    raise exception 'Conflito de horário: profissional ou sala já ocupados neste horário'
      using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger appointments_conflict
before insert or update of starts_at, ends_at, professional_id, room_id, status on public.appointments
for each row execute function public.check_appointment_conflict();

-- ---------------------------------------------------------------------------
-- Prontuário
-- ---------------------------------------------------------------------------
-- Modelos: clinic_id nulo = modelo padrão do Prátyca, disponível a todas as clínicas.
create table public.clinical_templates (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid references public.clinics (id) on delete cascade,
  specialty public.specialty not null,
  kind public.record_kind not null,
  name text not null,
  fields jsonb not null default '[]'::jsonb,   -- [{ "key": "...", "label": "..." }]
  created_at timestamptz not null default now()
);

create table public.clinical_records (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id) on delete cascade,
  patient_id uuid not null references public.patients (id) on delete cascade,
  professional_id uuid references public.professionals (id) on delete set null,
  appointment_id uuid references public.appointments (id) on delete set null,
  parent_id uuid references public.clinical_records (id) on delete restrict,  -- adendo a um registro assinado
  kind public.record_kind not null,
  specialty public.specialty not null,
  template_id uuid references public.clinical_templates (id) on delete set null,
  content jsonb not null default '{}'::jsonb,
  author_id uuid references auth.users (id) default auth.uid(),
  signed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.clinical_records (patient_id, created_at desc);

-- Registro assinado não pode ser alterado nem apagado (apenas complementado com adendo).
create or replace function public.protect_signed_records()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if old.signed_at is not null then
      raise exception 'Registro assinado não pode ser excluído' using errcode = 'P0001';
    end if;
    return old;
  end if;
  if old.signed_at is not null then
    raise exception 'Registro assinado não pode ser alterado; crie um adendo' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end $$;

create trigger clinical_records_protect
before update or delete on public.clinical_records
for each row execute function public.protect_signed_records();

-- ---------------------------------------------------------------------------
-- Documentos
-- ---------------------------------------------------------------------------
create table public.document_templates (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid references public.clinics (id) on delete cascade,
  kind public.document_kind not null,
  name text not null,
  body text not null,               -- com marcadores {PACIENTE}, {DATA}...
  created_at timestamptz not null default now()
);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id) on delete cascade,
  patient_id uuid not null references public.patients (id) on delete cascade,
  professional_id uuid references public.professionals (id) on delete set null,
  template_id uuid references public.document_templates (id) on delete set null,
  kind public.document_kind not null,
  title text not null,
  body text,
  file_path text,                   -- arquivo no Storage (bucket privado "documentos")
  issued_at timestamptz not null default now(),
  created_by uuid references auth.users (id) default auth.uid()
);
create index on public.documents (patient_id, issued_at desc);

-- ---------------------------------------------------------------------------
-- Financeiro
-- ---------------------------------------------------------------------------
create table public.financial_entries (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id) on delete cascade,
  type public.entry_type not null,
  recurrence public.entry_recurrence not null default 'pontual',
  category text,
  description text not null,
  amount numeric(12,2) not null check (amount >= 0),
  due_date date not null default current_date,
  paid_at date,
  payment_method text,
  patient_id uuid references public.patients (id) on delete set null,
  professional_id uuid references public.professionals (id) on delete set null,
  appointment_id uuid references public.appointments (id) on delete set null,
  created_by uuid references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index on public.financial_entries (clinic_id, due_date);

-- ---------------------------------------------------------------------------
-- Trilha de auditoria (LGPD): quem criou, alterou ou excluiu dados sensíveis.
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id bigint generated always as identity primary key,
  clinic_id uuid,
  user_id uuid default auth.uid(),
  table_name text not null,
  record_id uuid,
  action text not null,
  at timestamptz not null default now()
);
create index on public.audit_log (clinic_id, at desc);

create or replace function public.audit_row()
returns trigger language plpgsql security definer set search_path = public as $$
declare r record;
begin
  r := case when tg_op = 'DELETE' then old else new end;
  insert into public.audit_log (clinic_id, table_name, record_id, action)
  values (r.clinic_id, tg_table_name, r.id, lower(tg_op));
  return null;
end $$;

create trigger audit_patients after insert or update or delete on public.patients
for each row execute function public.audit_row();
create trigger audit_clinical_records after insert or update or delete on public.clinical_records
for each row execute function public.audit_row();
create trigger audit_documents after insert or update or delete on public.documents
for each row execute function public.audit_row();
create trigger audit_financial after insert or update or delete on public.financial_entries
for each row execute function public.audit_row();

-- ---------------------------------------------------------------------------
-- Cadastro de nova clínica: quem cria vira administrador.
-- ---------------------------------------------------------------------------
create or replace function public.create_clinic(p_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Não autenticado';
  end if;
  insert into public.clinics (name) values (p_name) returning id into v_id;
  insert into public.memberships (clinic_id, user_id, role) values (v_id, auth.uid(), 'admin');
  return v_id;
end $$;

-- Perfil criado automaticamente no cadastro.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', new.email));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.clinics enable row level security;
alter table public.profiles enable row level security;
alter table public.memberships enable row level security;
alter table public.professionals enable row level security;
alter table public.rooms enable row level security;
alter table public.patients enable row level security;
alter table public.guardians enable row level security;
alter table public.appointments enable row level security;
alter table public.clinical_templates enable row level security;
alter table public.clinical_records enable row level security;
alter table public.document_templates enable row level security;
alter table public.documents enable row level security;
alter table public.financial_entries enable row level security;
alter table public.audit_log enable row level security;

-- Clínicas
create policy clinics_select on public.clinics for select using (public.is_member(id));
create policy clinics_update on public.clinics for update using (public.has_role(id, '{admin}'));

-- Perfis: o próprio e os colegas de clínica
create policy profiles_select on public.profiles for select using (
  id = auth.uid() or exists (
    select 1 from public.memberships a join public.memberships b on a.clinic_id = b.clinic_id
    where a.user_id = auth.uid() and b.user_id = profiles.id
  )
);
create policy profiles_update on public.profiles for update using (id = auth.uid());

-- Membros: todos veem a equipe; só admin gerencia
create policy memberships_select on public.memberships for select using (public.is_member(clinic_id));
create policy memberships_write on public.memberships for all
  using (public.has_role(clinic_id, '{admin}')) with check (public.has_role(clinic_id, '{admin}'));

-- Cadastros operacionais: toda a equipe lê; admin e recepção escrevem
create policy professionals_select on public.professionals for select using (public.is_member(clinic_id));
create policy professionals_write on public.professionals for all
  using (public.has_role(clinic_id, '{admin}')) with check (public.has_role(clinic_id, '{admin}'));

create policy rooms_select on public.rooms for select using (public.is_member(clinic_id));
create policy rooms_write on public.rooms for all
  using (public.has_role(clinic_id, '{admin}')) with check (public.has_role(clinic_id, '{admin}'));

create policy patients_select on public.patients for select using (public.is_member(clinic_id));
create policy patients_insert on public.patients for insert
  with check (public.has_role(clinic_id, '{admin,recepcao,profissional}'));
create policy patients_update on public.patients for update
  using (public.has_role(clinic_id, '{admin,recepcao,profissional}'))
  with check (public.has_role(clinic_id, '{admin,recepcao,profissional}'));
create policy patients_delete on public.patients for delete using (public.has_role(clinic_id, '{admin}'));

create policy guardians_select on public.guardians for select using (public.is_member(clinic_id));
create policy guardians_write on public.guardians for all
  using (public.has_role(clinic_id, '{admin,recepcao,profissional}'))
  with check (public.has_role(clinic_id, '{admin,recepcao,profissional}'));

create policy appointments_select on public.appointments for select using (public.is_member(clinic_id));
create policy appointments_write on public.appointments for all
  using (public.has_role(clinic_id, '{admin,recepcao,profissional}'))
  with check (public.has_role(clinic_id, '{admin,recepcao,profissional}'));

-- Prontuário: somente admin e profissionais (recepção e financeiro não leem dados clínicos)
create policy clinical_templates_select on public.clinical_templates for select
  using (clinic_id is null or public.is_member(clinic_id));
create policy clinical_templates_write on public.clinical_templates for all
  using (clinic_id is not null and public.has_role(clinic_id, '{admin,profissional}'))
  with check (clinic_id is not null and public.has_role(clinic_id, '{admin,profissional}'));

create policy clinical_records_select on public.clinical_records for select
  using (public.has_role(clinic_id, '{admin,profissional}'));
create policy clinical_records_insert on public.clinical_records for insert
  with check (public.has_role(clinic_id, '{admin,profissional}') and author_id = auth.uid());
create policy clinical_records_update on public.clinical_records for update
  using (public.has_role(clinic_id, '{admin,profissional}') and author_id = auth.uid())
  with check (public.has_role(clinic_id, '{admin,profissional}') and author_id = auth.uid());
create policy clinical_records_delete on public.clinical_records for delete
  using (public.has_role(clinic_id, '{admin,profissional}') and author_id = auth.uid());

create policy document_templates_select on public.document_templates for select
  using (clinic_id is null or public.is_member(clinic_id));
create policy document_templates_write on public.document_templates for all
  using (clinic_id is not null and public.has_role(clinic_id, '{admin,profissional}'))
  with check (clinic_id is not null and public.has_role(clinic_id, '{admin,profissional}'));

create policy documents_select on public.documents for select
  using (public.has_role(clinic_id, '{admin,profissional}'));
create policy documents_write on public.documents for all
  using (public.has_role(clinic_id, '{admin,profissional}'))
  with check (public.has_role(clinic_id, '{admin,profissional}'));

-- Financeiro: admin e financeiro
create policy financial_select on public.financial_entries for select
  using (public.has_role(clinic_id, '{admin,financeiro}'));
create policy financial_write on public.financial_entries for all
  using (public.has_role(clinic_id, '{admin,financeiro}'))
  with check (public.has_role(clinic_id, '{admin,financeiro}'));

-- Auditoria: somente leitura para admin
create policy audit_select on public.audit_log for select using (public.has_role(clinic_id, '{admin}'));

-- ---------------------------------------------------------------------------
-- Modelos padrão do Prátyca
-- ---------------------------------------------------------------------------
insert into public.clinical_templates (clinic_id, specialty, kind, name, fields) values
(null, 'psicologia', 'evolucao', 'Evolução · Psicologia', '[{"key":"demanda","label":"Demanda trazida na sessão"},{"key":"intervencoes","label":"Intervenções e técnicas utilizadas"},{"key":"observacoes","label":"Observações clínicas"},{"key":"encaminhamentos","label":"Encaminhamentos / tarefas"}]'),
(null, 'fonoaudiologia', 'evolucao', 'Evolução · Fonoaudiologia', '[{"key":"objetivos","label":"Objetivos trabalhados"},{"key":"atividades","label":"Atividades e estímulos"},{"key":"desempenho","label":"Desempenho (fala, linguagem, deglutição)"},{"key":"orientacoes","label":"Orientações à família"}]'),
(null, 'terapia_ocupacional', 'evolucao', 'Evolução · Terapia ocupacional', '[{"key":"habilidades","label":"Habilidades trabalhadas (AVDs, motricidade, sensorial)"},{"key":"recursos","label":"Recursos e materiais"},{"key":"resposta","label":"Resposta do paciente"},{"key":"orientacoes","label":"Orientações para casa"}]'),
(null, 'psiquiatria', 'evolucao', 'Evolução · Psiquiatria', '[{"key":"estado_mental","label":"Exame do estado mental"},{"key":"medicacoes","label":"Medicações em uso / ajustes"},{"key":"efeitos","label":"Efeitos adversos relatados"},{"key":"conduta","label":"Conduta e retorno"}]'),
(null, 'psicologia', 'anamnese', 'Anamnese · Psicologia', '[{"key":"queixa","label":"Queixa principal"},{"key":"historico","label":"Histórico da queixa"},{"key":"familia","label":"Contexto familiar e social"},{"key":"saude","label":"Saúde e medicações"},{"key":"expectativas","label":"Expectativas com o atendimento"}]'),
(null, 'fonoaudiologia', 'anamnese', 'Anamnese · Fonoaudiologia', '[{"key":"queixa","label":"Queixa principal"},{"key":"gestacao","label":"Gestação e parto"},{"key":"desenvolvimento","label":"Desenvolvimento neuropsicomotor e de linguagem"},{"key":"escola","label":"Escola"},{"key":"saude","label":"Saúde (otites, audição, alergias)"}]'),
(null, 'terapia_ocupacional', 'anamnese', 'Anamnese · Terapia ocupacional', '[{"key":"queixa","label":"Queixa principal"},{"key":"desenvolvimento","label":"Desenvolvimento motor"},{"key":"sensorial","label":"Perfil sensorial"},{"key":"avds","label":"Atividades de vida diária"},{"key":"rotina","label":"Rotina e escola"}]'),
(null, 'psiquiatria', 'anamnese', 'Anamnese · Psiquiatria', '[{"key":"queixa","label":"Queixa e história da doença atual"},{"key":"antecedentes","label":"Antecedentes psiquiátricos e médicos"},{"key":"medicacoes","label":"Medicações prévias e atuais"},{"key":"familia","label":"História familiar"},{"key":"habitos","label":"Hábitos (sono, substâncias)"}]'),
(null, 'psicologia', 'plano_terapeutico', 'Plano terapêutico', '[{"key":"objetivos","label":"Objetivos"},{"key":"estrategias","label":"Estratégias"},{"key":"frequencia","label":"Frequência e duração"},{"key":"reavaliacao","label":"Data de reavaliação"}]'),
(null, 'fonoaudiologia', 'plano_terapeutico', 'Plano terapêutico', '[{"key":"objetivos","label":"Objetivos"},{"key":"estrategias","label":"Estratégias"},{"key":"frequencia","label":"Frequência e duração"},{"key":"reavaliacao","label":"Data de reavaliação"}]'),
(null, 'terapia_ocupacional', 'plano_terapeutico', 'Plano terapêutico', '[{"key":"objetivos","label":"Objetivos"},{"key":"estrategias","label":"Estratégias"},{"key":"frequencia","label":"Frequência e duração"},{"key":"reavaliacao","label":"Data de reavaliação"}]'),
(null, 'psiquiatria', 'plano_terapeutico', 'Plano terapêutico', '[{"key":"objetivos","label":"Objetivos"},{"key":"estrategias","label":"Conduta medicamentosa e não medicamentosa"},{"key":"frequencia","label":"Frequência de retorno"},{"key":"reavaliacao","label":"Data de reavaliação"}]');

insert into public.document_templates (clinic_id, kind, name, body) values
(null, 'atestado', 'Atestado de comparecimento', 'Atesto que {PACIENTE} esteve em atendimento nesta clínica em {DATA}, das {HORA_INICIO} às {HORA_FIM}.'),
(null, 'laudo', 'Laudo de avaliação', E'Declaro, para os devidos fins, que {PACIENTE}, nascido(a) em {NASCIMENTO}, foi submetido(a) a avaliação em {DATA}.\n\nResultados: \n\nConclusão: '),
(null, 'pedido_exame', 'Solicitação de exame', E'Solicito para {PACIENTE} a realização de: \n\nIndicação clínica: '),
(null, 'relatorio', 'Relatório de acompanhamento', E'{PACIENTE} está em acompanhamento nesta clínica desde {INICIO}.\n\nObjetivos atuais: \n\nEvolução observada: \n\nOrientações: '),
(null, 'receituario', 'Receituário simples', E'Para: {PACIENTE}\n\nUso oral:\n'),
(null, 'termo', 'Termo de consentimento LGPD', 'Eu, {RESPONSAVEL}, autorizo {CLINICA} a tratar os dados pessoais e de saúde de {PACIENTE} exclusivamente para fins de atendimento, conforme a Lei 13.709/2018 (LGPD).');
