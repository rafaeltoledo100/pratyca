import Link from "next/link";
import type { Metadata } from "next";
import { can, requireMenu } from "@/lib/clinic";
import { createClient } from "@/lib/supabase/server";
import { ageFrom, fmtDate, fmtTime, initials } from "@/lib/format";
import { SPECIALTY_LABEL, type Specialty } from "@/lib/types";

export const metadata: Metadata = { title: "Pacientes" };

export default async function PatientsPage({ searchParams }: PageProps<"/pacientes">) {
  const sp = await searchParams;
  const query = typeof sp.q === "string" ? sp.q.trim() : "";
  const spec = typeof sp.esp === "string" && sp.esp in SPECIALTY_LABEL ? (sp.esp as Specialty) : null;
  const ctx = await requireMenu("pacientes");
  const supabase = await createClient();

  const [{ data: patients }, { data: links }, { data: next }, activeQ, inactiveQ] = await Promise.all([
    supabase
      .from("patients")
      .select("id, full_name, birth_date, cpf, insurance, active, created_at, guardians(full_name, relationship)")
      .eq("clinic_id", ctx.clinicId)
      .order("full_name")
      .limit(1000),
    supabase.from("patient_professionals").select("patient_id, professionals(full_name, specialty)").eq("clinic_id", ctx.clinicId),
    supabase.from("appointments").select("patient_id, starts_at").eq("clinic_id", ctx.clinicId).in("status", ["agendada", "confirmada"]).gte("starts_at", new Date().toISOString()).order("starts_at"),
    supabase.from("patients").select("id", { count: "exact", head: true }).eq("clinic_id", ctx.clinicId).eq("active", true),
    supabase.from("patients").select("id", { count: "exact", head: true }).eq("clinic_id", ctx.clinicId).eq("active", false),
  ]);

  const prosOf = new Map<string, { full_name: string; specialty: Specialty }[]>();
  for (const l of links ?? []) {
    const p = l.professionals as unknown as { full_name: string; specialty: Specialty } | null;
    if (p) prosOf.set(l.patient_id, [...(prosOf.get(l.patient_id) ?? []), p]);
  }
  const nextOf = new Map<string, string>();
  for (const a of next ?? []) if (!nextOf.has(a.patient_id)) nextOf.set(a.patient_id, a.starts_at);

  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const nq = norm(query);
  const digits = query.replace(/\D/g, "");
  const list = (patients ?? []).filter((p) => {
    const g = (p.guardians as { full_name: string }[]).map((x) => x.full_name).join(" ");
    const hit = !query || norm(p.full_name).includes(nq) || norm(g).includes(nq) || (digits.length >= 3 && (p.cpf ?? "").replace(/\D/g, "").includes(digits));
    const sOk = !spec || (prosOf.get(p.id) ?? []).some((x) => x.specialty === spec);
    return hit && sOk;
  });

  const chip = (on: boolean) => `flex min-h-10 items-center rounded-full px-4 text-[13px] font-semibold ${on ? "bg-ink text-white" : "bg-white text-body hover:bg-subtle"}`;
  const href = (esp: Specialty | null) => `/pacientes?${new URLSearchParams({ ...(query ? { q: query } : {}), ...(esp ? { esp } : {}) })}`;

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-[13px] text-muted">{activeQ.count ?? 0} ativos · {inactiveQ.count ?? 0} inativos</span>
          <h1 className="text-3xl font-light tracking-tight">Pacientes</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <form role="search" className="flex h-11 min-w-64 items-center gap-2 rounded-full border border-line bg-white px-4">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5F636B" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            {spec && <input type="hidden" name="esp" value={spec} />}
            <input name="q" type="search" defaultValue={query} aria-label="Buscar por nome, CPF ou responsável" placeholder="Nome, CPF ou responsável" className="w-full bg-transparent text-sm outline-none" />
          </form>
          <Link href="/pacientes/novo" className="btn-primary">+ Novo paciente</Link>
        </div>
      </header>

      <div role="group" aria-label="Filtrar por especialidade" className="flex flex-wrap gap-2">
        <Link href={href(null)} aria-current={!spec ? "true" : undefined} className={chip(!spec)}>Todos</Link>
        {(Object.keys(SPECIALTY_LABEL) as Specialty[]).map((s) => (
          <Link key={s} href={href(s)} aria-current={spec === s ? "true" : undefined} className={chip(spec === s)}>{SPECIALTY_LABEL[s]}</Link>
        ))}
      </div>

      <section aria-label="Lista de pacientes" className="card overflow-x-auto p-2">
        {list.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted">{query || spec ? "Nenhum paciente encontrado." : "Nenhum paciente cadastrado ainda."}</p>
        ) : (
          <table className="w-full min-w-[880px] border-separate border-spacing-0 text-[13px]">
            <thead>
              <tr className="text-left text-xs text-muted">
                {["Paciente", "Responsável", "Profissionais", "Próxima sessão", "Convênio", "Situação"].map((h) => (
                  <th key={h} scope="col" className="border-b border-line px-4 py-3.5 font-semibold">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.map((p) => {
                const g = (p.guardians as { full_name: string; relationship: string | null }[])[0];
                const pros = prosOf.get(p.id) ?? [];
                const nx = nextOf.get(p.id);
                return (
                  <tr key={p.id} className="hover:bg-subtle">
                    <th scope="row" className="border-b border-[#EEF0F3] px-4 py-3 text-left">
                      <Link href={`/pacientes/${p.id}`} className="flex items-center gap-3">
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-royal text-xs font-bold text-white" aria-hidden="true">{initials(p.full_name)}</span>
                        <span className="flex flex-col">
                          <span className="font-semibold">{p.full_name}</span>
                          <span className="text-xs font-normal text-muted">{[ageFrom(p.birth_date), `desde ${fmtDate(p.created_at, { month: "short", year: "numeric" })}`].filter(Boolean).join(" · ")}</span>
                        </span>
                      </Link>
                    </th>
                    <td className="border-b border-[#EEF0F3] px-4 py-3 text-body">{g ? `${g.full_name}${g.relationship ? ` (${g.relationship})` : ""}` : "—"}</td>
                    <td className="border-b border-[#EEF0F3] px-4 py-3">
                      <span className="flex flex-wrap gap-1">
                        {pros.map((x) => (
                          <span key={x.full_name} title={SPECIALTY_LABEL[x.specialty]} className="rounded-lg bg-royal-soft px-2 py-1 text-xs text-royal-text">{x.full_name.replace(/^Dra?\.\s*/, "").split(" ")[0]}</span>
                        ))}
                        {pros.length === 0 &&
                          (can(ctx, "equipe") ? (
                            <Link href={`/equipe?paciente=${p.id}`} className="rounded-lg bg-[#F3E8F4] px-2 py-1 text-xs text-[#813F87]">Sem profissional · associar</Link>
                          ) : (
                            <span className="text-xs text-muted">Sem profissional</span>
                          ))}
                      </span>
                    </td>
                    <td className="border-b border-[#EEF0F3] px-4 py-3 text-body">{nx ? `${fmtDate(nx, { day: "2-digit", month: "2-digit" })} · ${fmtTime(nx)}` : "—"}</td>
                    <td className="border-b border-[#EEF0F3] px-4 py-3 text-body">{p.insurance ?? "Particular"}</td>
                    <td className="border-b border-[#EEF0F3] px-4 py-3">
                      <span className={`rounded-full px-2.5 py-1.5 text-xs font-semibold ${p.active ? "bg-royal-soft text-royal-text" : "bg-surface text-muted"}`}>{p.active ? "Ativo" : "Inativo"}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
      <span className="text-xs text-muted">Os profissionais de cada paciente vêm da carteira montada em Equipe.</span>
    </>
  );
}
