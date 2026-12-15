"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { can, getClinicContext } from "@/lib/clinic";
import { GROUPS } from "./groups";

const FIELDS = new Map(GROUPS.flatMap((g) => g.fields).map((f) => [f.k, f]));

/** Salva a configuração da assistente. Só grava chaves conhecidas, com o tipo de cada campo. */
export async function saveViConfig(values: Record<string, unknown>): Promise<{ error?: string; ok?: boolean }> {
  const ctx = await getClinicContext();
  if (!can(ctx, "agente")) return { error: "Seu perfil não pode alterar a assistente." };
  const supabase = await createClient();
  const { data: cur } = await supabase.from("vi_config").select("config").eq("clinic_id", ctx.clinicId).maybeSingle();
  const config: Record<string, unknown> = { ...((cur?.config as Record<string, unknown>) ?? {}) };

  for (const [k, v] of Object.entries(values)) {
    const f = FIELDS.get(k);
    if (!f) continue;
    if (f.lock && ctx.role !== "admin") continue;
    if (f.t === "bool" && typeof v === "boolean") config[k] = v;
    else if (f.t === "num" && typeof v === "number" && Number.isFinite(v) && v >= 0) config[k] = v;
    else if (f.t === "chips" && Array.isArray(v)) config[k] = v.filter((x) => typeof x === "string").slice(0, 100);
    else if ((f.t === "text" || f.t === "area" || f.t === "select") && typeof v === "string") config[k] = v.slice(0, 4000);
  }

  const { error } = await supabase.from("vi_config").upsert({ clinic_id: ctx.clinicId, config, updated_at: new Date().toISOString() });
  if (error) return { error: "Não foi possível salvar." };
  revalidatePath("/agente/configurar");
  return { ok: true };
}
