"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { TemplateField } from "@/lib/types";
import { saveSessionRecord } from "./actions";

type Form = { id: string; name: string; sub: string; fields: TemplateField[]; is_default: boolean };

export function FillForm(props: {
  appointmentId: string;
  specialtyLabel: string;
  proName: string;
  forms: Form[];
  draft?: { templateId: string; content: Record<string, string> };
}) {
  const router = useRouter();
  const initialForm = props.draft?.templateId ?? props.forms.find((f) => f.is_default)?.id ?? props.forms[0]?.id ?? "";
  const [formId, setFormId] = useState(initialForm);
  const [released, setReleased] = useState<string | null>(props.draft ? "rascunho" : null);
  const [values, setValues] = useState<Record<string, string>>(props.draft?.content ?? {});
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const form = props.forms.find((f) => f.id === formId);

  if (props.forms.length === 0) {
    return <p className="rounded-2xl bg-subtle p-4 text-sm text-body">Nenhum formulário cadastrado para {props.specialtyLabel}. Crie um em Configurações › Formulários de prontuário.</p>;
  }

  const save = (sign: boolean) => {
    setError("");
    start(async () => {
      const r = await saveSessionRecord({ appointmentId: props.appointmentId, templateId: formId, content: values, sign });
      if (r.error) return setError(r.error);
      setMsg(sign ? "Evolução assinada. Ela já aparece no histórico." : "Rascunho salvo.");
      router.refresh();
    });
  };

  if (!released) {
    return (
      <div className="flex flex-col gap-3 rounded-2xl bg-subtle p-4">
        <span className="text-sm font-semibold">Sessão confirmada · escolha o prontuário</span>
        <span className="text-xs text-muted">Formulários cadastrados para {props.specialtyLabel}. Selecione qual deseja preencher antes de liberar.</span>
        <div role="radiogroup" aria-label="Prontuário a preencher" className="grid gap-2 sm:grid-cols-2">
          {props.forms.map((f) => (
            <button key={f.id} type="button" role="radio" aria-checked={formId === f.id} onClick={() => setFormId(f.id)} className={`flex flex-col items-start gap-0.5 rounded-2xl p-3 text-left ${formId === f.id ? "bg-ink text-white" : "bg-white text-ink ring-1 ring-line"}`}>
              <span className="flex items-center gap-2 text-sm font-semibold">
                <span className={`size-3 rounded-full border-2 ${formId === f.id ? "border-white bg-royal" : "border-line"}`} aria-hidden="true" />
                {f.name}
              </span>
              <span className={`text-xs ${formId === f.id ? "text-[#C9CBD1]" : "text-muted"}`}>{f.sub}</span>
            </button>
          ))}
        </div>
        <span className="text-[13px] text-body">Você vai preencher: <b className="font-semibold">{form?.name}</b> · {form?.fields.length ?? 0} campos</span>
        <button type="button" onClick={() => setReleased(new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(new Date()))} className="btn-primary self-start">
          Liberar preenchimento
        </button>
      </div>
    );
  }

  const set = (k: string, v: string) => setValues({ ...values, [k]: v });
  const pill = (on: boolean) => `min-h-10 min-w-10 rounded-xl px-3 text-[13px] font-semibold ${on ? "bg-royal text-white" : "bg-[#1A1B1F] text-[#C9CBD1] ring-1 ring-[#2E3036]"}`;
  const input = "rounded-xl border border-[#2E3036] bg-[#1A1B1F] px-3 py-2.5 text-[13px] text-white outline-none focus:border-royal";

  return (
    <div className="flex flex-col gap-4 rounded-3xl bg-ink p-5 text-white">
      <span className="text-xs text-[#C9CBD1]">
        {released === "rascunho" ? "Rascunho em andamento" : `Liberado por ${props.proName} às ${released}`} · {form?.name} ({form?.fields.length} campos)
      </span>
      {form?.fields.map((f) => (
        <div key={f.key} className="flex flex-col gap-1.5">
          <span id={`l-${f.key}`} className="text-xs font-semibold text-line">{f.label}</span>
          {(f.type ?? "longo") === "longo" && <textarea aria-labelledby={`l-${f.key}`} rows={3} value={values[f.key] ?? ""} onChange={(e) => set(f.key, e.target.value)} className={`${input} resize-y`} />}
          {f.type === "curto" && <input aria-labelledby={`l-${f.key}`} value={values[f.key] ?? ""} onChange={(e) => set(f.key, e.target.value)} className={input} />}
          {f.type === "data" && <input type="date" aria-labelledby={`l-${f.key}`} value={values[f.key] ?? ""} onChange={(e) => set(f.key, e.target.value)} className={`${input} [color-scheme:dark]`} />}
          {f.type === "escala" && (
            <div role="radiogroup" aria-labelledby={`l-${f.key}`} className="flex flex-wrap gap-1.5">
              {Array.from({ length: 11 }, (_, n) => String(n)).map((n) => (
                <button key={n} type="button" role="radio" aria-checked={values[f.key] === n} onClick={() => set(f.key, n)} className={pill(values[f.key] === n)}>{n}</button>
              ))}
            </div>
          )}
          {f.type === "simnao" && (
            <div role="radiogroup" aria-labelledby={`l-${f.key}`} className="flex gap-1.5">
              {["Sim", "Não"].map((o) => (
                <button key={o} type="button" role="radio" aria-checked={values[f.key] === o} onClick={() => set(f.key, o)} className={pill(values[f.key] === o)}>{o}</button>
              ))}
            </div>
          )}
          {f.type === "opcoes" && (
            <div role="radiogroup" aria-labelledby={`l-${f.key}`} className="flex flex-wrap gap-1.5">
              {(f.options ?? []).map((o) => (
                <button key={o} type="button" role="radio" aria-checked={values[f.key] === o} onClick={() => set(f.key, o)} className={pill(values[f.key] === o)}>{o}</button>
              ))}
            </div>
          )}
        </div>
      ))}
      {error && <p role="alert" className="text-sm text-[#FFB4AE]">{error}</p>}
      {msg && <p role="status" className="text-sm text-[#9EE6B4]">{msg}</p>}
      <div className="flex flex-wrap gap-2.5">
        <button type="button" onClick={() => save(true)} disabled={pending} className="btn-primary">Salvar e assinar</button>
        <button type="button" onClick={() => save(false)} disabled={pending} className="btn border border-body text-white">Salvar rascunho</button>
      </div>
      <p className="text-xs leading-relaxed text-[#A9B0BC]">Registro com data, hora e autor. Depois de assinado, não pode ser apagado, só complementado.</p>
    </div>
  );
}
