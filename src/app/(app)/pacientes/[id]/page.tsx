import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusChip } from "@/components/page-header";
import { getClinicContext, canSeeClinical } from "@/lib/clinic";
import { createClient } from "@/lib/supabase/server";
import { ageFrom, fmtDate, fmtTime, initials } from "@/lib/format";
import { RECORD_KIND_LABEL, SPECIALTY_LABEL, type RecordKind, type Specialty, type TemplateField } from "@/lib/types";
import { RecordForm } from "./record-form";
import { signRecord } from "../actions";

export default async function PatientPage({ params }: PageProps<"/pacientes/[id]">) {
  const { id } = await params;
  const ctx = await getClinicContext();
  const supabase = await createClient();
  const clinical = canSeeClinical(ctx.role);

  const [{ data: patient }, { data: guardians }, { data: appts }, records, templates, docs] = await Promise.all([
    supabase.from("patients").select("*").eq("id", id).eq("clinic_id", ctx.clinicId).maybeSingle(),
    supabase.from("guardians").select("*").eq("patient_id", id),
    supabase
      .from("appointments")
      .select("id, starts_at, status, professionals(full_name, specialty)")
      .eq("patient_id", id)
      .order("starts_at", { ascending: false })
      .limit(8),
    clinical
      ? supabase
          .from("clinical_records")
          .select("id, kind, specialty, content, signed_at, created_at, author_id, template_id, professionals(full_name), clinical_templates(fields)")
          .eq("patient_id", id)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    clinical
      ? supabase.from("clinical_templates").select("id, name, kind, specialty, fields").or(`clinic_id.is.null,clinic_id.eq.${ctx.clinicId}`).order("name")
      : Promise.resolve({ data: [] }),
    clinical
      ? supabase.from("documents").select("id, title, issued_at").eq("patient_id", id).order("issued_at", { ascending: false })
      : Promise.resolve({ data: [] }),
  ]);

  if (!patient) notFound();
  const specialties = Array.from(new Set((appts ?? []).map((a) => (a.professionals as unknown as { specialty: Specialty } | null)?.specialty).filter(Boolean))) as Specialty[];

  return (
    <>
      <span className="text-[13px] text-muted"><Link href="/pacientes">Pacientes</Link> › Prontuário</span>

      <section className="card flex flex-wrap items-center gap-5" aria-label="Paciente">
        <span className="flex size-16 items-center justify-center rounded-[20px] bg-royal text-xl font-extrabold text-white" aria-hidden="true">{initials(patient.full_name)}</span>
        <div className="flex min-w-64 flex-1 flex-col gap-1.5">
          <h1 className="text-2xl font-extrabold tracking-tight">{patient.full_name}</h1>
          <span className="text-[13px] text-body">
            {[ageFrom(patient.birth_date), patient.birth_date && `nasc. ${fmtDate(patient.birth_date)}`, patient.insurance ?? "Particular", patient.phone]
              .filter(Boolean)
              .join(" · ")}
          </span>
          <span className="flex flex-wrap gap-1.5">
            {specialties.map((s) => <span key={s} className="chip bg-royal-soft text-royal-text">{SPECIALTY_LABEL[s]}</span>)}
            {patient.allergies && <span className="chip bg-danger-soft text-danger">Alergia: {patient.allergies}</span>}
            {!patient.lgpd_consent_at && <span className="chip bg-[#FFF4E5] text-[#8A4B00]">Termo LGPD pendente</span>}
          </span>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {clinical && <Link href={`/documentos?paciente=${patient.id}`} className="btn-ghost">Emitir documento</Link>}
          <Link href={`/agenda?novo=1&paciente=${patient.id}`} className="btn-dark">Agendar</Link>
        </div>
      </section>

      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[3_1_460px] flex-col gap-4">
          {clinical ? (
            <section className="card flex flex-col gap-4" aria-label="Histórico">
              <h2 className="text-lg font-bold">Histórico do paciente</h2>
              {(records.data ?? []).length === 0 && <p className="rounded-2xl bg-subtle p-6 text-center text-sm text-muted">Nenhum registro ainda. Use o painel ao lado para registrar a anamnese ou a evolução.</p>}
              {(records.data ?? []).map((r) => {
                const fields = ((r.clinical_templates as unknown as { fields: TemplateField[] } | null)?.fields ?? []) as TemplateField[];
                const content = r.content as Record<string, string>;
                const pro = r.professionals as unknown as { full_name: string } | null;
                return (
                  <article key={r.id} className="flex gap-3.5">
                    <div className="flex flex-col items-center gap-1.5 pt-1">
                      <span className={`size-3 rounded-full ${r.kind === "evolucao" ? "bg-royal" : "bg-ink"}`} />
                      <span className="w-0.5 grow bg-line" />
                    </div>
                    <div className="flex flex-1 flex-col gap-1.5 pb-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold">{RECORD_KIND_LABEL[r.kind as RecordKind]}</span>
                        <span className="chip bg-surface text-body">{SPECIALTY_LABEL[r.specialty as Specialty]}</span>
                        {r.signed_at ? (
                          <span className="chip bg-ink text-white">Assinado</span>
                        ) : (
                          <span className="chip bg-[#FFF4E5] text-[#8A4B00]">Rascunho</span>
                        )}
                      </div>
                      <span className="text-xs text-muted">
                        {fmtDate(r.created_at)} {fmtTime(r.created_at)}{pro ? ` · ${pro.full_name}` : ""}
                      </span>
                      <dl className="flex flex-col gap-2">
                        {fields.filter((f) => content[f.key]).map((f) => (
                          <div key={f.key}>
                            <dt className="text-xs font-semibold text-muted">{f.label}</dt>
                            <dd className="whitespace-pre-line text-[13px] leading-relaxed text-body">{content[f.key]}</dd>
                          </div>
                        ))}
                      </dl>
                      {!r.signed_at && r.author_id === ctx.userId && (
                        <form action={signRecord}>
                          <input type="hidden" name="id" value={r.id} />
                          <input type="hidden" name="patient_id" value={patient.id} />
                          <button className="btn-ghost min-h-9 px-4 text-xs">Assinar registro</button>
                        </form>
                      )}
                    </div>
                  </article>
                );
              })}
            </section>
          ) : (
            <section className="card text-sm text-body">O prontuário é visível apenas para profissionais e administradores da clínica.</section>
          )}

          <section className="card flex flex-col gap-3" aria-label="Sessões">
            <h2 className="text-lg font-bold">Últimas sessões</h2>
            {(appts ?? []).length === 0 && <p className="text-sm text-muted">Nenhuma sessão agendada.</p>}
            {(appts ?? []).map((a) => {
              const pro = a.professionals as unknown as { full_name: string; specialty: Specialty } | null;
              return (
                <div key={a.id} className="flex items-center gap-3 rounded-2xl bg-subtle px-3.5 py-2.5 text-[13px]">
                  <span className="w-28 font-semibold">{fmtDate(a.starts_at)} {fmtTime(a.starts_at)}</span>
                  <span className="flex-1 truncate text-body">{pro ? `${SPECIALTY_LABEL[pro.specialty]} · ${pro.full_name}` : ""}</span>
                  <StatusChip status={a.status} />
                </div>
              );
            })}
          </section>
        </div>

        <div className="flex min-w-0 flex-[2_1_340px] flex-col gap-4">
          {clinical && (
            <RecordForm
              patientId={patient.id}
              templates={(templates.data ?? []).map((t) => ({ id: t.id, name: t.name, kind: t.kind as RecordKind, specialty: t.specialty as Specialty, fields: t.fields as TemplateField[] }))}
            />
          )}
          {clinical && (
            <section className="card flex flex-col gap-3" aria-label="Documentos do paciente">
              <h2 className="text-base font-bold">Documentos</h2>
              {(docs.data ?? []).length === 0 && <p className="text-sm text-muted">Nenhum documento emitido.</p>}
              {(docs.data ?? []).map((d) => (
                <Link key={d.id} href={`/documentos/${d.id}`} className="flex justify-between gap-3 rounded-2xl bg-subtle px-3.5 py-2.5 text-[13px] hover:bg-surface">
                  <span className="truncate font-semibold">{d.title}</span>
                  <span className="text-muted">{fmtDate(d.issued_at)}</span>
                </Link>
              ))}
            </section>
          )}
          <section className="card flex flex-col gap-3" aria-label="Responsáveis">
            <h2 className="text-base font-bold">Responsáveis</h2>
            {(guardians ?? []).length === 0 && <p className="text-sm text-muted">Nenhum responsável cadastrado.</p>}
            {(guardians ?? []).map((g) => (
              <div key={g.id} className="flex flex-col rounded-2xl bg-subtle px-3.5 py-3 text-[13px]">
                <span className="font-bold">{g.full_name}{g.relationship ? ` (${g.relationship})` : ""}</span>
                <span className="text-muted">{[g.phone, g.email].filter(Boolean).join(" · ")}</span>
                {g.financial_responsible && <span className="text-xs text-royal-text">Responsável financeiro</span>}
              </div>
            ))}
          </section>
        </div>
      </div>
    </>
  );
}

export async function generateMetadata() {
  return { title: "Prontuário" };
}
