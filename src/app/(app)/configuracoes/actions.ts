"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getClinicContext } from "@/lib/clinic";
import type { Specialty } from "@/lib/types";

export async function addProfessional(formData: FormData) {
  const ctx = await getClinicContext();
  const full_name = String(formData.get("full_name") ?? "").trim();
  if (!full_name) return;
  const supabase = await createClient();
  await supabase.from("professionals").insert({
    clinic_id: ctx.clinicId,
    full_name,
    specialty: String(formData.get("specialty")) as Specialty,
    council_number: String(formData.get("council_number") ?? "").trim() || null,
    repasse_percent: Number(formData.get("repasse_percent") ?? 50),
    user_id: formData.get("is_me") ? ctx.userId : null,
  });
  revalidatePath("/configuracoes");
}

export async function addRoom(formData: FormData) {
  const ctx = await getClinicContext();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;
  const supabase = await createClient();
  await supabase.from("rooms").insert({ clinic_id: ctx.clinicId, name, description: String(formData.get("description") ?? "").trim() || null });
  revalidatePath("/configuracoes");
}
