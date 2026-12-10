import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Role } from "@/lib/types";

export const CLINIC_COOKIE = "pratyca_clinic";

export type ClinicContext = {
  userId: string;
  userName: string;
  clinicId: string;
  clinicName: string;
  role: Role;
  clinics: { id: string; name: string; role: Role }[];
};

// Descobre o usuário logado e a clínica ativa. Sem clínica, manda para o cadastro da clínica.
export const getClinicContext = cache(async (): Promise<ClinicContext> => {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  const [{ data: memberships }, { data: profile }] = await Promise.all([
    supabase.from("memberships").select("role, clinics(id, name)").eq("user_id", auth.user.id),
    supabase.from("profiles").select("full_name").eq("id", auth.user.id).maybeSingle(),
  ]);

  const clinics = (memberships ?? [])
    .map((m) => {
      const c = m.clinics as unknown as { id: string; name: string } | null;
      return c ? { id: c.id, name: c.name, role: m.role as Role } : null;
    })
    .filter((c): c is { id: string; name: string; role: Role } => c !== null);

  if (clinics.length === 0) redirect("/onboarding");

  const preferred = (await cookies()).get(CLINIC_COOKIE)?.value;
  const active = clinics.find((c) => c.id === preferred) ?? clinics[0];

  return {
    userId: auth.user.id,
    userName: profile?.full_name ?? auth.user.email ?? "",
    clinicId: active.id,
    clinicName: active.name,
    role: active.role,
    clinics,
  };
});

export function canSeeClinical(role: Role) {
  return role === "admin" || role === "profissional";
}
export function canSeeFinance(role: Role) {
  return role === "admin" || role === "financeiro";
}
