"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { canSeeFinance, getClinicContext } from "@/lib/clinic";
import { todayISO } from "@/lib/format";

function money(v: FormDataEntryValue | null) {
  const n = Number(String(v ?? "").replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

export async function addEntry(formData: FormData) {
  const ctx = await getClinicContext();
  if (!canSeeFinance(ctx.role)) return;
  const amount = money(formData.get("amount"));
  const description = String(formData.get("description") ?? "").trim();
  if (!amount || !description) return;
  const type = String(formData.get("type"));
  const supabase = await createClient();
  await supabase.from("financial_entries").insert({
    clinic_id: ctx.clinicId,
    type: ["entrada", "saida", "repasse"].includes(type) ? type : "entrada",
    recurrence: formData.get("recurrence") === "fixa" ? "fixa" : "pontual",
    category: String(formData.get("category") ?? "").trim() || null,
    description,
    amount,
    due_date: String(formData.get("due_date") || todayISO()),
    paid_at: formData.get("paid") ? todayISO() : null,
    payment_method: String(formData.get("payment_method") ?? "").trim() || null,
    professional_id: String(formData.get("professional_id") ?? "") || null,
  });
  revalidatePath("/financeiro");
}

export async function markPaid(formData: FormData) {
  const supabase = await createClient();
  await supabase.from("financial_entries").update({ paid_at: todayISO() }).eq("id", String(formData.get("id")));
  revalidatePath("/financeiro");
}

export async function deleteEntry(formData: FormData) {
  const supabase = await createClient();
  await supabase.from("financial_entries").delete().eq("id", String(formData.get("id")));
  revalidatePath("/financeiro");
}

export async function launchRepasse(formData: FormData) {
  const ctx = await getClinicContext();
  if (!canSeeFinance(ctx.role)) return;
  const amount = money(formData.get("amount"));
  if (!amount) return;
  const supabase = await createClient();
  await supabase.from("financial_entries").insert({
    clinic_id: ctx.clinicId,
    type: "repasse",
    recurrence: "pontual",
    category: "Repasse",
    description: `Repasse · ${String(formData.get("name"))} (${String(formData.get("period"))})`,
    amount,
    due_date: todayISO(),
    professional_id: String(formData.get("professional_id")),
  });
  revalidatePath("/financeiro");
}

// Copia as despesas fixas do mês anterior para o mês atual (uma vez por mês).
export async function copyFixed() {
  const ctx = await getClinicContext();
  if (!canSeeFinance(ctx.role)) return;
  const today = todayISO();
  const [y, m] = today.split("-").map(Number);
  const prev = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
  const cur = today.slice(0, 7);
  const supabase = await createClient();
  const { data: already } = await supabase
    .from("financial_entries")
    .select("id")
    .eq("clinic_id", ctx.clinicId)
    .eq("recurrence", "fixa")
    .gte("due_date", `${cur}-01`)
    .limit(1);
  if (already && already.length) return;
  const { data: fixed } = await supabase
    .from("financial_entries")
    .select("type, category, description, amount, due_date, payment_method, professional_id")
    .eq("clinic_id", ctx.clinicId)
    .eq("recurrence", "fixa")
    .gte("due_date", `${prev}-01`)
    .lt("due_date", `${cur}-01`);
  if (!fixed?.length) return;
  await supabase.from("financial_entries").insert(
    fixed.map((f) => ({ ...f, clinic_id: ctx.clinicId, recurrence: "fixa", due_date: `${cur}-${f.due_date.slice(8, 10)}` })),
  );
  revalidatePath("/financeiro");
}
