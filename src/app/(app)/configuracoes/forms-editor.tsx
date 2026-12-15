"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FIELD_TYPE_LABEL, RECORD_KIND_LABEL, SPECIALTY_LABEL, type FieldType, type RecordKind, type Specialty, type TemplateField } from "@/lib/types";
import { archiveForm, makeDefaultForm, saveForm } from "./actions";

export type EditorForm = {
  id: string;
  builtin: boolean; // modelo padrão do Prátyca (ou cópia dele)
  original?: TemplateField[]; // campos do modelo padrão, para "Restaurar campos"
  name: string;
  specialty: Specialty;
  kind: RecordKind;
  fields: TemplateField[];
  is_default: boolean;
};

const SPECS = Object.keys(SPECIALTY_LABEL) as Specialty[];
const TYPES = Object.keys(FIELD_TYPE_LABEL) as FieldType[];
const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 30) || "campo";

export function FormsEditor({ forms }: { forms: EditorForm[] }) {
  const router = useRouter();
  const [selId, setSelId] = useState(forms[0]?.id ?? "");
  const sel = forms.find((f) => f.id === selId) ?? forms[0];
  const [draftState, setDraft] = useState<EditorForm | undefined>(sel);
  // Depois de salvar, o servidor pode devolver outro id (cópia de modelo padrão): vale o que veio do servidor.
  const draft = draftState && draftState.id === sel?.id ? draftState : sel;
  const [newLabel, setNewLabel] = useState("");
  const [newType, setNewType] = useState<FieldType>("longo");
  const [newOpts, setNewOpts] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [nf, setNf] = useState<{ name: string; spec: Specialty; start: "vazio" | "copia" }>({ name: "", spec: "psicologia", start: "copia" });
  const [msg, setMsg] = useState<{ ok?: string; err?: string }>({});
  const [pending, start] = useTransition();

  const pick = (f: EditorForm) => {
    setSelId(f.id);
    setDraft(f);
    setMsg({});
  };
  const after = (r: { error?: string; id?: string }, ok: string) => {
    if (r.error) return setMsg({ err: r.error });
    setMsg({ ok });
    if (r.id) setSelId(r.id);
    router.refresh();
  };

  if (!draft) return <p className="card text-sm text-muted">Nenhum formulário ainda.</p>;
  const dirty = JSON.stringify(draft) !== JSON.stringify(sel);
  const setField = (i: number, patch: Partial<TemplateField>) => setDraft({ ...draft, fields: draft.fields.map((f, j) => (j === i ? { ...f, ...patch } : f)) });
  const addField = () => {
    if (!newLabel.trim()) return;
    const used = new Set(draft.fields.map((f) => f.key));
    let key = slug(newLabel);
    for (let n = 2; used.has(key); n++) key = `${slug(newLabel)}_${n}`;
    const options = newType === "opcoes" ? newOpts.split(",").map((s) => s.trim()).filter(Boolean) : undefined;
    setDraft({ ...draft, fields: [...draft.fields, { key, label: newLabel.trim(), type: newType, ...(options ? { options } : {}) }] });
    setNewLabel("");
    setNewOpts("");
  };

  const groups = SPECS.map((s) => ({ s, list: forms.filter((f) => f.specialty === s) }));

  return (
    <div className="flex flex-wrap items-start gap-4">
      <section aria-label="Formulários de prontuário" className="card flex min-w-[280px] flex-[1_1_300px] flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <span className="flex flex-col">
            <h2 className="text-lg font-light">Formulários de prontuário</h2>
            <span className="text-xs text-muted">Cada formulário pertence a uma especialidade. O padrão abre primeiro no prontuário; os outros ficam como opção para o profissional.</span>
          </span>
        </div>
        <button type="button" onClick={() => setShowNew(true)} className="btn-dark self-start">+ Novo formulário</button>
        {groups.map((g) => (
          <div key={g.s} className="flex flex-col gap-1.5">
            <span className="pt-2 text-xs font-bold tracking-widest text-muted">{SPECIALTY_LABEL[g.s].toUpperCase()} · {g.list.length}</span>
            {g.list.map((m) => (
              <button key={m.id} type="button" aria-pressed={m.id === sel?.id} onClick={() => pick(m)} className={`flex flex-col items-start rounded-2xl px-3.5 py-2.5 text-left ${m.id === sel?.id ? "bg-ink text-white" : "bg-subtle hover:bg-surface"}`}>
                <span className="text-[13px] font-semibold">{m.name}</span>
                <span className={`text-xs ${m.id === sel?.id ? "text-[#C9CBD1]" : "text-muted"}`}>{[m.is_default && "Padrão", RECORD_KIND_LABEL[m.kind], `${m.fields.length} campos`].filter(Boolean).join(" · ")}</span>
              </button>
            ))}
          </div>
        ))}
      </section>

      <section aria-label="Editar formulário" className="card flex min-w-0 flex-[2_1_480px] flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="field sm:col-span-2">Nome do formulário<input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="input" /></label>
          <label className="field">Especialidade
            {draft.builtin ? (
              <span className="flex min-h-11 items-center text-sm font-normal text-ink">{SPECIALTY_LABEL[draft.specialty]}</span>
            ) : (
              <select value={draft.specialty} onChange={(e) => setDraft({ ...draft, specialty: e.target.value as Specialty })} className="input">
                {SPECS.map((s) => <option key={s} value={s}>{SPECIALTY_LABEL[s]}</option>)}
              </select>
            )}
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-3 py-1.5 text-xs font-semibold ${draft.is_default ? "bg-royal-soft text-royal-text" : "bg-surface text-body"}`}>{draft.is_default ? "Padrão da especialidade" : "Opcional"}</span>
          <span className="text-xs text-muted">{draft.builtin ? "Modelo do Prátyca: os campos podem ser ajustados para a clínica." : "Formulário criado pela clínica."}</span>
          <span className="grow" />
          {!draft.is_default && <button type="button" disabled={pending || dirty} title={dirty ? "Salve antes" : undefined} onClick={() => start(async () => after(await makeDefaultForm(draft.id), "Agora é o padrão da especialidade."))} className="btn-ghost min-h-10">Tornar padrão</button>}
          <button type="button" disabled={pending} onClick={() => start(async () => after(await saveForm({ id: null, name: `${draft.name} (cópia)`, specialty: draft.specialty, kind: draft.kind as "evolucao", fields: draft.fields as never }), "Cópia criada."))} className="btn-ghost min-h-10">Duplicar</button>
          {draft.builtin && draft.original && <button type="button" onClick={() => setDraft({ ...draft, fields: draft.original! })} className="btn-ghost min-h-10">Restaurar campos</button>}
          {!draft.builtin && (
            <button type="button" disabled={pending} onClick={() => confirm(`Excluir o formulário "${draft.name}"? Prontuários já preenchidos continuam no histórico.`) && start(async () => { const r = await archiveForm(draft.id); if (r.error) setMsg({ err: r.error }); else { setSelId(forms.find((f) => f.id !== draft.id)?.id ?? ""); setDraft(forms.find((f) => f.id !== draft.id)); router.refresh(); } })} className="min-h-10 rounded-full px-4 text-[13px] font-semibold text-danger hover:bg-danger-soft">
              Excluir
            </button>
          )}
        </div>

        {draft.fields.length === 0 && <div className="rounded-2xl bg-subtle p-4 text-sm text-muted">Formulário sem campos. Adicione o primeiro campo abaixo.</div>}
        <ol className="flex flex-col gap-2">
          {draft.fields.map((f, i) => (
            <li key={f.key} className="flex flex-col gap-2 rounded-2xl bg-subtle p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="w-6 text-center text-xs font-semibold text-muted">{i + 1}</span>
                <input aria-label={`Nome do campo ${i + 1}`} value={f.label} onChange={(e) => setField(i, { label: e.target.value })} className="input min-w-48 flex-1" />
                <select aria-label="Tipo do campo" value={f.type ?? "longo"} onChange={(e) => setField(i, { type: e.target.value as FieldType, options: e.target.value === "opcoes" ? (f.options ?? []) : undefined })} className="input w-40">
                  {TYPES.map((t) => <option key={t} value={t}>{FIELD_TYPE_LABEL[t]}</option>)}
                </select>
                <button type="button" disabled={i === 0} onClick={() => { const l = draft.fields.slice(); [l[i - 1], l[i]] = [l[i], l[i - 1]]; setDraft({ ...draft, fields: l }); }} aria-label="Mover para cima" className="flex size-11 items-center justify-center rounded-xl border border-line bg-white disabled:opacity-40">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
                </button>
                <button type="button" onClick={() => setDraft({ ...draft, fields: draft.fields.filter((_, j) => j !== i) })} aria-label={`Remover o campo ${f.label}`} title={`Remover o campo ${f.label}`} className="flex size-11 items-center justify-center rounded-xl border border-line bg-white text-danger">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" /></svg>
                </button>
              </div>
              {f.type === "opcoes" && (
                <input aria-label={`Opções do campo ${f.label}`} placeholder="Opções separadas por vírgula (ex.: Leve, Moderado, Intenso)" value={(f.options ?? []).join(", ")} onChange={(e) => setField(i, { options: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} className="input ml-8" />
              )}
            </li>
          ))}
        </ol>
        <div className="flex flex-col gap-2 rounded-2xl border border-dashed border-line p-3">
          <div className="flex flex-wrap gap-2">
            <input aria-label="Nome do novo campo" placeholder="Novo campo (ex.: Comportamento na sessão)" value={newLabel} onChange={(e) => setNewLabel(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addField())} className="input min-w-48 flex-1" />
            <select aria-label="Tipo do novo campo" value={newType} onChange={(e) => setNewType(e.target.value as FieldType)} className="input w-40">
              {TYPES.map((t) => <option key={t} value={t}>{FIELD_TYPE_LABEL[t]}</option>)}
            </select>
            <button type="button" onClick={addField} className="btn-ghost">Adicionar campo</button>
          </div>
          {newType === "opcoes" && <input aria-label="Opções do novo campo" placeholder="Opções separadas por vírgula" value={newOpts} onChange={(e) => setNewOpts(e.target.value)} className="input" />}
        </div>
        {msg.err && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{msg.err}</p>}
        {msg.ok && <p role="status" className="rounded-xl bg-[#DDF5E4] px-3 py-2 text-sm text-[#146C2E]">{msg.ok}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={pending || !dirty} onClick={() => start(async () => after(await saveForm({ id: draft.id, name: draft.name, specialty: draft.specialty, kind: draft.kind as "evolucao", fields: draft.fields as never }), "Formulário salvo."))} className="btn-primary">
            {pending ? "Salvando…" : "Salvar formulário"}
          </button>
          <span className="text-xs text-muted">As alterações valem para os próximos preenchimentos. Prontuários já assinados não mudam.</span>
        </div>
      </section>

      {showNew && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/40 p-4 md:p-8" onKeyDown={(e) => e.key === "Escape" && setShowNew(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby="nf-titulo" className="flex w-full max-w-[480px] flex-col gap-4 rounded-3xl bg-white p-6">
            <h2 id="nf-titulo" className="text-xl font-light">Novo formulário de prontuário</h2>
            <label className="field">Nome<input autoFocus value={nf.name} onChange={(e) => setNf({ ...nf, name: e.target.value })} placeholder="Ex.: Anamnese infantil, Avaliação inicial" className="input" /></label>
            <label className="field">Especialidade
              <select value={nf.spec} onChange={(e) => setNf({ ...nf, spec: e.target.value as Specialty })} className="input">
                {SPECS.map((s) => <option key={s} value={s}>{SPECIALTY_LABEL[s]}</option>)}
              </select>
            </label>
            <div role="radiogroup" aria-label="Começar com" className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-body">Começar com</span>
              {(
                [
                  ["copia", "Campos do formulário padrão", "Copia os campos do padrão da especialidade para editar."],
                  ["vazio", "Formulário em branco", "Você adiciona os campos um a um."],
                ] as const
              ).map(([v, l, s]) => (
                <button key={v} type="button" role="radio" aria-checked={nf.start === v} onClick={() => setNf({ ...nf, start: v })} className={`flex flex-col items-start rounded-2xl p-3 text-left ${nf.start === v ? "bg-ink text-white" : "bg-surface"}`}>
                  <span className="text-sm font-semibold">{l}</span>
                  <span className={`text-xs ${nf.start === v ? "text-[#C9CBD1]" : "text-muted"}`}>{s}</span>
                </button>
              ))}
            </div>
            <div className="flex justify-end gap-2.5">
              <button type="button" onClick={() => setShowNew(false)} className="btn-ghost">Cancelar</button>
              <button
                type="button"
                disabled={pending || nf.name.trim().length < 2}
                onClick={() =>
                  start(async () => {
                    const base = forms.find((f) => f.specialty === nf.spec && f.is_default);
                    const r = await saveForm({ id: null, name: nf.name, specialty: nf.spec, kind: base?.kind === "anamnese" ? "anamnese" : "evolucao", fields: (nf.start === "copia" ? (base?.fields ?? []) : []) as never });
                    if (!r.error) setShowNew(false);
                    after(r, "Formulário criado.");
                  })
                }
                className="btn-primary"
              >
                Criar formulário
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
