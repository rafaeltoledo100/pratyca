"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { saveRecord } from "../actions";
import { RECORD_KIND_LABEL, SPECIALTY_LABEL, type RecordKind, type Specialty, type TemplateField } from "@/lib/types";

type Template = { id: string; name: string; kind: RecordKind; specialty: Specialty; fields: TemplateField[] };

export function RecordForm({ patientId, templates }: { patientId: string; templates: Template[] }) {
  const [specialty, setSpecialty] = useState<Specialty>("psicologia");
  const [kind, setKind] = useState<RecordKind>("evolucao");
  const [state, action, pending] = useActionState(saveRecord, undefined);
  const formRef = useRef<HTMLFormElement>(null);
  const prevPending = useRef(false);

  useEffect(() => {
    if (prevPending.current && !pending && !state?.error) formRef.current?.reset();
    prevPending.current = pending;
  }, [pending, state]);

  const tpl = templates.find((t) => t.specialty === specialty && t.kind === kind);
  const pill = (on: boolean) =>
    `min-h-9 rounded-full border px-3.5 text-xs font-semibold ${on ? "border-royal bg-royal text-white" : "border-body text-white"}`;

  return (
    <form ref={formRef} action={action} className="flex flex-col gap-3.5 rounded-3xl bg-ink p-5 text-white" aria-label="Registrar no prontuário">
      <h2 className="text-lg font-bold">Registrar no prontuário</h2>
      <input type="hidden" name="patient_id" value={patientId} />
      <input type="hidden" name="template_id" value={tpl?.id ?? ""} />

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-xs text-[#C9CBD1]">Tipo de registro</legend>
        <div className="flex flex-wrap gap-1.5">
          {(["anamnese", "evolucao", "plano_terapeutico"] as RecordKind[]).map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={pill(kind === k)}>{RECORD_KIND_LABEL[k]}</button>
          ))}
        </div>
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-xs text-[#C9CBD1]">Modelo da especialidade</legend>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(SPECIALTY_LABEL) as Specialty[]).map((s) => (
            <button key={s} type="button" aria-pressed={specialty === s} onClick={() => setSpecialty(s)} className={pill(specialty === s)}>{SPECIALTY_LABEL[s]}</button>
          ))}
        </div>
      </fieldset>

      {tpl?.fields.map((f) => (
        <label key={`${tpl.id}-${f.key}`} className="flex flex-col gap-1.5 text-xs font-semibold text-line">
          {f.label}
          <textarea name={`f_${f.key}`} rows={2} className="resize-y rounded-xl border border-[#2E3036] bg-[#1A1B1F] px-3 py-2.5 text-[13px] font-normal text-white outline-none focus:border-royal" />
        </label>
      ))}

      {state?.error && <p role="alert" className="text-sm text-[#FFB4AE]">{state.error}</p>}
      <div className="mt-1 flex flex-wrap gap-2.5">
        <button name="sign" value="1" className="btn-primary" disabled={pending || !tpl}>Salvar e assinar</button>
        <button name="sign" value="0" className="btn border border-body text-white" disabled={pending || !tpl}>Salvar rascunho</button>
      </div>
      <p className="text-[11px] leading-relaxed text-[#A9B0BC]">Registro com data, hora e autor. Depois de assinado não pode ser alterado nem apagado.</p>
    </form>
  );
}
