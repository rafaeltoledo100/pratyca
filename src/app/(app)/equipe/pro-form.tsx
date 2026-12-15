"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { PALETTE } from "@/lib/palette";
import { SPECIALTY_LABEL, type Specialty } from "@/lib/types";
import { saveProfessional } from "./actions";

export type ProInitial = {
  id?: string;
  full_name: string;
  specialty: Specialty;
  council_number: string;
  cpf: string;
  phone: string;
  email: string;
  repasse_percent: number;
  color: string;
};

export function ProForm({ initial, closeHref }: { initial: ProInitial; closeHref: string }) {
  const [state, action, pending] = useActionState(saveProfessional, undefined);
  const [color, setColor] = useState(initial.color);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/40 p-4 md:p-8">
      <form action={action} role="dialog" aria-modal="true" aria-labelledby="pro-titulo" className="flex w-full max-w-[560px] flex-col gap-4 rounded-3xl bg-white p-6">
        <div className="flex items-center justify-between">
          <h2 id="pro-titulo" className="text-xl font-light">{initial.id ? "Editar profissional" : "Novo profissional"}</h2>
          <Link href={closeHref} aria-label="Fechar" className="flex size-11 items-center justify-center rounded-full hover:bg-surface">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12" /></svg>
          </Link>
        </div>
        <input type="hidden" name="id" value={initial.id ?? ""} />
        <input type="hidden" name="color" value={color} />
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="field sm:col-span-2">Nome completo *<input name="full_name" defaultValue={initial.full_name} required className="input" autoFocus /></label>
          <label className="field">Especialidade *
            <select name="specialty" defaultValue={initial.specialty} className="input">
              {(Object.keys(SPECIALTY_LABEL) as Specialty[]).map((s) => <option key={s} value={s}>{SPECIALTY_LABEL[s]}</option>)}
            </select>
          </label>
          <label className="field">Registro no conselho *<input name="council_number" defaultValue={initial.council_number} placeholder="CRP, CRFa, CREFITO, CRM…" className="input" /></label>
          <label className="field">CPF<input name="cpf" defaultValue={initial.cpf} placeholder="000.000.000-00" className="input" /></label>
          <label className="field">Telefone<input name="phone" type="tel" defaultValue={initial.phone} placeholder="(11) 90000-0000" className="input" /></label>
          <label className="field">E-mail<input name="email" type="email" defaultValue={initial.email} className="input" /></label>
          <label className="field">Repasse (%)<input name="repasse_percent" inputMode="decimal" defaultValue={String(initial.repasse_percent)} className="input" /></label>
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-body">Cor na agenda</span>
          <div role="radiogroup" aria-label="Cor na agenda" className="flex flex-wrap gap-2">
            {PALETTE.map(([c, name]) => (
              <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={name} title={name} onClick={() => setColor(c)} className={`size-11 rounded-full ${color === c ? "ring-2 ring-ink ring-offset-2" : ""}`} style={{ background: c }} />
            ))}
          </div>
        </div>
        <span className="text-xs text-muted">O acesso ao sistema (login e senha) é criado em Configurações › Equipe e acessos, vinculado a este profissional.</span>
        {state?.error && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>}
        <div className="flex justify-end gap-2.5">
          <Link href={closeHref} className="btn-ghost">Cancelar</Link>
          <button className="btn-primary" disabled={pending}>{pending ? "Salvando…" : "Salvar profissional"}</button>
        </div>
      </form>
    </div>
  );
}
