import Link from "next/link";
import type { Metadata } from "next";
import { requireMenu } from "@/lib/clinic";
import { createClient } from "@/lib/supabase/server";
import { ageFrom, fmtDate, fmtTime, initials } from "@/lib/format";
import { PALETTE } from "@/lib/palette";
import { SPECIALTY_LABEL, type Specialty } from "@/lib/types";
import { associate, dissociate, setColor } from "./actions";
import { ProForm } from "./pro-form";

export const metadata: Metadata = { title: "Equipe" };

export default async function EquipePage({ searchParams }: PageProps<"/equipe">) {
  const ctx = await requireMenu("equipe");
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const supabase = await createClient();

  const [{ data: pros }, { data: patients }, { data: links }, { data: next }] = await Promise.all([
    supabase.from("professionals").select("id, full_name, specialty, council_number, cpf, phone, email, repasse_percent, color").eq("clinic_id", ctx.clinicId).eq("active", true).order("full_name"),
    supabase.from("patients").select("id, full_name, birth_date, guardians(full_name, relationship)").eq("clinic_id", ctx.clinicId).eq("active", true).order("full_name").limit(1000),
    supabase.from("patient_professionals").select("patient_id, professional_id").eq("clinic_id", ctx.clinicId),
    supabase.from("appointments").select("patient_id, professional_id, starts_at").eq("clinic_id", ctx.clinicId).in("status", ["agendada", "confirmada"]).gte("starts_at", new Date().toISOString()).order("starts_at"),
  ]);

  const list = pros ?? [];
  const allPatients = patients ?? [];
  const pById = new Map(allPatients.map((p) => [p.id, p]));
  const proName = new Map(list.map((p) => [p.id, p.full_name]));
  const prosOfPatient = new Map<string, string[]>();
  for (const l of links ?? []) prosOfPatient.set(l.patient_id, [...(prosOfPatient.get(l.patient_id) ?? []), l.professional_id]);
  const orphans = allPatients.filter((p) => !prosOfPatient.has(p.id));

  const cur = list.find((p) => p.id === str("pro")) ?? list[0];
  const cart = cur ? (links ?? []).filter((l) => l.professional_id === cur.id).map((l) => pById.get(l.patient_id)).filter((p): p is NonNullable<typeof p> => !!p) : [];
  const nextWith = (patientId: string, proId: string) => (next ?? []).find((a) => a.patient_id === patientId && a.professional_id === proId)?.starts_at;
  const guardian = (p: (typeof allPatients)[number]) => {
    const g = (p.guardians as { full_name: string; relationship: string | null }[])[0];
    return g ? `${g.full_name}${g.relationship ? ` (${g.relationship})` : ""}` : "—";
  };

  const showAssoc = str("assoc") === "1" && cur;
  const q = str("q").toLowerCase();
  const cands = showAssoc ? allPatients.filter((p) => !cart.some((c) => c.id === p.id) && (!q || p.full_name.toLowerCase().includes(q))) : [];
  const editId = str("editar");
  const editing = str("novo") === "1" ? null : list.find((p) => p.id === editId);
  const base = cur ? `/equipe?pro=${cur.id}` : "/equipe";
  const ok = str("ok");

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-[13px] text-muted">{list.length} profissionais · {allPatients.length} pacientes ativos · {orphans.length} sem profissional</span>
          <h1 className="text-3xl font-light tracking-tight">Equipe</h1>
        </div>
        <Link href={cur ? `/equipe?pro=${cur.id}&novo=1` : "/equipe?novo=1"} className="btn-primary">+ Novo profissional</Link>
      </header>

      {ok && <p role="status" className="rounded-2xl bg-[#DDF5E4] px-4 py-3 text-sm text-[#146C2E]">{ok === "1" ? "Paciente associado" : `${ok} pacientes associados`}. O cadastro do paciente já mostra o profissional.</p>}

      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-4">
          <section aria-label="Profissionais" className="card flex flex-col gap-2">
            <span className="text-xs font-bold tracking-widest text-muted">PROFISSIONAIS</span>
            {list.length === 0 && <span className="text-sm text-muted">Nenhum profissional cadastrado.</span>}
            {list.map((p) => {
              const on = p.id === cur?.id;
              const n = (links ?? []).filter((l) => l.professional_id === p.id).length;
              return (
                <Link key={p.id} href={`/equipe?pro=${p.id}`} aria-current={on ? "true" : undefined} className={`flex items-center gap-3 rounded-2xl p-2.5 ${on ? "bg-ink text-white" : "hover:bg-subtle"}`}>
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white" style={{ background: p.color }} aria-hidden="true">{initials(p.full_name)}</span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-semibold">{p.full_name}</span>
                    <span className={`truncate text-xs ${on ? "text-[#C9CBD1]" : "text-muted"}`}>{SPECIALTY_LABEL[p.specialty as Specialty]}{p.council_number ? ` · ${p.council_number}` : ""}</span>
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${on ? "bg-white/15" : "bg-surface"}`} title="Pacientes na carteira">{n}</span>
                </Link>
              );
            })}
          </section>

          <section aria-label="Pacientes sem profissional" className="card flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">Sem profissional</span>
              <span className="rounded-full bg-[#F3E8F4] px-2 py-0.5 text-xs font-semibold text-[#813F87]">{orphans.length}</span>
            </div>
            {orphans.length === 0 && <span className="text-xs text-muted">Todos os pacientes já têm profissional.</span>}
            {orphans.slice(0, 20).map((o) => (
              <form key={o.id} action={associate} className="flex items-center justify-between gap-2 rounded-xl bg-subtle px-3 py-2">
                <input type="hidden" name="pro" value={cur?.id ?? ""} />
                <input type="hidden" name="patient" value={o.id} />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-[13px] font-semibold">{o.full_name}</span>
                  <span className="text-xs text-muted">{ageFrom(o.birth_date) ?? ""}</span>
                </span>
                {cur && <button className="min-h-10 shrink-0 rounded-full border border-line bg-white px-3 text-xs font-semibold hover:border-ink">Associar a {cur.full_name.replace(/^Dra?\.\s*/, "").split(" ")[0]}</button>}
              </form>
            ))}
          </section>
        </div>

        {cur && (
          <section aria-label="Profissional selecionado" className="card flex min-w-0 flex-[3_1_560px] flex-col gap-5">
            <div className="flex flex-wrap items-center gap-4">
              <span className="flex size-14 items-center justify-center rounded-[18px] text-lg font-bold text-white" style={{ background: cur.color }} aria-hidden="true">{initials(cur.full_name)}</span>
              <div className="flex min-w-48 flex-1 flex-col gap-0.5">
                <span className="text-xl font-light">{cur.full_name}</span>
                <span className="text-[13px] text-body">{SPECIALTY_LABEL[cur.specialty as Specialty]}{cur.council_number ? ` · ${cur.council_number}` : ""}</span>
              </div>
              <Link href={`/equipe?pro=${cur.id}&editar=${cur.id}`} className="btn-ghost">Editar dados</Link>
            </div>
            <dl className="grid gap-3 sm:grid-cols-3">
              {[["TELEFONE", cur.phone], ["E-MAIL", cur.email], ["REPASSE", `${Number(cur.repasse_percent)}%`]].map(([l, v]) => (
                <div key={l} className="flex flex-col gap-0.5 rounded-2xl bg-subtle px-3.5 py-2.5">
                  <dt className="text-xs font-bold tracking-widest text-muted">{l}</dt>
                  <dd className="truncate text-[13px]">{v || "—"}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-col gap-2">
              <span className="flex flex-col">
                <span className="text-sm font-semibold">Cor na agenda</span>
                <span className="text-xs text-muted">Os cards de {cur.full_name} na agenda usam esta cor.</span>
              </span>
              <form action={setColor} role="radiogroup" aria-label="Cor do profissional na agenda" className="flex flex-wrap gap-2">
                <input type="hidden" name="id" value={cur.id} />
                {PALETTE.map(([c, name]) => (
                  <button key={c} name="color" value={c} role="radio" aria-checked={cur.color === c} aria-label={name} title={name} className={`size-11 rounded-full ${cur.color === c ? "ring-2 ring-ink ring-offset-2" : ""}`} style={{ background: c }} />
                ))}
              </form>
            </div>

            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="flex flex-col">
                  <h2 className="text-lg font-light">Carteira de pacientes</h2>
                  <span className="text-xs text-muted">{cart.length} {cart.length === 1 ? "paciente atendido" : "pacientes atendidos"} por {cur.full_name}</span>
                </span>
                <Link href={`/equipe?pro=${cur.id}&assoc=1`} className="btn-dark">+ Associar paciente</Link>
              </div>
              {cart.length === 0 ? (
                <div className="rounded-2xl bg-subtle p-6 text-center text-sm text-muted">Nenhum paciente na carteira ainda. Use &quot;Associar paciente&quot; para incluir.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] border-separate border-spacing-0 text-[13px]">
                    <thead>
                      <tr className="text-left text-xs text-muted">
                        {["Paciente", "Responsável", "Também atende", "Próxima sessão"].map((h) => <th key={h} scope="col" className="border-b border-line px-3 py-3 font-semibold">{h}</th>)}
                        <th scope="col" className="border-b border-line px-3 py-3"><span className="sr-only">Ações</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {cart.map((c) => {
                        const others = (prosOfPatient.get(c.id) ?? []).filter((id) => id !== cur.id).map((id) => proName.get(id)).filter(Boolean);
                        const nx = nextWith(c.id, cur.id);
                        return (
                          <tr key={c.id}>
                            <th scope="row" className="border-b border-[#EEF0F3] px-3 py-2.5 text-left">
                              <Link href={`/pacientes/${c.id}`} className="flex items-center gap-2.5">
                                <span className="flex size-8 items-center justify-center rounded-full bg-royal text-xs font-bold text-white" aria-hidden="true">{initials(c.full_name)}</span>
                                <span className="flex flex-col">
                                  <span className="font-semibold">{c.full_name}</span>
                                  <span className="text-xs font-normal text-muted">{ageFrom(c.birth_date) ?? ""}</span>
                                </span>
                              </Link>
                            </th>
                            <td className="border-b border-[#EEF0F3] px-3 py-2.5 text-body">{guardian(c)}</td>
                            <td className="border-b border-[#EEF0F3] px-3 py-2.5 text-body">{others.length ? others.join(", ") : "—"}</td>
                            <td className="border-b border-[#EEF0F3] px-3 py-2.5 text-body">{nx ? `${fmtDate(nx, { day: "2-digit", month: "2-digit" })} · ${fmtTime(nx)}` : "—"}</td>
                            <td className="border-b border-[#EEF0F3] px-3 py-2.5 text-right">
                              <form action={dissociate}>
                                <input type="hidden" name="pro" value={cur.id} />
                                <input type="hidden" name="patient" value={c.id} />
                                <button aria-label={`Remover ${c.full_name} da carteira`} className="min-h-10 rounded-full px-3 text-xs font-semibold text-danger hover:bg-danger-soft">Remover</button>
                              </form>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <span className="text-xs text-muted">Ao associar ou remover, o cadastro do paciente é atualizado na hora com os profissionais que o atendem.</span>
            </div>
          </section>
        )}
      </div>

      {showAssoc && cur && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/40 p-4 md:p-8">
          <div role="dialog" aria-modal="true" aria-labelledby="assoc-titulo" className="flex w-full max-w-[520px] flex-col gap-4 rounded-3xl bg-white p-6">
            <div className="flex items-start justify-between">
              <span className="flex flex-col">
                <h2 id="assoc-titulo" className="text-xl font-light">Associar paciente</h2>
                <span className="text-[13px] text-muted">à carteira de {cur.full_name}</span>
              </span>
              <Link href={base} aria-label="Fechar" className="flex size-11 items-center justify-center rounded-full hover:bg-surface">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12" /></svg>
              </Link>
            </div>
            <form className="flex">
              <input type="hidden" name="pro" value={cur.id} />
              <input type="hidden" name="assoc" value="1" />
              <input name="q" type="search" defaultValue={str("q")} aria-label="Buscar paciente cadastrado" placeholder="Buscar paciente cadastrado" className="input w-full" autoFocus />
            </form>
            <form action={associate} className="flex flex-col gap-3">
              <input type="hidden" name="pro" value={cur.id} />
              <div className="flex max-h-[50vh] flex-col gap-1.5 overflow-y-auto">
                {cands.length === 0 && <span className="text-sm text-muted">Nenhum paciente disponível para associar.</span>}
                {cands.map((k) => {
                  const current = (prosOfPatient.get(k.id) ?? []).map((id) => proName.get(id)).filter(Boolean);
                  return (
                    <label key={k.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl bg-subtle px-3 py-2">
                      <input type="checkbox" name="patient" value={k.id} className="size-4 accent-royal" />
                      <span className="flex flex-col">
                        <span className="text-[13px] font-semibold">{k.full_name}</span>
                        <span className="text-xs text-muted">{ageFrom(k.birth_date) ?? ""} · {current.length ? `atende com ${current.join(", ")}` : "sem profissional"}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
              <div className="flex justify-end gap-2.5">
                <Link href={base} className="btn-ghost">Cancelar</Link>
                <button className="btn-primary">Associar selecionados</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {(str("novo") === "1" || editing) && (
        <ProForm
          closeHref={base}
          initial={
            editing
              ? {
                  id: editing.id,
                  full_name: editing.full_name,
                  specialty: editing.specialty as Specialty,
                  council_number: editing.council_number ?? "",
                  cpf: editing.cpf ?? "",
                  phone: editing.phone ?? "",
                  email: editing.email ?? "",
                  repasse_percent: Number(editing.repasse_percent),
                  color: editing.color,
                }
              : { full_name: "", specialty: "psicologia", council_number: "", cpf: "", phone: "", email: "", repasse_percent: 50, color: PALETTE[list.length % PALETTE.length][0] }
          }
        />
      )}
    </>
  );
}
