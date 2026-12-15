-- Prátyca · atualização para as telas do protótipo (dezembro/2026)
-- Menus por usuário, dados e horário da clínica, cadastro completo de paciente,
-- carteira de pacientes por profissional, agenda com recorrência e pagamento,
-- formulários de prontuário com tipos de campo e configuração do agente IA.

-- ---------------------------------------------------------------------------
-- Menus permitidos por usuário
-- ---------------------------------------------------------------------------
-- Menus: inicio, agenda, pacientes, prontuario, documentos, equipe, financeiro, agente, config.
-- Visão geral ("inicio") é sempre liberada. Admin tem sempre todos.
alter table public.memberships add column if not exists menus text[];

create or replace function public.default_menus(p_role public.member_role)
returns text[] language sql immutable as $$
  select case p_role
    when 'admin' then array['inicio','agenda','pacientes','prontuario','documentos','equipe','financeiro','agente','config']
    when 'recepcao' then array['inicio','agenda','pacientes','prontuario','documentos','equipe','agente','config']
    when 'financeiro' then array['inicio','financeiro']
    else array['inicio','agenda','prontuario','documentos']
  end;
$$;

update public.memberships set menus = public.default_menus(role) where menus is null;

create or replace function public.memberships_default_menus()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.menus is null or new.role = 'admin' then
    new.menus := public.default_menus(new.role);
  end if;
  if not ('inicio' = any (new.menus)) then
    new.menus := array_prepend('inicio', new.menus);
  end if;
  return new;
end $$;

drop trigger if exists memberships_menus on public.memberships;
create trigger memberships_menus before insert or update on public.memberships
for each row execute function public.memberships_default_menus();

alter table public.memberships alter column menus set not null;

create or replace function public.has_menu(p_clinic uuid, p_menu text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.memberships m
    where m.clinic_id = p_clinic and m.user_id = auth.uid()
      and (m.role = 'admin' or p_menu = any (m.menus))
  );
$$;

-- Profissional só enxerga os próprios pacientes (carteira ou sessões com ele).
create or replace function public.my_professional_ids(p_clinic uuid)
returns setof uuid language sql stable security definer set search_path = public as $$
  select id from public.professionals where clinic_id = p_clinic and user_id = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- Clínica: dados, horário de funcionamento e logo
-- ---------------------------------------------------------------------------
alter table public.clinics
  add column if not exists tagline text,                 -- ex.: TERAPIAS INFANTIS
  add column if not exists unit_name text,               -- ex.: Unidade Centro
  add column if not exists email text,
  add column if not exists logo_url text,
  -- business_hours também é criada pela migração da assistente Vi (20261214); aqui fica idempotente.
  add column if not exists business_hours jsonb not null default
    '{"1":["08:00","18:00"],"2":["08:00","18:00"],"3":["08:00","18:00"],"4":["08:00","18:00"],"5":["08:00","18:00"]}'::jsonb,
  add column if not exists session_minutes int not null default 50 check (session_minutes between 10 and 240);
-- business_hours: chave = dia da semana (0 domingo … 6 sábado), valor = [abre, fecha]. Dia ausente = fechado.

-- ---------------------------------------------------------------------------
-- Profissionais: contato
-- ---------------------------------------------------------------------------
alter table public.professionals
  add column if not exists phone text,
  add column if not exists email text,
  add column if not exists cpf text;

-- ---------------------------------------------------------------------------
-- Pacientes: RG, vários telefones e endereço completo
-- ---------------------------------------------------------------------------
alter table public.patients
  add column if not exists rg text,
  add column if not exists phones text[] not null default '{}',
  add column if not exists cep text,
  add column if not exists street text,
  add column if not exists street_number text,
  add column if not exists complement text,
  add column if not exists district text,
  add column if not exists city text,
  add column if not exists state text;

