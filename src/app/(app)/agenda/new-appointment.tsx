"use client";

import { useActionState } from "react";
import { createAppointment } from "./actions";

type Opt = { id: string; label: string };

export function NewAppointment(props: { date: string; patients: Opt[]; professionals: Opt[]; rooms: Opt[]; patientId?: string }) {
  const [state, action, pending] = useActionState(createAppointment, undefined);
  return (
    <form action={action} className="card flex flex-col gap-3" aria-label="Agendar sessão">
      <h2 className="text-base font-bold">Agendar sessão</h2>
      <label className="field">Paciente
        <select name="patient_id" required defaultValue={props.patientId ?? ""} className="input">
          <option value="" disabled>Selecione</option>
          {props.patients.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
      </label>
      <label className="field">Profissional
        <select name="professional_id" required defaultValue="" className="input">
          <option value="" disabled>Selecione</option>
          {props.professionals.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
      </label>
      <label className="field">Sala
        <select name="room_id" defaultValue="" className="input">
          <option value="">Sem sala / online</option>
          {props.rooms.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="field">Data<input type="date" name="date" defaultValue={props.date} required className="input" /></label>
        <label className="field">Horário<input type="time" name="time" required step={900} className="input" /></label>
        <label className="field">Duração
          <select name="duration" defaultValue="50" className="input">
            {[30, 40, 45, 50, 60, 90].map((m) => <option key={m} value={m}>{m} min</option>)}
          </select>
        </label>
        <label className="field">Modalidade
          <select name="modality" defaultValue="presencial" className="input">
            <option value="presencial">Presencial</option>
            <option value="online">Online</option>
          </select>
        </label>
      </div>
      <label className="field">Valor (R$)<input name="price" inputMode="decimal" placeholder="0,00" className="input" /></label>
      {state?.error && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>}
      {state?.ok && <p role="status" className="rounded-xl bg-royal-soft px-3 py-2 text-sm text-royal-text">Sessão agendada.</p>}
      <button className="btn-primary" disabled={pending}>{pending ? "Agendando…" : "Agendar"}</button>
    </form>
  );
}
