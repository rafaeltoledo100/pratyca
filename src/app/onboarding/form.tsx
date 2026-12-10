"use client";

import { useActionState } from "react";
import { createClinic } from "./actions";

export function OnboardingForm() {
  const [state, action, pending] = useActionState(createClinic, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="field">
        Nome da clínica
        <input name="name" required className="input" placeholder="Ex.: Clínica Vida Plena" />
      </label>
      {state?.error && <p role="alert" className="text-sm text-danger">{state.error}</p>}
      <button className="btn-primary" disabled={pending}>{pending ? "Criando…" : "Criar clínica"}</button>
    </form>
  );
}
