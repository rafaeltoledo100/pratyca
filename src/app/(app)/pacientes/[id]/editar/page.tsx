import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { requireMenu } from "@/lib/clinic";
import { createClient } from "@/lib/supabase/server";
import { PatientForm } from "../../novo/form";

export const metadata: Metadata = { title: "Editar paciente" };

export default async function EditPatientPage({ params }: PageProps<"/pacientes/[id]/editar">) {
  const { id } = await params;
  const ctx = await requireMenu("pacientes");
  const supabase = await createClient();
  const [{ data: p }, { data: g }] = await Promise.all([
    supabase.from("patients").select("*").eq("id", id).eq("clinic_id", ctx.clinicId).maybeSingle(),
    supabase.from("guardians").select("full_name, relationship, cpf, phone").eq("patient_id", id).order("created_at").limit(1).maybeSingle(),
  ]);
  if (!p) notFound();
  const phones = ((p.phones as string[] | null) ?? []).map((s) => {
    const [number, kind] = s.split(" · ");
    return { number, kind: kind ?? "Celular" };
  });
  return (
    <>
      <PageHeader eyebrow="Pacientes › Editar" title={p.full_name} />
      <PatientForm
        cancelHref={`/pacientes/${id}`}
        initial={{
          id,
          full_name: p.full_name,
          birth_date: p.birth_date ?? "",
          rg: p.rg ?? "",
          cpf: p.cpf ?? "",
          phones: phones.length ? phones : [{ number: p.phone ?? "", kind: "WhatsApp" }],
          email: p.email ?? "",
          insurance: p.insurance ?? "",
          cep: p.cep ?? "",
          street: p.street ?? "",
          street_number: p.street_number ?? "",
          complement: p.complement ?? "",
          district: p.district ?? "",
          city: p.city ?? "",
          state: p.state ?? "",
          lgpd: !!p.lgpd_consent_at,
          g_name: g?.full_name ?? "",
          g_relationship: g?.relationship ?? "",
          g_cpf: g?.cpf ?? "",
          g_phone: g?.phone ?? "",
        }}
      />
    </>
  );
}
