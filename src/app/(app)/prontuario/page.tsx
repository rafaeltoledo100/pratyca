import Link from "next/link";
import type { Metadata } from "next";
import { canWriteClinical, can, requireMenu } from "@/lib/clinic";
import { createClient } from "@/lib/supabase/server";
import { loadForms } from "@/lib/forms";
import { ageFrom, fmtDate, fmtLongDate, fmtTime, initials, todayISO, TZ_OFFSET } from "@/lib/format";
import { RECORD_KIND_LABEL, SPECIALTY_LABEL, STATUS_LABEL, type AppointmentStatus, type RecordKind, type Specialty, type TemplateField } from "@/lib/types";
import { FillForm } from "./fill-form";
import { signRecord } from "./actions";

export const metadata: Metadata = { title: "Prontuário" };

export default async function ProntuarioPage({ searchParams }: PageProps<"/prontuario">) {
  const ctx = await requireMenu("prontuario");
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).trim() : "");
  const q = str("q");
  const sessaoId = str("sessao");
  let pacienteId = str("paciente");
  const today = todayISO();
  const supabase = await createClient();

  const [{ data: todays }, results] = await Promise.all([
    supabase
      .from("appointments")
      .select("id, starts_at, status, patient_id, professional_id, patients(full_name), professionals(full_name, specialty)")
      .eq("clinic_id", ctx.clinicId)
      .in("status", ["confirmada", "realizada"])
      .gte("starts_at", `${today}T00:00:00${TZ_OFFSET}`)
      .lte("starts_at", `${today}T23:59:59${TZ_OFFSET}`)
      .order("starts_at"),
    q.length >= 2
      ? supabase.from("patients").select("id, full_name, birth_date").eq("clinic_id", ctx.clinicId).ilike("full_name", `%${q.replace(/[%,()]/g, " ")}%`).order("full_name").limit(12)
      : Promise.resolve({ data: null }),
  ]);
  const strip = todays ?? [];

  // Sessão escolhida (do dia ou vinda da agenda).
  const { data: sess } = sessaoId
    ? await supabase.from("appointments").select("id, starts_at, ends_at, status, patient_id, professional_id, professionals(full_name, specialty)").eq("id", sessaoId).eq("clinic_id", ctx.clinicId).maybeSingle()
    : { data: null };
  if (sess) pacienteId = sess.patient_id;

  const patientQ = pacienteId
    ? await Promise.all([
        supabase.from("patients").select("id, full_name, birth_date, insurance").eq("id", pacienteId).eq("clinic_id", ctx.clinicId).maybeSingle(),
        supabase.from("patient_professionals").select("professionals(full_name, specialty)").eq("patient_id", pacienteId),
        supabase
          .from("clinical_records")
          .select("id, kind, specialty, content, signed_at, created_at, author_id, appointment_id, template_id, professionals(full_name), clinical_templates(name, fields)")
          .eq("patient_id", pacienteId)
          .order("created_at", { ascending: false }),
      ])
    : null;
  const patient = patientQ?.[0].data ?? null;
  const pros = (patientQ?.[1].data ?? []).map((l) => l.professionals as unknown as { full_name: string; specialty: Specialty }).filter(Boolean);
  const records = patientQ?.[2].data ?? [];

  // Sessão de hoje para o paciente (se não veio pela faixa).
  const session = sess ?? strip.find((a) => a.patient_id === pacienteId) ?? null;
  const sessDay = session ? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(session.starts_at)) : null;
  const sessPro = session ? (session.professionals as unknown as { full_name: string; specialty: Specialty } | null) : null;
  const isToday = sessDay === today;
  const confirmed = session && ["confirmada", "realizada"].includes(session.status);
  const mine = session && (ctx.role === "admin" || ctx.professionalIds.includes(session.professional_id));
  const signedHere = session ? records.find((r) => r.appointment_id === session.id && r.signed_at) : undefined;
  const draft = session ? records.find((r) => r.appointment_id === session.id && !r.signed_at && r.author_id === ctx.userId) : undefined;
  const canRelease = !!session && isToday && confirmed && canWriteClinical(ctx.role) && mine && !signedHere;

  let lockText = "";
  if (session && !signedHere) {
    if (!isToday) lockText = `Sessão de ${fmtDate(session.starts_at)}. O preenchimento só é liberado no dia de uma sessão confirmada.`;
    else if (!confirmed) lockText = `Sessão ${STATUS_LABEL[session.status as AppointmentStatus].toLowerCase()}. O preenchimento só é liberado quando a sessão está confirmada.`;
    else if (!canWriteClinical(ctx.role)) lockText = "Só o profissional da sessão (ou um administrador) libera e preenche o prontuário.";
    else if (!mine) lockText = "Esta sessão é de outro profissional.";
  }

  const forms = canRelease && sessPro ? (await loadForms(supabase, ctx.clinicId)).filter((f) => f.specialty === sessPro.specialty) : [];

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-[13px] text-muted">{fmtLongDate(today)}</span>
          <h1 className="text-3xl font-light tracking-tight">Prontuários</h1>
        </div>
        <div className="relative">
          <form role="search" className="flex h-11 min-w-72 items-center gap-2 rounded-full border border-line bg-white px-4">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5F636B" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            <input name="q" type="search" defaultValue={q} aria-label="Pesquisar paciente" placeholder="Pesquisar paciente pelo nome" className="w-full bg-transparent text-sm outline-none" />
          </form>
          {results.data && (
            <div role="listbox" aria-label="Resultados" className="absolute right-0 top-12 z-20 flex w-full min-w-72 flex-col gap-1 rounded-2xl bg-white p-2 shadow-lg ring-1 ring-line">
              {results.data.length === 0 && <span className="p-3 text-sm text-muted">Nenhum paciente encontrado.</span>}
              {results.data.map((r) => {
                const t = strip.find((a) => a.patient_id === r.id);
                return (
                  <Link key={r.id} role="option" aria-selected={r.id === pacienteId} href={`/prontuario?paciente=${r.id}`} className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 hover:bg-surface">
                    <span className="flex flex-col">
                      <span className="text-sm font-semibold">{r.full_name}</span>
                      <span className="text-xs text-muted">{ageFrom(r.birth_date) ?? ""}</span>
                    </span>
                    {t && <span className="rounded-full bg-[#DDF5E4] px-2 py-1 text-xs text-[#146C2E]">hoje {fmtTime(t.starts_at)}</span>}
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </header>

      <section aria-label="Sessões confirmadas de hoje" className="card flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-light">Agenda do dia · confirmadas</h2>
          <span className="text-[13px] text-muted">{strip.length} {strip.length === 1 ? "sessão" : "sessões"}</span>
        </div>
        {strip.length === 0 ? (
          <span className="text-sm text-muted">Nenhuma sessão confirmada hoje.</span>
        ) : (
          <div role="list" className="flex gap-2.5 overflow-x-auto pb-1 [scrollbar-width:thin]">
            {strip.map((a) => {
              const on = session?.id === a.id;
              const pp = a.professionals as unknown as { full_name: string; specialty: Specialty } | null;
              return (
                <Link key={a.id} role="listitem" href={`/prontuario?sessao=${a.id}`} aria-current={on ? "true" : undefined} className={`flex min-w-52 shrink-0 flex-col gap-0.5 rounded-2xl p-3.5 ${on ? "bg-ink text-white" : "bg-subtle hover:bg-surface"}`}>
                  <span className="text-xs font-semibold">{fmtTime(a.starts_at)}{a.status === "realizada" ? " · realizada" : ""}</span>
                  <span className="truncate text-sm font-semibold">{(a.patients as unknown as { full_name: string } | null)?.full_name}</span>
                  <span className={`truncate text-xs ${on ? "text-[#C9CBD1]" : "text-muted"}`}>{pp ? `${SPECIALTY_LABEL[pp.specialty]} · ${pp.full_name}` : ""}</span>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <section aria-label="Prontuário" className="card flex flex-col gap-5">
        {!patient ? (
          <div className="flex flex-col items-center gap-1.5 p-10 text-center">
            <span className="text-lg font-light">Selecione um paciente</span>
            <span className="text-sm text-muted">Clique em uma sessão da agenda do dia ou pesquise o paciente pelo nome para ver o histórico.</span>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-4">
              <span className="flex size-14 items-center justify-center rounded-[18px] bg-royal text-lg font-bold text-white" aria-hidden="true">{initials(patient.full_name)}</span>
              <div className="flex min-w-56 flex-1 flex-col gap-1">
                <span className="text-xl font-light">{patient.full_name}</span>
                <span className="text-[13px] text-body">{[ageFrom(patient.birth_date), patient.insurance ?? "Particular"].filter(Boolean).join(" · ")}</span>
                <span className="flex flex-wrap gap-1.5">
                  {pros.map((p) => <span key={p.full_name} className="chip bg-royal-soft text-royal-text">{p.full_name} · {SPECIALTY_LABEL[p.specialty]}</span>)}
                </span>
              </div>
              <div className="flex gap-2">
                {can(ctx, "pacientes") && <Link href={`/pacientes/${patient.id}`} className="btn-ghost">Cadastro</Link>}
                {can(ctx, "documentos") && <Link href={`/documentos?paciente=${patient.id}`} className="btn-ghost">Emitir documento</Link>}
              </div>
            </div>

            {session && (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-2 text-[13px]">
                  <span className="flex items-center gap-1.5 font-semibold"><span className="size-2 rounded-full bg-royal" />{fmtDate(session.starts_at, { weekday: "long", day: "2-digit", month: "2-digit" })} · {fmtTime(session.starts_at)}</span>
                  <span className="text-body">{sessPro ? `${SPECIALTY_LABEL[sessPro.specialty]} · ${sessPro.full_name}` : ""}</span>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${confirmed ? "bg-[#DDF5E4] text-[#146C2E]" : "bg-[#FFF4D6] text-[#7A5A00]"}`}>{STATUS_LABEL[session.status as AppointmentStatus]}</span>
                </div>
                {signedHere && <div role="status" className="rounded-2xl bg-[#DDF5E4] px-4 py-3 text-sm text-[#146C2E]">Evolução desta sessão assinada às {fmtTime(signedHere.signed_at!)}. Ela já aparece no histórico abaixo.</div>}
                {lockText && <div className="rounded-2xl bg-subtle px-4 py-3 text-sm text-body">{lockText}</div>}
                {canRelease && sessPro && (
                  <FillForm
                    key={session.id}
                    appointmentId={session.id}
                    specialtyLabel={SPECIALTY_LABEL[sessPro.specialty]}
                    proName={sessPro.full_name}
                    forms={forms.map((f) => ({ id: f.id, name: f.name, is_default: f.is_default, fields: f.fields, sub: `${f.is_default ? "Padrão · " : ""}${f.fields.length} campos` }))}
                    draft={draft ? { templateId: draft.template_id ?? "", content: draft.content as Record<string, string> } : undefined}
                  />
                )}
              </div>
            )}
            {!session && (
              <div className="rounded-2xl bg-subtle px-4 py-3 text-sm text-body">Sem sessão hoje para este paciente. O histórico fica disponível para consulta; o preenchimento só é liberado no dia de uma sessão confirmada.</div>
            )}

            <div className="flex flex-col gap-4">
              <h2 className="text-lg font-light">Histórico</h2>
              {records.length === 0 && <span className="text-sm text-muted">Nenhum registro ainda.</span>}
              {records.map((r) => {
                const tpl = r.clinical_templates as unknown as { name: string; fields: TemplateField[] } | null;
                const content = r.content as Record<string, string>;
                const author = r.professionals as unknown as { full_name: string } | null;
                return (
                  <article key={r.id} className="flex gap-3.5">
                    <div className="flex flex-col items-center gap-1.5 pt-1">
                      <span className={`size-3 rounded-full ${r.kind === "evolucao" ? "bg-royal" : "bg-ink"}`} />
                      <span className="w-0.5 grow bg-line" />
                    </div>
                    <div className="flex flex-1 flex-col gap-1.5 pb-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold">{tpl?.name ?? RECORD_KIND_LABEL[r.kind as RecordKind]}</span>
                        <span className="chip bg-surface text-body">{SPECIALTY_LABEL[r.specialty as Specialty]}</span>
                        {r.signed_at ? <span className="chip bg-ink text-white">Assinado</span> : <span className="chip bg-[#FFF4E5] text-[#8A4B00]">Rascunho</span>}
                      </div>
                      <span className="text-xs text-muted">{fmtDate(r.created_at)} {fmtTime(r.created_at)}{author ? ` · ${author.full_name}` : ""}</span>
                      <dl className="flex flex-col gap-2">
                        {(tpl?.fields ?? Object.keys(content).map((k) => ({ key: k, label: k }))).filter((f) => content[f.key]).map((f) => (
                          <div key={f.key}>
                            <dt className="text-xs font-semibold text-muted">{f.label}</dt>
                            <dd className="whitespace-pre-line text-[13px] leading-relaxed text-body">{content[f.key]}</dd>
                          </div>
                        ))}
                      </dl>
                      {!r.signed_at && r.author_id === ctx.userId && (
                        <form action={signRecord}>
                          <input type="hidden" name="id" value={r.id} />
                          <button className="btn-ghost min-h-10 px-4 text-xs">Assinar registro</button>
                        </form>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </section>
    </>
  );
}
