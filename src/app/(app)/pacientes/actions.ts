"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getClinicContext } from "@/lib/clinic";

const opt = z.string().trim().transform((v) => (v === "" ? null : v));

const PatientSchema = z.object({
  full_name: z.string().trim().min(2, "Informe o nome do paciente."),
  birth_date: opt,
  cpf: opt,
  phone: opt,
  email: opt,
  insurance: opt,
  allergies: opt,
  notes: opt,
  lgpd: z.string().optional(),
  g_name: opt,
  g_relationship: opt,
  g_phone: opt,
  g_email: opt,
  g_cpf: opt,
});

export type FormState = { error?: string } | undefined;

export async function createPatient(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await getClinicContext();
  const parsed = PatientSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const v = parsed.data;
  const supabase = await createClient();

  const { data: patient, error } = await supabase
    .from("patients")
    .insert({
      clinic_id: ctx.clinicId,
      full_name: v.full_name,
      birth_date: v.birth_date,
      cpf: v.cpf,
      phone: v.phone,
      email: v.email,
      insurance: v.insurance,
      allergies: v.allergies,
      notes: v.notes,
      lgpd_consent_at: v.lgpd ? new Date().toISOString() : null,
    })
    .select("id")
    .single();
  if (error || !patient) return { error: "Não foi possível salvar o paciente." };

  if (v.g_name) {
    await supabase.from("guardians").insert({
      clinic_id: ctx.clinicId,
      patient_id: patient.id,
      full_name: v.g_name,
      relationship: v.g_relationship,
      phone: v.g_phone,
      email: v.g_email,
      cpf: v.g_cpf,
      financial_responsible: true,
    });
  }
  revalidatePath("/pacientes");
  redirect(`/pacientes/${patient.id}`);
}

export async function saveRecord(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await getClinicContext();
  const patientId = String(formData.get("patient_id"));
  const templateId = String(formData.get("template_id") ?? "");
  const sign = formData.get("sign") === "1";
  const supabase = await createClient();

  const { data: tpl } = await supabase.from("clinical_templates").select("id, kind, specialty, fields").eq("id", templateId).maybeSingle();
  if (!tpl) return { error: "Escolha um modelo." };

  const content: Record<string, string> = {};
  for (const f of tpl.fields as { key: string }[]) {
    const val = String(formData.get(`f_${f.key}`) ?? "").trim();
    if (val) content[f.key] = val;
  }
  if (Object.keys(content).length === 0) return { error: "Preencha pelo menos um campo." };

  const { data: pro } = await supabase
    .from("professionals")
    .select("id")
    .eq("clinic_id", ctx.clinicId)
    .eq("user_id", ctx.userId)
    .maybeSingle();

  const { error } = await supabase.from("clinical_records").insert({
    clinic_id: ctx.clinicId,
    patient_id: patientId,
    professional_id: pro?.id ?? null,
    kind: tpl.kind,
    specialty: tpl.specialty,
    template_id: tpl.id,
    content,
    signed_at: sign ? new Date().toISOString() : null,
  });
  if (error) return { error: "Não foi possível salvar o registro." };
  revalidatePath(`/pacientes/${patientId}`);
  return undefined;
}

export async function signRecord(formData: FormData) {
  const id = String(formData.get("id"));
  const patientId = String(formData.get("patient_id"));
  const supabase = await createClient();
  await supabase.from("clinical_records").update({ signed_at: new Date().toISOString() }).eq("id", id);
  revalidatePath(`/pacientes/${patientId}`);
}
