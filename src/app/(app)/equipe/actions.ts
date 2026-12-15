"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { can, getClinicContext } from "@/lib/clinic";
import { PALETTE } from "@/lib/palette";

async function guard() {
  const ctx = await getClinicContext();
  if (!can(ctx, "equipe")) redirect("/?bloqueado=equipe");
  return ctx;
}

const ProSchema = z.object({
  id: z.string().uuid().optional().or(z.literal("")),
  full_name: z.string().trim().min(3, "Informe o nome completo."),
  specialty: z.enum(["psicologia", "fonoaudiologia", "terapia_ocupacional", "psiquiatria"]),
  council_number: z.string().trim().min(3, "Informe o registro no conselho."),
  cpf: z.string().trim(),
  phone: z.string().trim(),
  email: z.string().trim(),
  repasse_percent: z.coerce.number().min(0, "Repasse entre 0 e 100%.").max(100, "Repasse entre 0 e 100%."),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
});

export type ProState = { error?: string } | undefined;

export async function saveProfessional(_: ProState, formData: FormData): Promise<ProState> {
  const ctx = await guard();
  const parsed = ProSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const { id, ...v } = parsed.data;
  const row = { ...v, cpf: v.cpf || null, phone: v.phone || null, email: v.email || null };
  const supabase = await createClient();
  let proId = id;
  if (id) {
    const { error } = await supabase.from("professionals").update(row).eq("id", id).eq("clinic_id", ctx.clinicId);
    if (error) return { error: "Não foi possível salvar." };
  } else {
    const { data, error } = await supabase.from("professionals").insert({ ...row, clinic_id: ctx.clinicId }).select("id").single();
    if (error || !data) return { error: "Não foi possível salvar." };
    proId = data.id;
  }
  revalidatePath("/equipe");
  revalidatePath("/agenda");
  redirect(`/equipe?pro=${proId}`);
}

export async function setColor(formData: FormData) {
  const ctx = await guard();
  const color = String(formData.get("color"));
  if (!PALETTE.some(([c]) => c === color)) return;
  const supabase = await createClient();
  await supabase.from("professionals").update({ color }).eq("id", String(formData.get("id"))).eq("clinic_id", ctx.clinicId);
  revalidatePath("/equipe");
  revalidatePath("/agenda");
}

export async function associate(formData: FormData) {
  const ctx = await guard();
  const pro = String(formData.get("pro"));
  const ids = formData.getAll("patient").map(String).filter(Boolean);
  const supabase = await createClient();
  if (ids.length) {
    await supabase.from("patient_professionals").upsert(
      ids.map((patient_id) => ({ clinic_id: ctx.clinicId, patient_id, professional_id: pro })),
      { ignoreDuplicates: true },
    );
  }
  revalidatePath("/equipe");
  revalidatePath("/pacientes");
  revalidatePath("/", "layout");
  redirect(`/equipe?pro=${pro}&ok=${ids.length}`);
}

export async function dissociate(formData: FormData) {
  const ctx = await guard();
  const supabase = await createClient();
  await supabase
    .from("patient_professionals")
    .delete()
    .eq("clinic_id", ctx.clinicId)
    .eq("patient_id", String(formData.get("patient")))
    .eq("professional_id", String(formData.get("pro")));
  revalidatePath("/equipe");
  revalidatePath("/pacientes");
  revalidatePath("/", "layout");
}
