-- Testes de isolamento entre clínicas e de regras do prontuário.
-- Rodar após a migração (ver scripts/test-db.sh). Para no primeiro erro.
\set ON_ERROR_STOP on

grant usage on schema public to authenticated;
grant all on all tables in schema public to authenticated;
grant all on all sequences in schema public to authenticated;
-- (permissões de funções vêm das migrações)

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin.a@teste'),
  ('00000000-0000-0000-0000-00000000000b', 'admin.b@teste'),
  ('00000000-0000-0000-0000-00000000000c', 'recepcao.a@teste');

create or replace function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u::text, false);
end $$;

set role authenticated;

-- Admin A cria a clínica A, admin B a clínica B
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.create_clinic('Clínica A') as clinic_a \gset
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select public.create_clinic('Clínica B') as clinic_b \gset

-- A cadastra profissional, sala, paciente e recepção
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.memberships (clinic_id, user_id, role) values (:'clinic_a', '00000000-0000-0000-0000-00000000000c', 'recepcao');
insert into public.professionals (clinic_id, full_name, specialty) values (:'clinic_a', 'Ana Lima', 'fonoaudiologia') returning id as prof_a \gset
insert into public.rooms (clinic_id, name) values (:'clinic_a', 'Sala 1') returning id as room_a \gset
insert into public.patients (clinic_id, full_name) values (:'clinic_a', 'Paciente A') returning id as patient_a \gset
insert into public.clinical_records (clinic_id, patient_id, professional_id, kind, specialty, content, signed_at)
  values (:'clinic_a', :'patient_a', :'prof_a', 'evolucao', 'fonoaudiologia', '{"objetivos":"x"}', now()) returning id as rec_a \gset

do $$ begin
  assert (select count(*) from public.patients) = 1, 'A deveria ver 1 paciente';
  assert (select count(*) from public.clinics) = 1, 'A deveria ver só a própria clínica';
end $$;

-- Conflito de agenda: mesmo profissional, mesmo horário
insert into public.appointments (clinic_id, patient_id, professional_id, room_id, starts_at, ends_at)
  values (:'clinic_a', :'patient_a', :'prof_a', :'room_a', '2026-12-11 14:00-03', '2026-12-11 14:50-03');
do $$ begin
  begin
    insert into public.appointments (clinic_id, patient_id, professional_id, starts_at, ends_at)
      select clinic_id, patient_id, professional_id, '2026-12-11 14:30-03', '2026-12-11 15:20-03' from public.appointments limit 1;
    raise exception 'conflito não detectado';
  exception when sqlstate 'P0001' then
    if sqlerrm = 'conflito não detectado' then raise; end if;
  end;
end $$;

-- Registro assinado é imutável
do $$ begin
  begin
    update public.clinical_records set content = '{"objetivos":"alterado"}';
    raise exception 'registro assinado foi alterado';
  exception when sqlstate 'P0001' then
    if sqlerrm = 'registro assinado foi alterado' then raise; end if;
  end;
end $$;

-- B não enxerga nada de A e não consegue gravar em A
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  assert (select count(*) from public.patients) = 0, 'B viu paciente de A';
  assert (select count(*) from public.clinical_records) = 0, 'B viu prontuário de A';
  assert (select count(*) from public.appointments) = 0, 'B viu agenda de A';
  assert (select count(*) from public.clinics) = 1, 'B deveria ver só a própria clínica';
end $$;
-- B tenta gravar um paciente na clínica A (deve ser bloqueado pela RLS; o erro abaixo é esperado)
\set ON_ERROR_STOP off
insert into public.patients (clinic_id, full_name) values (:'clinic_a', 'Invasor');
\set ON_ERROR_STOP on
do $$ begin
  assert (select count(*) from public.patients where full_name = 'Invasor') = 0, 'B gravou em A';
end $$;

-- Recepção de A vê pacientes e agenda, mas não prontuário nem financeiro
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  assert (select count(*) from public.patients) = 1, 'recepção deveria ver pacientes';
  assert (select count(*) from public.appointments) = 1, 'recepção deveria ver agenda';
  assert (select count(*) from public.clinical_records) = 0, 'recepção viu prontuário';
end $$;

-- Auditoria registrou a criação do paciente e do prontuário
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin
  assert (select count(*) from public.audit_log where table_name in ('patients','clinical_records')) >= 2, 'auditoria vazia';
  assert (select count(*) from public.clinical_templates where clinic_id is null) = 12, 'modelos padrão ausentes';
end $$;

-- Sessão realizada com valor gera entrada no financeiro (visível ao admin)
update public.appointments set price = 200, status = 'realizada';
do $$ begin
  assert (select count(*) from public.financial_entries where type = 'entrada' and amount = 200) = 1, 'entrada automática não criada';
end $$;
update public.appointments set status = 'falta';
do $$ begin
  assert (select count(*) from public.financial_entries where type = 'entrada') = 0, 'entrada não removida ao desfazer';
end $$;

-- Assistente Vi: conversas do WhatsApp (gravadas pelo servidor) visíveis só à própria clínica
reset role;
insert into public.wa_conversations (clinic_id, phone) values (:'clinic_a', '5511999990000') returning id as conv_a \gset
insert into public.wa_messages (clinic_id, conversation_id, direction, body) values (:'clinic_a', :'conv_a', 'in', 'Oi');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  assert (select count(*) from public.wa_messages) = 1, 'recepção deveria ver conversas da Vi';
  assert (select business_hours ? '1' from public.clinics limit 1), 'horário de funcionamento padrão ausente';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  assert (select count(*) from public.wa_conversations) = 0, 'B viu conversa de A';
end $$;

reset role;
\echo 'TODOS OS TESTES DE BANCO PASSARAM'
