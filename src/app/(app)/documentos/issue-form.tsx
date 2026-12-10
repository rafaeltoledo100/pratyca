"use client";

import { useActionState, useState } from "react";
import { issueDocument } from "./actions";

export type DocTemplate = { id: string; name: string; kind: string; body: string; own: boolean };
export type DocPatient = { id: string; name: string; birth: string | null; guardian: string | null; since: string };
export type DocPro = { id: string; label: string };

function fill(body: string, p: DocPatient | undefined, clinic: string) {
  const today = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const birth = p?.birth ? new Date(`${p.birth}T12:00:00-03:00`).toLocaleDateString("pt-BR") : "{NASCIMENTO}";
  return body
    .replaceAll("{PACIENTE}", p?.name ?? "{PACIENTE}")
    .replaceAll("{NASCIMENTO}", birth)
    .replaceAll("{RESPONSAVEL}", p?.guardian ?? p?.name ?? "{RESPONSAVEL}")
    .replaceAll("{INICIO}", p?.since ?? "{INICIO}")
    .replaceAll("{CLINICA}", clinic)
    .replaceAll("{DATA}", today);
}

export function IssueForm(props: { templates: DocTemplate[]; patients: DocPatient[]; professionals: DocPro[]; clinicName: string; defaultPatient?: string }) {
  const [state, action, pending] = useActionState(issueDocument, undefined);
  const [tplId, setTplId] = useState(props.templates[0]?.id ?? "");
  const [patientId, setPatientId] = useState(props.defaultPatient ?? "");
  const tpl = props.templates.find((t) => t.id === tplId);
  const patient = props.patients.find((p) => p.id === patientId);
  const [body, setBody] = useState(() => fill(tpl?.body ?? "", patient, props.clinicName));
  const [title, setTitle] = useState(tpl?.name ?? "");

  const refill = (nextTpl = tpl, nextPatient = patient) => {
    setBody(fill(nextTpl?.body ?? "", nextPatient, props.clinicName));
    setTitle(nextTpl?.name ?? "");
  };

  return (
    <form action={action} className="card flex flex-col gap-4" aria-label="Emitir documento">
      <h2 className="text-lg font-bold">Emitir documento</h2>
      <input type="hidden" name="template_id" value={tplId} />
      <input type="hidden" name="kind" value={tpl?.kind ?? "outro"} />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Modelo">
        {props.templates.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={t.id === tplId}
            onClick={() => { setTplId(t.id); refill(t, patient); }}
            className={`min-h-10 rounded-full border px-4 text-[13px] font-semibold ${t.id === tplId ? "border-royal bg-royal text-white" : "border-line bg-white text-body"}`}
          >
            {t.name}{t.own ? " ★" : ""}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="field">Paciente
          <select name="patient_id" required value={patientId} onChange={(e) => { setPatientId(e.target.value); refill(tpl, props.patients.find((p) => p.id === e.target.value)); }} className="input">
            <option value="" disabled>Selecione</option>
            {props.patients.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className="field">Profissional que assina
          <select name="professional_id" defaultValue="" className="input">
            <option value="">—</option>
            {props.professionals.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </label>
      </div>
      <label className="field">Título<input name="title" value={title} onChange={(e) => setTitle(e.target.value)} required className="input" /></label>
      <label className="field">Texto
        <textarea name="body" value={body} onChange={(e) => setBody(e.target.value)} rows={9} required className="input py-3 leading-relaxed" />
      </label>
      <p className="text-xs text-muted">Os campos do modelo são preenchidos com os dados do paciente. Revise e complete o texto antes de emitir.</p>
      {state?.error && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>}
      <button className="btn-dark self-start" disabled={pending}>{pending ? "Emitindo…" : "Emitir e salvar no perfil"}</button>
    </form>
  );
}
