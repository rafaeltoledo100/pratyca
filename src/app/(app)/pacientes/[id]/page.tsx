import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusChip } from "@/components/page-header";
import { can, requireMenu } from "@/lib/clinic";
import { createClient } from "@/lib/supabase/server";
import { ageFrom, fmtDate, fmtTime, initials } from "@/lib/format";
import { SPECIALTY_LABEL, type Specialty } from "@/lib/types";
import { setPatientActive } from "../actions";

export async function generateMetadata() {
  return { title: "Paciente" };
}

export default async function PatientPage({ params }: PageProps<"/pacientes/[id]">) {
  const { id } = await params;
  const ctx = await requireMenu("pacientes");
  const supabase = await createClient();

  const [{ data: patient }, { data: guardians }, { data: appts }, { data: links }, docs] = await Promise.all([
    supabase.from("patients").select("*").eq("id", id).eq("clinic_id", ctx.clinicId).maybeSingle(),
    supabase.from("guardians").select("*").eq("patient_id", id).order("created_at"),
    supabase.from("appointments").select("id, starts_at, status, professionals(full_name, specialty)").eq("patient_id", id).order("starts_at", { ascending: false }).limit(10),
    supabase.from("patient_professionals").select("professionals(id, full_name, specialty, color)").eq("patient_id", id),
    can(ctx, "documentos") ? supabase.from("documents").select("id, title, issued_at").eq("patient_id", id).order("issued_at", { ascending: false }) : Promise.resolve({ data: [] }),
  ]);
  if (!patient) notFound();

  const pros = (links ?? []).map((l) => l.professionals as unknown as { id: string; full_name: string; specialty: Specialty; color: string }).filter(Boolean);
  const phones = (patient.phones as string[] | null)?.length ? (patient.phones as string[]) : patient.phone ? [patient.phone] : [];
  const address = [
    [patient.street, patient.street_number].filter(Boolean).join(", "),
    patient.complement,
    patient.district,
    [patient.city, patient.state].filter(Boolean).join(" / "),
    patient.cep,
  ]
    .filter(Boolean)
    .join(" · ");
  const row = (label: string, value: React.ReactNode) => (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="text-[13px] text-ink">{value || "—"}</dd>
    </div>
  );

  return (
    <>
      <span className="text-[13px] text-muted"><Link href="/pacientes">Pacientes</Link> › Cadastro</span>

      <section className="card flex flex-wrap items-center gap-5" aria-label="Paciente">
        <span className="flex size-16 items-center justify-center rounded-[20px] bg-royal text-xl font-bold text-white" aria-hidden="true">{initials(patient.full_name)}</span>
        <div className="flex min-w-64 flex-1 flex-col gap-1.5">
          <h1 className="text-2xl font-light tracking-tight">{patient.full_name}</h1>
          <span className="text-[13px] text-body">{[ageFrom(patient.birth_date), patient.birth_date && `nasc. ${fmtDate(patient.birth_date)}`, patient.insurance ?? "Particular"].filter(Boolean).join(" · ")}</span>
          <span className="flex flex-wrap gap-1.5">
            {pros.map((p) => (
              <span key={p.id} className="chip gap-1.5 bg-royal-soft text-royal-text"><span className="size-2 rounded-full" style={{ background: p.color }} />{p.full_name} · {SPECIALTY_LABEL[p.specialty]}</span>
            ))}
            {pros.length === 0 && <span className="chip bg-[#F3E8F4] text-[#813F87]">Sem profissional associado</span>}
            {!patient.lgpd_consent_at && <span className="chip bg-[#FFF4E5] text-[#8A4B00]">Termo LGPD pendente</span>}
            {!patient.active && <span className="chip bg-surface text-muted">Inativo</span>}
          </span>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link href={`/pacientes/${id}/editar`} className="btn-ghost">Editar cadastro</Link>
          {can(ctx, "prontuario") && <Link href={`/prontuario?paciente=${id}`} className="btn-ghost">Abrir prontuário</Link>}
          {can(ctx, "documentos") && <Link href={`/documentos?paciente=${id}`} className="btn-ghost">Emitir documento</Link>}
          {can(ctx, "agenda") && <Link href={`/agenda?novo=1&paciente=${id}`} className="btn-dark">Agendar</Link>}
        </div>
      </section>

      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[3_1_460px] flex-col gap-4">
          <section className="card flex flex-col gap-4" aria-label="Dados do paciente">
            <h2 className="text-lg font-light">Dados do paciente</h2>
            <dl className="grid gap-4 sm:grid-cols-2">
              {row("RG", patient.rg)}
              {row("CPF", patient.cpf)}
              {row("Telefones", phones.join(" · "))}
              {row("E-mail", patient.email)}
              <div className="sm:col-span-2">{row("Endereço", address)}</div>
            </dl>
          </section>

          <section className="card flex flex-col gap-3" aria-label="Sessões">
            <h2 className="text-lg font-light">Últimas sessões</h2>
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

        <div className="flex min-w-0 flex-[2_1_320px] flex-col gap-4">
          <section className="card flex flex-col gap-3" aria-label="Responsáveis">
            <h2 className="text-base font-semibold">Responsável</h2>
            {(guardians ?? []).length === 0 && <p className="text-sm text-muted">Maior de idade, sem responsável cadastrado.</p>}
            {(guardians ?? []).map((g) => (
              <div key={g.id} className="flex flex-col rounded-2xl bg-subtle px-3.5 py-3 text-[13px]">
                <span className="font-semibold">{g.full_name}{g.relationship ? ` (${g.relationship})` : ""}</span>
                <span className="text-muted">{[g.cpf && `CPF ${g.cpf}`, g.phone, g.email].filter(Boolean).join(" · ")}</span>
                {g.financial_responsible && <span className="text-xs text-royal-text">Responsável financeiro</span>}
              </div>
            ))}
          </section>
          {can(ctx, "documentos") && (
            <section className="card flex flex-col gap-3" aria-label="Documentos do paciente">
              <h2 className="text-base font-semibold">Documentos</h2>
              {(docs.data ?? []).length === 0 && <p className="text-sm text-muted">Nenhum documento emitido.</p>}
              {(docs.data ?? []).map((d) => (
                <Link key={d.id} href={`/documentos/${d.id}`} className="flex justify-between gap-3 rounded-2xl bg-subtle px-3.5 py-2.5 text-[13px] hover:bg-surface">
                  <span className="truncate font-semibold">{d.title}</span>
                  <span className="text-muted">{fmtDate(d.issued_at)}</span>
                </Link>
              ))}
            </section>
          )}
          <form action={setPatientActive} className="card flex items-center justify-between gap-3">
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="active" value={patient.active ? "0" : "1"} />
            <span className="text-[13px] text-body">{patient.active ? "Paciente ativo na clínica." : "Paciente inativo."}</span>
            <button className="btn-ghost min-h-10">{patient.active ? "Inativar" : "Reativar"}</button>
          </form>
        </div>
      </div>
    </>
  );
}
