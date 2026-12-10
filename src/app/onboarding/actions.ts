"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { CLINIC_COOKIE } from "@/lib/clinic";

export async function createClinic(_: { error?: string } | undefined, formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { error: "Informe o nome da clínica." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_clinic", { p_name: name });
  if (error || !data) return { error: "Não foi possível criar a clínica." };
  (await cookies()).set(CLINIC_COOKIE, data as string, { path: "/", httpOnly: true, sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
  redirect("/configuracoes");
}
