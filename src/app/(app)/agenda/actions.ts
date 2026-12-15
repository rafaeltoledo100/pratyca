"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { can, getClinicContext } from "@/lib/clinic";
import { TZ_OFFSET } from "@/lib/format";
import { fitsHours } from "@/lib/hours";
import type { AppointmentStatus, OpeningHours } from "@/lib/types";

export type Busy = { start: string; end: string; professional_id: string; room_id: string | null };

/** Horários ocupados de um profissional ou sala num intervalo de dias (para sugerir horários livres). */
export async function loadBusy(professionalId: string, roomId: string | null, from: string, to: string): Promise<Busy[]> {
  const ctx = await getClinicContext();
  if (!can(ctx, "agenda")) return [];
  const supabase = await createClient();
  const or = roomId ? `professional_id.eq.${professionalId},room_id.eq.${roomId}` : `professional_id.eq.${professionalId}`;
  const { data } = await supabase
    .from("appointments")
    .select("starts_at, ends_at, professional_id, room_id")
    .eq("clinic_id", ctx.clinicId)
    .neq("status", "cancelada")
    .or(or)
    .gte("starts_at", `${from}T00:00:00${TZ_OFFSET}`)
    .lte("starts_at", `${to}T23:59:59${TZ_OFFSET}`);
  return (data ?? []).map((a) => ({ start: a.starts_at, end: a.ends_at, professional_id: a.professional_id, room_id: a.room_id }));
}

const Schema = z
  .object({
    patient_id: z.string().uuid("Escolha o paciente."),
    professional_id: z.string().uuid("Escolha o profissional."),
    room_id: z.string().optional(),
    online: z.boolean(),
    duration: z.number().int().min(10).max(240),
    price: z.number().positive("Informe o valor por sessão."),
    // Cada data já resolvida no formulário (conflitos trocados pelo horário sugerido ou pulados).
    sessions: z.array(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), time: z.string().regex(/^\d{2}:\d{2}$/) })).min(1, "Escolha ao menos uma data."),
    recurring: z.boolean(),
    payment_method: z.enum(["pix", "pix_parcelado", "cartao"], { message: "Escolha a forma de pagamento." }),
    installments: z.number().int().min(1).max(24),
    first_due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  })
  .refine((v) => !v.recurring || v.sessions.length >= 4, { message: "A recorrência semanal tem no mínimo 4 sessões." })
  .refine((v) => v.payment_method !== "pix_parcelado" || (v.installments >= 2 && !!v.first_due_date), {
    message: "Informe o número de parcelas e o vencimento da 1ª parcela.",
  });

export type NewSessionInput = z.infer<typeof Schema>;
export type AgendaResult = { error?: string; ok?: boolean; created?: number };

export async function createSessions(input: NewSessionInput): Promise<AgendaResult> {
  const ctx = await getClinicContext();
  if (!can(ctx, "agenda")) return { error: "Seu perfil não pode agendar." };
  const parsed = Schema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const v = parsed.data;
  if (ctx.role === "profissional" && !ctx.professionalIds.includes(v.professional_id)) {
    return { error: "Você só pode agendar na sua própria agenda." };
  }

  const supabase = await createClient();
  const { data: clinic } = await supabase.from("clinics").select("business_hours").eq("id", ctx.clinicId).maybeSingle();
  const hours = (clinic?.business_hours ?? {}) as OpeningHours;
  const outside = v.sessions.find((s) => !fitsHours(hours, s.date, s.time, v.duration));
  if (outside) return { error: `${outside.date.split("-").reverse().join("/")} às ${outside.time} está fora do horário de funcionamento.` };

  const series = v.sessions.length > 1 ? crypto.randomUUID() : null;
  const due = v.first_due_date ? Number(v.first_due_date.slice(8)) : null;
  const rows = v.sessions.map((s) => {
    const start = new Date(`${s.date}T${s.time}:00${TZ_OFFSET}`);
    return {
      clinic_id: ctx.clinicId,
      patient_id: v.patient_id,
      professional_id: v.professional_id,
      room_id: v.online ? null : v.room_id || null,
      modality: v.online ? "online" : "presencial",
      starts_at: start.toISOString(),
      ends_at: new Date(start.getTime() + v.duration * 60_000).toISOString(),
      price: v.price,
      series_id: series,
      payment_method: v.payment_method,
      installments: v.payment_method === "pix" ? 1 : v.installments,
      installment_due_day: v.payment_method === "pix_parcelado" ? due : null,
      first_due_date: v.payment_method === "pix_parcelado" ? v.first_due_date : null,
    };
  });
  const { error } = await supabase.from("appointments").insert(rows);
  if (error) {
    return { error: error.message.includes("Conflito") ? "Profissional ou sala já ocupados em uma das datas. Atualize e tente de novo." : "Não foi possível agendar." };
  }
  // Novo vínculo na carteira, se ainda não existir.
  if (can(ctx, "equipe")) {
    await supabase.from("patient_professionals").upsert({ clinic_id: ctx.clinicId, patient_id: v.patient_id, professional_id: v.professional_id }, { ignoreDuplicates: true });
  }
  revalidatePath("/agenda");
  revalidatePath("/", "layout");
  return { ok: true, created: rows.length };
}

export async function setStatus(formData: FormData) {
  const ctx = await getClinicContext();
  if (!can(ctx, "agenda")) return;
  const id = String(formData.get("id"));
  const status = String(formData.get("status")) as AppointmentStatus;
  if (!["agendada", "confirmada", "realizada", "falta", "cancelada"].includes(status)) return;
  const supabase = await createClient();
  await supabase.from("appointments").update({ status }).eq("id", id).eq("clinic_id", ctx.clinicId);
  revalidatePath("/agenda");
  revalidatePath("/", "layout");
}

export async function confirmPayment(formData: FormData) {
  const ctx = await getClinicContext();
  if (ctx.role === "profissional") return;
  const supabase = await createClient();
  await supabase.rpc("confirm_payment", { p_appointment: String(formData.get("id")) });
  revalidatePath("/agenda");
  revalidatePath("/financeiro");
  revalidatePath("/", "layout");
}
