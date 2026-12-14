"use server";

import { revalidatePath } from "next/cache";
import { getClinicContext } from "@/lib/clinic";
import { createClient } from "@/lib/supabase/server";
import { adminClient } from "@/lib/vi/admin";
import { sendText } from "@/lib/vi/whatsapp";

async function ownConversation(id: string) {
  const ctx = await getClinicContext();
  if (ctx.role !== "admin" && ctx.role !== "recepcao") throw new Error("Sem permissão");
  // A RLS garante que a conversa é da clínica do usuário.
  const supabase = await createClient();
  const { data } = await supabase.from("wa_conversations").select("id, clinic_id, phone").eq("id", id).eq("clinic_id", ctx.clinicId).single();
  if (!data) throw new Error("Conversa não encontrada");
  return data;
}

export async function setConversationStatus(formData: FormData) {
  const conv = await ownConversation(String(formData.get("id")));
  const status = String(formData.get("status"));
  if (!["vi", "secretaria", "encerrada"].includes(status)) return;
  const supabase = await createClient();
  await supabase.from("wa_conversations").update({ status, handoff_reason: status === "vi" ? null : undefined }).eq("id", conv.id);
  revalidatePath("/agente");
}

// Resposta da secretária pelo Prátyca: sai pelo mesmo número e a conversa fica com ela.
export async function replyAsSecretary(formData: FormData) {
  const conv = await ownConversation(String(formData.get("id")));
  const text = String(formData.get("text") ?? "").trim();
  if (!text) return;
  const waId = await sendText(conv.phone, text);
  const db = adminClient();
  await db.from("wa_messages").insert({
    clinic_id: conv.clinic_id, conversation_id: conv.id, direction: "out", author: "secretaria", body: text, wa_message_id: waId ?? null,
  });
  await db.from("wa_conversations").update({ status: "secretaria", last_message_at: new Date().toISOString() }).eq("id", conv.id);
  revalidatePath("/agente");
}
