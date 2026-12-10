import Link from "next/link";
import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { getClinicContext } from "@/lib/clinic";
import { createClient } from "@/lib/supabase/server";
import { ageFrom, fmtDate, initials } from "@/lib/format";

export const metadata: Metadata = { title: "Pacientes" };

export default async function PatientsPage({ searchParams }: PageProps<"/pacientes">) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.trim() : "";
  const ctx = await getClinicContext();
  const supabase = await createClient();

  let req = supabase
    .from("patients")
    .select("id, full_name, birth_date, insurance, active, created_at, guardians(full_name, relationship)")
    .eq("clinic_id", ctx.clinicId)
    .order("full_name")
    .limit(200);
  if (query) {
    const safe = query.replace(/[%,()]/g, " ");
    req = req.or(`full_name.ilike.%${safe}%,cpf.ilike.%${safe}%,phone.ilike.%${safe}%`);
  }
  const { data: patients } = await req;
  const list = patients ?? [];

  return (
    <>
      <PageHeader eyebrow={`${list.length} ${list.length === 1 ? "paciente" : "pacientes"}`} title="Pacientes">
        <form className="flex h-11 min-w-64 items-center gap-2 rounded-full border border-line bg-white px-4" role="search">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5F636B" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <input name="q" defaultValue={query} aria-label="Buscar por nome, CPF ou telefone" placeholder="Nome, CPF ou telefone" className="w-full bg-transparent text-sm outline-none" />
        </form>
        <Link href="/pacientes/novo" className="btn-primary">+ Novo paciente</Link>
      </PageHeader>

      <section className="card overflow-x-auto p-2">
        {list.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted">{query ? "Nenhum paciente encontrado." : "Nenhum paciente cadastrado ainda."}</p>
        ) : (
          <table className="w-full min-w-[720px] border-separate border-spacing-0 text-[13px]">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th scope="col" className="w-[34%] border-b border-line px-4 py-3.5 font-semibold">Paciente</th>
                <th scope="col" className="w-[26%] border-b border-line px-4 py-3.5 font-semibold">Responsável</th>
                <th scope="col" className="w-[20%] border-b border-line px-4 py-3.5 font-semibold">Convênio</th>
                <th scope="col" className="w-[20%] border-b border-line px-4 py-3.5 font-semibold">Situação</th>
              </tr>
            </thead>
            <tbody>
              {list.map((p) => {
                const g = (p.guardians as { full_name: string; relationship: string | null }[])[0];
                return (
                  <tr key={p.id} className="hover:bg-subtle">
                    <th scope="row" className="border-b border-[#EEF0F3] px-4 py-3.5 text-left">
                      <Link href={`/pacientes/${p.id}`} className="flex items-center gap-3">
                        <span className="flex size-9 items-center justify-center rounded-full bg-royal text-xs font-bold text-white" aria-hidden="true">{initials(p.full_name)}</span>
                        <span className="flex flex-col">
                          <span className="font-bold">{p.full_name}</span>
                          <span className="text-xs font-normal text-muted">
                            {[ageFrom(p.birth_date), `desde ${fmtDate(p.created_at, { month: "short", year: "numeric" })}`].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                      </Link>
                    </th>
                    <td className="border-b border-[#EEF0F3] px-4 py-3.5 text-body">{g ? `${g.full_name}${g.relationship ? ` (${g.relationship})` : ""}` : "—"}</td>
                    <td className="border-b border-[#EEF0F3] px-4 py-3.5 text-body">{p.insurance ?? "Particular"}</td>
                    <td className="border-b border-[#EEF0F3] px-4 py-3.5">
                      <span className={`rounded-full px-2.5 py-1.5 text-[11px] font-semibold ${p.active ? "bg-royal-soft text-royal-text" : "bg-surface text-muted"}`}>{p.active ? "Ativo" : "Inativo"}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