-- Carteira: paciente associado a um ou mais profissionais (menu Equipe).
create table if not exists public.patient_professionals (
  clinic_id uuid not null references public.clinics (id) on delete cascade,
  patient_id uuid not null references public.patients (id) on delete cascade,
  professional_id uuid not null references public.professionals (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (patient_id, professional_id)
);
create index if not exists patient_professionals_pro on public.patient_professionals (professional_id);
alter table public.patient_professionals enable row level security;

create or replace function public.is_my_patient(p_clinic uuid, p_patient uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.memberships m
    where m.clinic_id = p_clinic and m.user_id = auth.uid() and m.role <> 'profissional'
  ) or exists (
    select 1 from public.patient_professionals pp
    where pp.patient_id = p_patient and pp.professional_id in (select public.my_professional_ids(p_clinic))
  ) or exists (
    select 1 from public.appointments a
    where a.patient_id = p_patient and a.professional_id in (select public.my_professional_ids(p_clinic))
  );
$$;

create policy patient_professionals_select on public.patient_professionals for select using (public.is_member(clinic_id));
create policy patient_professionals_write on public.patient_professionals for all
  using (public.has_menu(clinic_id, 'equipe')) with check (public.has_menu(clinic_id, 'equipe'));

-- ---------------------------------------------------------------------------
-- Agenda: recorrência e forma de pagamento
-- ---------------------------------------------------------------------------
alter table public.appointments
  add column if not exists series_id uuid,                -- sessões criadas juntas pela recorrência semanal
  add column if not exists payment_method text check (payment_method in ('pix', 'pix_parcelado', 'cartao')),
  add column if not exists installments int check (installments between 1 and 24),
  add column if not exists installment_due_day int check (installment_due_day between 1 and 31),
  add column if not exists first_due_date date,           -- Pix parcelado: vencimento da 1ª parcela
  add column if not exists paid_at timestamptz;
create index if not exists appointments_series on public.appointments (series_id);

-- Toda sessão agendada com valor gera um valor em aberto no Financeiro.
-- Cancelada: a entrada ainda não recebida sai do Financeiro.
create or replace function public.appointment_to_entry()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_name text; v_label text;
begin
  if new.status <> 'cancelada' and coalesce(new.price, 0) > 0 then
    select full_name into v_name from public.patients where id = new.patient_id;
    v_label := case new.payment_method
      when 'pix' then 'Pix valor integral'
      when 'pix_parcelado' then 'Pix parcelado · ' || coalesce(new.installments, 1) || 'x'
        || coalesce(' · venc. dia ' || new.installment_due_day, '')
      when 'cartao' then 'Cartão de crédito · ' || coalesce(new.installments, 1) || 'x'
      else null end;
    insert into public.financial_entries (clinic_id, type, recurrence, category, description, amount, due_date,
                                          payment_method, patient_id, professional_id, appointment_id, paid_at)
    values (new.clinic_id, 'entrada', 'pontual', 'Sessão', 'Sessão · ' || coalesce(v_name, 'paciente'), new.price,
            (new.starts_at at time zone 'America/Sao_Paulo')::date, v_label, new.patient_id, new.professional_id, new.id,
            (new.paid_at at time zone 'America/Sao_Paulo')::date)
    on conflict (appointment_id) where type = 'entrada' and appointment_id is not null
    do update set amount = excluded.amount, payment_method = excluded.payment_method,
                  due_date = excluded.due_date, paid_at = coalesce(financial_entries.paid_at, excluded.paid_at);
  elsif tg_op = 'UPDATE' then
    delete from public.financial_entries where appointment_id = new.id and type = 'entrada' and paid_at is null;
  end if;
  return new;
end $$;

drop trigger if exists appointments_to_entry on public.appointments;
create trigger appointments_to_entry
after insert or update of status, price, payment_method, installments, installment_due_day, starts_at, paid_at on public.appointments
for each row execute function public.appointment_to_entry();
revoke execute on function public.appointment_to_entry() from public, anon, authenticated;

-- Baixa do pagamento (secretária): marca a entrada como recebida e a sessão como confirmada.
create or replace function public.confirm_payment(p_appointment uuid, p_method text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_clinic uuid;
begin
  select clinic_id into v_clinic from public.appointments where id = p_appointment;
  if v_clinic is null or not (public.has_menu(v_clinic, 'agenda') or public.has_menu(v_clinic, 'financeiro'))
     or public.has_role(v_clinic, '{profissional}') then
    raise exception 'Sem permissão para dar baixa no pagamento' using errcode = '42501';
  end if;
  update public.appointments
     set paid_at = now(), status = case when status = 'agendada' then 'confirmada'::public.appointment_status else status end
   where id = p_appointment;
  update public.financial_entries
     set paid_at = (now() at time zone 'America/Sao_Paulo')::date,
         payment_method = coalesce(p_method, payment_method)
   where appointment_id = p_appointment and type = 'entrada';
end $$;
revoke execute on function public.confirm_payment(uuid, text) from public, anon;
grant execute on function public.confirm_payment(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Formulários de prontuário: tipos de campo e formulário padrão por especialidade
-- ---------------------------------------------------------------------------
-- fields: [{ "key": "...", "label": "...", "type": "longo|curto|escala|simnao|opcoes|data", "options": ["..."] }]
alter table public.clinical_templates
  add column if not exists is_default boolean not null default false,
  add column if not exists active boolean not null default true,
  add column if not exists based_on uuid references public.clinical_templates (id) on delete set null;
update public.clinical_templates set is_default = true where clinic_id is null and kind = 'evolucao';

-- ---------------------------------------------------------------------------
-- Agente IA (Vi): configuração por clínica em vi_config (mesma tabela da migração 20261214;
-- aqui fica idempotente). Quem tem o menu Assistente IA edita.
-- ---------------------------------------------------------------------------
create table if not exists public.vi_config (
  clinic_id uuid primary key references public.clinics (id) on delete cascade,
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) default auth.uid()
);
alter table public.vi_config enable row level security;
drop policy if exists vi_config_select on public.vi_config;
drop policy if exists vi_config_write on public.vi_config;
create policy vi_config_select on public.vi_config for select using (public.is_member(clinic_id));
create policy vi_config_write on public.vi_config for all
  using (public.has_menu(clinic_id, 'agente')) with check (public.has_menu(clinic_id, 'agente'));

-- ---------------------------------------------------------------------------
-- Políticas revistas para seguir os menus permitidos
-- ---------------------------------------------------------------------------
drop policy if exists clinics_update on public.clinics;
create policy clinics_update on public.clinics for update using (public.has_menu(id, 'config'));

drop policy if exists professionals_write on public.professionals;
create policy professionals_write on public.professionals for all
  using (public.has_menu(clinic_id, 'equipe') or public.has_menu(clinic_id, 'config'))
  with check (public.has_menu(clinic_id, 'equipe') or public.has_menu(clinic_id, 'config'));

drop policy if exists rooms_write on public.rooms;
create policy rooms_write on public.rooms for all
  using (public.has_menu(clinic_id, 'config')) with check (public.has_menu(clinic_id, 'config'));

-- Pacientes: profissional vê só os seus.
drop policy if exists patients_select on public.patients;
create policy patients_select on public.patients for select
  using (public.is_member(clinic_id) and public.is_my_patient(clinic_id, id));
drop policy if exists guardians_select on public.guardians;
create policy guardians_select on public.guardians for select
  using (public.is_member(clinic_id) and public.is_my_patient(clinic_id, patient_id));
drop policy if exists guardians_write on public.guardians;
create policy guardians_insert on public.guardians for insert with check (public.has_role(clinic_id, '{admin,recepcao,profissional}'));
create policy guardians_update on public.guardians for update using (public.has_role(clinic_id, '{admin,recepcao,profissional}') and public.is_my_patient(clinic_id, patient_id)) with check (public.has_role(clinic_id, '{admin,recepcao,profissional}'));
create policy guardians_delete on public.guardians for delete using (public.has_role(clinic_id, '{admin,recepcao,profissional}') and public.is_my_patient(clinic_id, patient_id));

-- Agenda: profissional vê só as próprias sessões; quem não tem o menu Agenda não grava.
drop policy if exists appointments_select on public.appointments;
create policy appointments_select on public.appointments for select using (
  public.is_member(clinic_id) and (
    not public.has_role(clinic_id, '{profissional}')
    or professional_id in (select public.my_professional_ids(clinic_id))
  )
);
drop policy if exists appointments_write on public.appointments;
-- (políticas separadas: uma política "for all" também liberaria a leitura)
create policy appointments_insert on public.appointments for insert with check (public.has_menu(clinic_id, 'agenda'));
create policy appointments_update on public.appointments for update using (public.has_menu(clinic_id, 'agenda')) with check (public.has_menu(clinic_id, 'agenda'));
create policy appointments_delete on public.appointments for delete using (public.has_menu(clinic_id, 'agenda'));

-- Prontuário: quem tem o menu Prontuário lê (profissional só dos próprios pacientes);
-- escrever continua restrito a admin e profissionais.
drop policy if exists clinical_records_select on public.clinical_records;
create policy clinical_records_select on public.clinical_records for select using (
  public.has_menu(clinic_id, 'prontuario') and public.is_my_patient(clinic_id, patient_id)
);

drop policy if exists clinical_templates_write on public.clinical_templates;
create policy clinical_templates_write on public.clinical_templates for all
  using (clinic_id is not null and public.has_menu(clinic_id, 'config'))
  with check (clinic_id is not null and public.has_menu(clinic_id, 'config'));

drop policy if exists documents_select on public.documents;
create policy documents_select on public.documents for select using (
  public.has_menu(clinic_id, 'documentos') and public.is_my_patient(clinic_id, patient_id)
);
drop policy if exists documents_write on public.documents;
create policy documents_insert on public.documents for insert with check (public.has_menu(clinic_id, 'documentos'));
create policy documents_update on public.documents for update using (public.has_menu(clinic_id, 'documentos') and public.is_my_patient(clinic_id, patient_id)) with check (public.has_menu(clinic_id, 'documentos'));
create policy documents_delete on public.documents for delete using (public.has_menu(clinic_id, 'documentos') and public.is_my_patient(clinic_id, patient_id));

drop policy if exists document_templates_write on public.document_templates;
create policy document_templates_write on public.document_templates for all
  using (clinic_id is not null and public.has_menu(clinic_id, 'documentos'))
  with check (clinic_id is not null and public.has_menu(clinic_id, 'documentos'));

drop policy if exists financial_select on public.financial_entries;
create policy financial_select on public.financial_entries for select using (public.has_menu(clinic_id, 'financeiro'));
drop policy if exists financial_write on public.financial_entries;
create policy financial_write on public.financial_entries for all
  using (public.has_menu(clinic_id, 'financeiro')) with check (public.has_menu(clinic_id, 'financeiro'));

-- ---------------------------------------------------------------------------
-- Logo da clínica (bucket público "logos", pasta = id da clínica)
-- ---------------------------------------------------------------------------
do $$ begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public) values ('logos', 'logos', true) on conflict (id) do nothing;
    execute $p$create policy logos_write on storage.objects for insert to authenticated
      with check (bucket_id = 'logos' and public.has_menu(((storage.foldername(name))[1])::uuid, 'config'))$p$;
    execute $p$create policy logos_update on storage.objects for update to authenticated
      using (bucket_id = 'logos' and public.has_menu(((storage.foldername(name))[1])::uuid, 'config'))$p$;
    execute $p$create policy logos_delete on storage.objects for delete to authenticated
      using (bucket_id = 'logos' and public.has_menu(((storage.foldername(name))[1])::uuid, 'config'))$p$;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Permissões das funções novas
-- ---------------------------------------------------------------------------
revoke execute on function public.memberships_default_menus() from public, anon, authenticated;
revoke execute on function public.has_menu(uuid, text) from public, anon;
revoke execute on function public.my_professional_ids(uuid) from public, anon;
revoke execute on function public.is_my_patient(uuid, uuid) from public, anon;
grant execute on function public.has_menu(uuid, text) to authenticated;
grant execute on function public.my_professional_ids(uuid) to authenticated;
grant execute on function public.is_my_patient(uuid, uuid) to authenticated;
