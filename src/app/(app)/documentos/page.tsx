import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { canSeeClinical, getClinicContext } from "@/lib/clinic";
import { createClient } from "@/lib/supabase/server";
import { fmtDate } from "@/lib/format";
import { SPECIALTY_LABEL, type Specialty } from "@/lib/types";
import { IssueForm } from "./issue-form";
import { createTemplate } from "./actions";

export const metadata = { title: "Documentos" };

const KIND_LABEL: Record<string, string> = {
  laudo: "Laudo", atestado: "Atestado", pedido_exame: "Pedido de exame", relatorio: "Relatório", receituario: "Receituário", termo: "Termo", outro: "Outro",
};

export default async function DocumentsPage({ searchParams }: PageProps<"/documentos">) {
  const ctx = await getClinicContext();
  if (!canSeeClinical(ctx.role)) redirect("/");
  const { paciente } = await searchParams;
  const supabase = await createClient();

  const [{ data: templates }, { data: patients }, { data: pros }, { data: recent }] = await Promise.all([
    supabase.from("document_templates").select("id, name, kind, body, clinic_id").or(`clinic_id.is.null,clinic_id.eq.${ctx.clinicId}`).order("name"),
    supabase.from("patients").select("id, full_name, birth_date, created_at, guardians(full_name)").eq("clinic_id", ctx.clinicId).eq("active", true).order("full_name").limit(500),
    supabase.from("professionals").select("id, full_name, specialty").eq("clinic_id", ctx.clinicId).eq("active", true).order("full_name"),
    supabase.from("documents").select("id, title, kind, issued_at, patients(full_name), professionals(full_name)").eq("clinic_id", ctx.clinicId).order("issued_at", { ascending: false }).limit(12),
  ]);

  return (
    <>
      <PageHeader eyebrow="Modelos da clínica e documentos emitidos" title="Documentos clínicos" />
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[3_1_480px] flex-col gap-4">
          <IssueForm
            clinicName={ctx.clinicName}
            defaultPatient={typeof paciente === "string" ? paciente : undefined}
            templates={(templates ?? []).map((t) => ({ id: t.id, name: t.name, kind: t.kind, body: t.body, own: t.clinic_id !== null }))}
            patients={(patients ?? []).map((p) => ({
              id: p.id,
              name: p.full_name,
              birth: p.birth_date,
              guardian: (p.guardians as { full_name: string }[])[0]?.full_name ?? null,
              since: fmtDate(p.created_at, { month: "long", year: "numeric" }),
            }))}
            professionals={(pros ?? []).map((p) => ({ id: p.id, label: `${p.full_name} · ${SPECIALTY_LABEL[p.specialty as Specialty]}` }))}
          />
          <details className="card">
            <summary className="cursor-pointer text-base font-bold">Criar modelo próprio da clínica</summary>
            <form action={createTemplate} className="mt-4 flex flex-col gap-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="field">Nome do modelo<input name="name" required className="input" /></label>
                <label className="field">Tipo
                  <select name="kind" className="input">
                    {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </label>
              </div>
              <label className="field">Texto
                <textarea name="body" rows={6} required className="input py-3" placeholder="Use {PACIENTE}, {NASCIMENTO}, {RESPONSAVEL}, {DATA}, {INICIO}, {CLINICA}" />
              </label>
              <button className="btn-primary self-start">Salvar modelo</button>
            </form>
          </details>
        </div>

        <section className="card flex min-w-0 flex-[2_1_300px] flex-col gap-2.5" aria-label="Emitidos recentemente">
          <h2 className="text-lg font-bold">Emitidos recentemente</h2>
          {(recent ?? []).length === 0 && <p className="text-sm text-muted">Nenhum documento emitido ainda.</p>}
          {(recent ?? []).map((d) => {
            const p = d.patients as unknown as { full_name: string } | null;
            const pro = d.professionals as unknown as { full_name: string } | null;
            return (
              <Link key={d.id} href={`/documentos/${d.id}`} className="flex items-center gap-3 rounded-2xl bg-subtle p-3 hover:bg-surface">
                <span className="flex size-9 items-center justify-center rounded-xl bg-royal-soft text-[10px] font-extrabold text-royal-text" aria-hidden="true">DOC</span>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-[13px] font-bold">{d.title}</span>
                  <span className="truncate text-xs text-muted">{[p?.full_name, fmtDate(d.issued_at), pro?.full_name].filter(Boolean).join(" · ")}</span>
                </span>
              </Link>
            );
          })}
        </section>
      </div>
    </>
  );
}
