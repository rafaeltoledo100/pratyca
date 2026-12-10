"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getClinicContext } from "@/lib/clinic";
import { TZ_OFFSET } from "@/lib/format";
import type { AppointmentStatus } from "@/lib/types";

const Schema = z.object({
  patient_id: z.string().uuid("Escolha o paciente."),
  professional_id: z.string().uuid("Escolha o profissional."),
  room_id: z.string().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data."),
  time: z.string().regex(/^\d{2}:\d{2}$/, "Informe o horário."),
  duration: z.coerce.number().int().min(10).max(240),
  modality: z.enum(["presencial", "online"]),
  price: z.string().optional(),
});

export type AgendaState = { error?: string; ok?: boolean } | undefined;

export async function createAppointment(_: AgendaState, formData: FormData): Promise<AgendaState> {
  const ctx = await getClinicContext();
  const parsed = Schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const v = parsed.data;
  const start = new Date(`${v.date}T${v.time}:00${TZ_OFFSET}`);
  const end = new Date(start.getTime() + v.duration * 60_000);
  const price = v.price ? Number(v.price.replace(/\./g, "").replace(",", ".")) : null;

  const supabase = await createClient();
  const { error } = await supabase.from("appointments").insert({
    clinic_id: ctx.clinicId,
    patient_id: v.patient_id,
    professional_id: v.professional_id,
    room_id: v.room_id || null,
    starts_at: start.toISOString(),
    ends_at: end.toISOString(),
    modality: v.modality,
    price: Number.isFinite(price) ? price : null,
  });
  if (error) {
    return { error: error.message.includes("Conflito") ? "Profissional ou sala já ocupados nesse horário." : "Não foi possível agendar." };
  }
  revalidatePath("/agenda");
  revalidatePath("/");
  return { ok: true };
}

export async function setStatus(formData: FormData) {
  const id = String(formData.get("id"));
  const status = String(formData.get("status")) as AppointmentStatus;
  const supabase = await createClient();
  await supabase.from("appointments").update({ status }).eq("id", id);
  revalidatePath("/agenda");
  revalidatePath("/");
}
