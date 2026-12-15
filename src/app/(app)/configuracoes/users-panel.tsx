"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { defaultMenus, MENU_LABEL, MENUS, ROLE_LABEL, type Menu, type Role } from "@/lib/types";
import { removeUser, saveUser } from "./actions";

export type PanelUser = { userId: string; name: string; email: string; role: Role; menus: Menu[]; professionalId: string | null; lastSeen: string | null; you: boolean };

type Draft = { userId: string | null; name: string; email: string; role: Role; password: string; menus: Menu[]; professionalId: string | null };

export function UsersPanel({ users, pros, adminReady }: { users: PanelUser[]; pros: { id: string; label: string; taken: boolean }[]; adminReady: boolean }) {
  const router = useRouter();
  const [d, setD] = useState<Draft | null>(null);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!d) return;
    dialog.current?.querySelector<HTMLElement>("input")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setD(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [d]);

  const open = (u?: PanelUser) => {
    setErr("");
    setD(u ? { userId: u.userId, name: u.name, email: u.email, role: u.role, password: "", menus: u.menus, professionalId: u.professionalId } : { userId: null, name: "", email: "", role: "recepcao", password: "", menus: defaultMenus("recepcao"), professionalId: null });
  };
  const roles: Role[] = ["admin", "recepcao", "profissional", "financeiro"];
  const editingSelf = !!d?.userId && users.find((u) => u.userId === d.userId)?.you;

  return (
    <div className="flex flex-wrap items-start gap-4">
      <section aria-label="Usuários" className="card flex min-w-0 flex-[2_1_520px] flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <span className="flex flex-col">
            <h2 className="text-lg font-light">Equipe e acessos</h2>
            <span className="text-xs text-muted">{users.length} {users.length === 1 ? "usuário" : "usuários"} com acesso à clínica</span>
          </span>
          <button type="button" onClick={() => open()} className="btn-dark">+ Novo usuário</button>
        </div>
        {!adminReady && (
          <p className="rounded-2xl bg-[#FFF4D6] px-4 py-3 text-[13px] text-[#7A5A00]">
            Para criar logins e trocar senhas daqui, configure a variável SUPABASE_SERVICE_ROLE_KEY no servidor (Vercel › Settings › Environment Variables). Menus e tipo de usuário já podem ser editados.
          </p>
        )}
        {users.map((m) => (
          <div key={m.userId} className="flex flex-col gap-2 rounded-2xl bg-subtle p-3.5">
            <div className="flex flex-wrap items-center gap-3">
              <span className="relative flex size-10 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-bold text-white" aria-hidden="true">
                {m.name.replace(/^Dra?\.\s*/, "").split(" ").slice(0, 2).map((w) => w[0]).join("").toUpperCase()}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <b className="text-sm font-semibold">{m.name}{m.you && <span className="ml-1.5 text-xs font-normal text-muted">(você)</span>}</b>
                <span className="truncate text-xs text-muted">{m.email || "e-mail indisponível"}{m.lastSeen ? ` · último acesso ${m.lastSeen}` : ""}</span>
              </span>
              <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold">{ROLE_LABEL[m.role]}</span>
              <button type="button" onClick={() => open(m)} aria-label={`Editar ${m.name}`} className="min-h-10 rounded-full border border-line bg-white px-4 text-xs font-semibold hover:border-ink">Editar</button>
            </div>
            <div className="flex flex-wrap gap-1">
              {(m.role === "admin" ? MENUS : m.menus).map((mn) => <span key={mn} className="rounded-md bg-white px-2 py-0.5 text-xs text-body">{MENU_LABEL[mn]}</span>)}
            </div>
          </div>
        ))}
      </section>

      <section aria-label="Regras de acesso" className="card flex min-w-[260px] flex-[1_1_280px] flex-col gap-2 text-[13px] text-body">
        <h2 className="text-base font-semibold text-ink">Menus de cada tipo de usuário</h2>
        <span><b className="font-semibold text-ink">Administrador:</b> todos os menus.</span>
        <span><b className="font-semibold text-ink">Recepção:</b> todos os menus, menos Financeiro.</span>
        <span><b className="font-semibold text-ink">Profissional:</b> Agenda, Prontuário e Documentos, só com os próprios pacientes e sessões.</span>
        <span><b className="font-semibold text-ink">Financeiro:</b> Financeiro.</span>
        <span className="text-xs text-muted">A Visão geral abre para todos e mostra só os dados que cada perfil pode ver. O padrão do tipo pode ser ajustado por usuário em Editar.</span>
        <div className="mt-1 rounded-2xl bg-subtle p-3 text-xs"><b className="font-semibold text-ink">Acesso simultâneo:</b> cada pessoa entra com o próprio e-mail e senha, e todos podem ficar conectados ao mesmo tempo, em computadores ou abas diferentes.</div>
      </section>

      {d && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/40 p-4 md:p-8">
          <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="u-titulo" className="flex w-full max-w-[560px] flex-col gap-4 rounded-3xl bg-white p-6">
            <h2 id="u-titulo" className="text-xl font-light">{d.userId ? "Editar usuário" : "Novo usuário"}</h2>
            <label className="field">Nome<input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} className="input" /></label>
            <label className="field">E-mail de acesso<input type="email" value={d.email} onChange={(e) => setD({ ...d, email: e.target.value })} className="input" /></label>
            <div role="radiogroup" aria-label="Tipo de usuário" className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-body">Tipo de usuário</span>
              <div className="flex flex-wrap gap-1.5">
                {roles.map((r) => (
                  <button key={r} type="button" role="radio" aria-checked={d.role === r} disabled={!!editingSelf && r !== "admin"} onClick={() => setD({ ...d, role: r, menus: defaultMenus(r), professionalId: r === "profissional" ? d.professionalId : null })} className={`min-h-11 rounded-full px-4 text-[13px] font-semibold disabled:opacity-40 ${d.role === r ? "bg-ink text-white" : "bg-surface text-body"}`}>
                    {ROLE_LABEL[r]}
                  </button>
                ))}
              </div>
            </div>
            {d.role === "profissional" && (
              <label className="field">Profissional vinculado (define a agenda e os pacientes que vê)
                <select value={d.professionalId ?? ""} onChange={(e) => setD({ ...d, professionalId: e.target.value || null })} className="input">
                  <option value="">Selecione</option>
                  {pros.map((p) => <option key={p.id} value={p.id} disabled={p.taken && p.id !== d.professionalId}>{p.label}{p.taken && p.id !== d.professionalId ? " · já tem login" : ""}</option>)}
                </select>
              </label>
            )}
            <label className="field">{d.userId ? "Nova senha (opcional)" : "Senha inicial"}
              <input type="password" autoComplete="new-password" value={d.password} onChange={(e) => setD({ ...d, password: e.target.value })} placeholder={d.userId ? "Deixe em branco para manter" : "Mínimo de 8 caracteres"} className="input" />
            </label>
            <div className="flex flex-col gap-2">
              <span className="flex items-center justify-between text-xs font-semibold text-body">
                Menus permitidos
                <button type="button" onClick={() => setD({ ...d, menus: defaultMenus(d.role) })} className="min-h-10 rounded-full px-3 text-xs font-semibold text-royal-text hover:bg-surface">Restaurar padrão do tipo</button>
              </span>
              <div className="flex flex-wrap gap-1.5">
                {MENUS.map((mn) => {
                  const locked = mn === "inicio" || d.role === "admin";
                  const on = locked || d.menus.includes(mn);
                  return (
                    <button key={mn} type="button" role="checkbox" aria-checked={on} aria-disabled={locked} onClick={() => !locked && setD({ ...d, menus: on ? d.menus.filter((x) => x !== mn) : [...d.menus, mn] })} className={`flex min-h-10 items-center gap-1.5 rounded-xl px-3 text-[13px] ${on ? "bg-royal-soft text-royal-text" : "bg-surface text-body"} ${locked ? "cursor-not-allowed opacity-70" : ""}`}>
                      <span className={`flex size-4 items-center justify-center rounded border ${on ? "border-royal bg-royal text-white" : "border-[#A9B0BC] bg-white"}`} aria-hidden="true">{on ? "✓" : ""}</span>
                      {MENU_LABEL[mn]}
                    </button>
                  );
                })}
              </div>
              <span className="text-xs text-muted">{d.role === "admin" ? "Administrador sempre tem todos os menus." : "A Visão geral fica sempre liberada."}</span>
            </div>
            {err && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{err}</p>}
            <div className="flex flex-wrap items-center gap-2.5">
              {d.userId && !editingSelf && (
                <button type="button" disabled={pending} onClick={() => confirm(`Remover o acesso de ${d.name} a esta clínica?`) && start(async () => { const r = await removeUser(d.userId!); if (r.error) setErr(r.error); else { setD(null); router.refresh(); } })} className="min-h-11 rounded-full px-4 text-[13px] font-semibold text-danger hover:bg-danger-soft">
                  Remover acesso
                </button>
              )}
              <span className="grow" />
              <button type="button" onClick={() => setD(null)} className="btn-ghost">Cancelar</button>
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const r = await saveUser(d);
                    if (r.error) setErr(r.error);
                    else {
                      setD(null);
                      router.refresh();
                    }
                  })
                }
                className="btn-primary"
              >
                {pending ? "Salvando…" : d.userId ? "Salvar alterações" : "Criar usuário"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
