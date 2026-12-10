"use client";

import { useActionState, useState } from "react";
import { signIn, signUp } from "./actions";

export function LoginForm() {
  const [mode, setMode] = useState<"entrar" | "criar">("entrar");
  const [state, action, pending] = useActionState(mode === "entrar" ? signIn : signUp, undefined);

  return (
    <form action={action} className="flex flex-col gap-4">
      <div role="tablist" className="flex gap-1 self-start rounded-full border border-line bg-white p-1">
        {(["entrar", "criar"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={`h-9 rounded-full px-4 text-sm font-semibold ${mode === m ? "bg-ink text-white" : "text-body"}`}
          >
            {m === "entrar" ? "Entrar" : "Criar conta"}
          </button>
        ))}
      </div>
      {mode === "criar" && (
        <label className="field">
          Seu nome
          <input name="full_name" required className="input" autoComplete="name" />
        </label>
      )}
      <label className="field">
        E-mail
        <input name="email" type="email" required className="input" autoComplete="email" />
      </label>
      <label className="field">
        Senha
        <input name="password" type="password" required minLength={mode === "criar" ? 8 : undefined} className="input" autoComplete={mode === "entrar" ? "current-password" : "new-password"} />
      </label>
      {state?.error && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>}
      {state?.info && <p role="status" className="rounded-xl bg-royal-soft px-3 py-2 text-sm text-royal-text">{state.info}</p>}
      <button type="submit" disabled={pending} className="btn-primary mt-2">
        {pending ? "Aguarde…" : mode === "entrar" ? "Entrar" : "Criar conta"}
      </button>
    </form>
  );
}
