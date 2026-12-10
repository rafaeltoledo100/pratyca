import Link from "next/link";
import { notFound } from "next/navigation";
import { getClinicContext } from "@/lib/clinic";
import { createClient } from "@/lib/supabase/server";
import { fmtDate } from "@/lib/format";
import { SPECIALTY_LABEL, type Specialty } from "@/lib/types";
import { PrintButton } from "./print-button";

export const metadata = { title: "Documento" };

export default async function DocumentPage({ params }: PageProps<"/documentos/[id]">) {
  const { id } = await params;
  const ctx = await getClinicContext();
  const supabase = await createClient();
  const [{ data: doc }, { data: clinic }] = await Promise.all([
    supabase.from("documents").select("id, title, body, issued_at, patient_id, professionals(full_name, specialty, council_number)").eq("id", id).maybeSingle(),
    supabase.from("clinics").select("name, cnpj, phone, address").eq("id", ctx.clinicId).maybeSingle(),
  ]);
  if (!doc) notFound();
  const pro = doc.professionals as unknown as { full_name: string; specialty: Specialty; council_number: string | null } | null;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <span className="text-[13px] text-muted">
          <Link href="/documentos">Documentos</Link> › <Link href={`/pacientes/${doc.patient_id}`}>Paciente</Link>
        </span>
        <PrintButton />
      </div>
      <article className="mx-auto flex w-full max-w-3xl flex-col gap-6 rounded-3xl bg-white p-10 print:max-w-none print:rounded-none print:p-0">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
          <span className="text-lg font-extrabold">{clinic?.name}</span>
          <span className="text-right text-xs text-muted">{[clinic?.cnpj && `CNPJ ${clinic.cnpj}`, clinic?.phone, clinic?.address].filter(Boolean).join(" · ")}</span>
        </header>
        <h1 className="text-center text-xl font-extrabold uppercase tracking-wide">{doc.title}</h1>
        <p className="whitespace-pre-line text-[15px] leading-8 text-body">{doc.body}</p>
        <p className="text-sm text-body">{fmtDate(doc.issued_at, { day: "numeric", month: "long", year: "numeric" })}</p>
        <footer className="mt-12 flex flex-col items-center gap-1">
          <span className="w-64 border-t border-ink" />
          {pro && (
            <span className="text-center text-sm font-semibold">
              {pro.full_name} · {SPECIALTY_LABEL[pro.specialty]}{pro.council_number ? ` · ${pro.council_number}` : ""}
            </span>
          )}
        </footer>
      </article>
    </>
  );
}
