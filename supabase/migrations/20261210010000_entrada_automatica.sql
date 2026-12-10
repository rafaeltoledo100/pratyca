-- Quando uma sessão com valor é marcada como realizada, gera a entrada a receber no financeiro.
-- Se voltar para outro status, remove a entrada que ainda não foi recebida.
create unique index if not exists financial_entries_appointment_entrada
  on public.financial_entries (appointment_id) where type = 'entrada' and appointment_id is not null;

create or replace function public.appointment_to_entry()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  if new.status = 'realizada' and coalesce(new.price, 0) > 0 then
    select full_name into v_name from public.patients where id = new.patient_id;
    insert into public.financial_entries (clinic_id, type, recurrence, category, description, amount, due_date, patient_id, professional_id, appointment_id)
    values (new.clinic_id, 'entrada', 'pontual', 'Sessão', 'Sessão · ' || coalesce(v_name, 'paciente'), new.price,
            (new.starts_at at time zone 'America/Sao_Paulo')::date, new.patient_id, new.professional_id, new.id)
    on conflict (appointment_id) where type = 'entrada' and appointment_id is not null
    do update set amount = excluded.amount;
  elsif tg_op = 'UPDATE' and old.status = 'realizada' and new.status <> 'realizada' then
    delete from public.financial_entries where appointment_id = new.id and type = 'entrada' and paid_at is null;
  end if;
  return new;
end $$;

create trigger appointments_to_entry
after insert or update of status, price on public.appointments
for each row execute function public.appointment_to_entry();
