"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { canWriteClinical, getClinicContext } from "@/lib/clinic";
import { todayISO } from "@/lib/format";
import type { TemplateField } from "@/lib/types";

export type RecordResult = { error?: string; ok?: boolean; signed?: boolean };

/** Grava o formulário de uma sessão confirmada do dia. Rascunho pode ser alterado; assinado fica imutável. */
export async function saveSessionRecord(input: { appointmentId: string; templateId: string; content: Record<string, string>; sign: boolean }): Promise<RecordResult> {
  const ctx = await getClinicContext();
  if (!canWriteClinical(ctx.role)) return { error: "Só profissionais e administradores preenchem o prontuário." };
  const supabase = await createClient();

  const { data: appt } = await supabase.from("appointments").select("id, patient_id, professional_id, status, starts_at").eq("id", input.appointmentId).eq("clinic_id", ctx.clinicId).maybeSingle();
  if (!appt) return { error: "Sessão não encontrada." };
  if (!["confirmada", "realizada"].includes(appt.status)) return { error: "O preenchimento só é liberado para sessão confirmada." };
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(appt.starts_at));
  if (day !== todayISO()) return { error: "O preenchimento só é liberado no dia da sessão." };
  if (ctx.role === "profissional" && !ctx.professionalIds.includes(appt.professional_id)) return { error: "Esta sessão é de outro profissional." };

  const { data: tpl } = await supabase.from("clinical_templates").select("id, kind, specialty, fields").eq("id", input.templateId).maybeSingle();
  if (!tpl) return { error: "Escolha o formulário." };
  const keys = new Set((tpl.fields as TemplateField[]).map((f) => f.key));
  const content = Object.fromEntries(Object.entries(input.content).filter(([k, v]) => keys.has(k) && String(v).trim() !== "").map(([k, v]) => [k, String(v).trim()]));
  if (Object.keys(content).length === 0) return { error: "Preencha pelo menos um campo." };

  const signed_at = input.sign ? new Date().toISOString() : null;
  const { data: draft } = await supabase
    .from("clinical_records")
    .select("id")
    .eq("appointment_id", appt.id)
    .eq("author_id", ctx.userId)
    .is("signed_at", null)
    .maybeSingle();

  const row = { kind: tpl.kind, specialty: tpl.specialty, template_id: tpl.id, content, signed_at };
  const { error } = draft
    ? await supabase.from("clinical_records").update(row).eq("id", draft.id)
    : await supabase.from("clinical_records").insert({ ...row, clinic_id: ctx.clinicId, patient_id: appt.patient_id, professional_id: appt.professional_id, appointment_id: appt.id });
  if (error) return { error: "Não foi possível salvar o registro." };

  // Evolução assinada: a sessão passa a realizada (gera o repasse no financeiro).
  if (input.sign && appt.status === "confirmada") await supabase.from("appointments").update({ status: "realizada" }).eq("id", appt.id);
  revalidatePath("/prontuario");
  revalidatePath("/", "layout");
  return { ok: true, signed: input.sign };
}

export async function signRecord(formData: FormData) {
  const ctx = await getClinicContext();
  if (!canWriteClinical(ctx.role)) return;
  const supabase = await createClient();
  await supabase.from("clinical_records").update({ signed_at: new Date().toISOString() }).eq("id", String(formData.get("id"))).eq("author_id", ctx.userId);
  revalidatePath("/prontuario");
}
