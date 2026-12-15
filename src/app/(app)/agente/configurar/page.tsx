import type { Metadata } from "next";
import { requireMenu } from "@/lib/clinic";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABEL, type Role } from "@/lib/types";
import { ViEditor } from "./vi-editor";

export const metadata: Metadata = { title: "Assistente IA · Configure seu agente" };

export default async function ConfigureAgentPage() {
  const ctx = await requireMenu("agente");
  const supabase = await createClient();
  const [{ data: row }, { data: pros }, { data: members }, { data: clinic }] = await Promise.all([
    supabase.from("vi_config").select("config").eq("clinic_id", ctx.clinicId).maybeSingle(),
    supabase.from("professionals").select("full_name").eq("clinic_id", ctx.clinicId).eq("active", true).order("full_name"),
    supabase.from("memberships").select("user_id, role").eq("clinic_id", ctx.clinicId).in("role", ["admin", "recepcao"]),
    supabase.from("clinics").select("name").eq("id", ctx.clinicId).maybeSingle(),
  ]);
  const ids = (members ?? []).map((m) => m.user_id);
  const { data: profiles } = ids.length ? await supabase.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const staff = (members ?? []).map((m) => `${(profiles ?? []).find((p) => p.id === m.user_id)?.full_name ?? "Usuário"} (${ROLE_LABEL[m.role as Role]})`);

  return (
    <ViEditor
      saved={(row?.config as Record<string, unknown>) ?? {}}
      pros={(pros ?? []).map((p) => p.full_name)}
      staff={staff}
      clinicName={clinic?.name ?? ctx.clinicName}
      isAdmin={ctx.role === "admin"}
    />
  );
}
