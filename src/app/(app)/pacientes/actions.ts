"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { can, getClinicContext } from "@/lib/clinic";
import { isMinor } from "@/lib/format";

const s = z.string().trim();
const opt = s.transform((v) => (v === "" ? null : v));

const PatientSchema = z
  .object({
    id: z.string().uuid().optional(),
    full_name: s.min(3, "Nome completo do paciente."),
    birth_date: s.regex(/^\d{4}-\d{2}-\d{2}$/, "Data de nascimento."),
    rg: opt,
    cpf: opt,
    phones: z.array(z.object({ number: s, kind: s })).transform((l) => l.filter((p) => p.number !== "")),
    email: opt,
    insurance: opt,
    cep: opt,
    street: opt,
    street_number: opt,
    complement: opt,
    district: opt,
    city: opt,
    state: opt,
    lgpd: z.boolean(),
    g_name: opt,
    g_relationship: opt,
    g_cpf: opt,
    g_phone: opt,
  })
  .superRefine((v, ctx) => {
    if (v.phones.length === 0) ctx.addIssue({ code: "custom", message: "Pelo menos um telefone." });
    if (isMinor(v.birth_date)) {
      if (!v.g_name) ctx.addIssue({ code: "custom", message: "Nome do responsável (paciente menor de 18 anos)." });
      if (!v.g_relationship) ctx.addIssue({ code: "custom", message: "Grau de parentesco do responsável." });
      if (!v.g_cpf) ctx.addIssue({ code: "custom", message: "CPF do responsável." });
      if (!v.g_phone) ctx.addIssue({ code: "custom", message: "Telefone do responsável." });
    }
  });

export type PatientInput = z.input<typeof PatientSchema>;
export type PatientResult = { errors?: string[]; id?: string };

export async function savePatient(input: PatientInput): Promise<PatientResult> {
  const ctx = await getClinicContext();
  if (!can(ctx, "pacientes") && !can(ctx, "agenda")) return { errors: ["Seu perfil não pode cadastrar pacientes."] };
  const parsed = PatientSchema.safeParse(input);
  if (!parsed.success) return { errors: parsed.error.issues.map((i) => i.message) };
  const v = parsed.data;
  const supabase = await createClient();

  const row = {
    clinic_id: ctx.clinicId,
    full_name: v.full_name,
    birth_date: v.birth_date,
    rg: v.rg,
    cpf: v.cpf,
    phones: v.phones.map((p) => `${p.number} · ${p.kind}`),
    phone: v.phones[0]?.number ?? null,
    email: v.email,
    insurance: v.insurance,
    cep: v.cep,
    street: v.street,
    street_number: v.street_number,
    complement: v.complement,
    district: v.district,
    city: v.city,
    state: v.state,
  };

  let id = v.id;
  if (id) {
    const { data: cur } = await supabase.from("patients").select("lgpd_consent_at").eq("id", id).maybeSingle();
    const { error } = await supabase
      .from("patients")
      .update({ ...row, lgpd_consent_at: v.lgpd ? (cur?.lgpd_consent_at ?? new Date().toISOString()) : null })
      .eq("id", id)
      .eq("clinic_id", ctx.clinicId);
    if (error) return { errors: ["Não foi possível salvar o paciente."] };
  } else {
    const { data, error } = await supabase
      .from("patients")
      .insert({ ...row, lgpd_consent_at: v.lgpd ? new Date().toISOString() : null })
      .select("id")
      .single();
    if (error || !data) return { errors: ["Não foi possível salvar o paciente."] };
    id = data.id;
  }

  // Responsável: um principal por paciente (menores de 18 é obrigatório).
  if (v.g_name) {
    const { data: g } = await supabase.from("guardians").select("id").eq("patient_id", id).order("created_at").limit(1).maybeSingle();
    const grow = { full_name: v.g_name, relationship: v.g_relationship, cpf: v.g_cpf, phone: v.g_phone, financial_responsible: true };
    if (g) await supabase.from("guardians").update(grow).eq("id", g.id);
    else await supabase.from("guardians").insert({ ...grow, clinic_id: ctx.clinicId, patient_id: id });
  }

  revalidatePath("/pacientes");
  revalidatePath(`/pacientes/${id}`);
  revalidatePath("/", "layout");
  return { id };
}

export async function setPatientActive(formData: FormData) {
  const ctx = await getClinicContext();
  if (!can(ctx, "pacientes")) return;
  const supabase = await createClient();
  const id = String(formData.get("id"));
  await supabase.from("patients").update({ active: formData.get("active") === "1" }).eq("id", id).eq("clinic_id", ctx.clinicId);
  revalidatePath(`/pacientes/${id}`);
  revalidatePath("/pacientes");
}
