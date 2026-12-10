"use client";

import { useActionState } from "react";
import { createPatient } from "../actions";

export function PatientForm() {
  const [state, action, pending] = useActionState(createPatient, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <section className="card grid gap-4 sm:grid-cols-2">
        <h2 className="text-lg font-bold sm:col-span-2">Dados do paciente</h2>
        <label className="field sm:col-span-2">Nome completo *<input name="full_name" required className="input" /></label>
        <label className="field">Data de nascimento<input name="birth_date" type="date" className="input" /></label>
        <label className="field">CPF<input name="cpf" className="input" inputMode="numeric" /></label>
        <label className="field">Telefone / WhatsApp<input name="phone" className="input" inputMode="tel" /></label>
        <label className="field">E-mail<input name="email" type="email" className="input" /></label>
        <label className="field">Convênio<input name="insurance" className="input" placeholder="Particular" /></label>
        <label className="field">Alergias<input name="allergies" className="input" /></label>
        <label className="field sm:col-span-2">Observações<textarea name="notes" rows={2} className="input py-2" /></label>
      </section>

      <section className="card grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1 sm:col-span-2">
          <h2 className="text-lg font-bold">Responsável</h2>
          <p className="text-xs text-muted">Obrigatório para crianças e adolescentes. Fica como responsável financeiro.</p>
        </div>
        <label className="field">Nome<input name="g_name" className="input" /></label>
        <label className="field">Parentesco<input name="g_relationship" className="input" placeholder="mãe, pai…" /></label>
        <label className="field">Telefone / WhatsApp<input name="g_phone" className="input" inputMode="tel" /></label>
        <label className="field">E-mail<input name="g_email" type="email" className="input" /></label>
        <label className="field">CPF<input name="g_cpf" className="input" inputMode="numeric" /></label>
      </section>

      <label className="flex items-start gap-3 rounded-2xl bg-white p-4 text-sm">
        <input type="checkbox" name="lgpd" className="mt-1 size-4 accent-royal" />
        <span>O paciente (ou responsável) assinou o termo de consentimento para tratamento de dados de saúde (LGPD).</span>
      </label>

      {state?.error && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>}
      <div className="flex gap-2.5">
        <button className="btn-primary" disabled={pending}>{pending ? "Salvando…" : "Salvar paciente"}</button>
      </div>
    </form>
  );
}
