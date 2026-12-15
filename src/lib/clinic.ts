import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { type Menu, MENU_LABEL, defaultMenus, type Role } from "@/lib/types";

export const CLINIC_COOKIE = "pratyca_clinic";

export type ClinicContext = {
  userId: string;
  userName: string;
  clinicId: string;
  clinicName: string;
  role: Role;
  menus: Menu[];
  /** Profissionais vinculados ao usuário logado (perfil profissional vê só os próprios dados). */
  professionalIds: string[];
  clinics: { id: string; name: string; role: Role }[];
};

// Descobre o usuário logado e a clínica ativa. Sem clínica, manda para o cadastro da clínica.
export const getClinicContext = cache(async (): Promise<ClinicContext> => {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  const [{ data: memberships }, { data: profile }] = await Promise.all([
    supabase.from("memberships").select("role, menus, clinics(id, name)").eq("user_id", auth.user.id),
    supabase.from("profiles").select("full_name").eq("id", auth.user.id).maybeSingle(),
  ]);

  const clinics = (memberships ?? [])
    .map((m) => {
      const c = m.clinics as unknown as { id: string; name: string } | null;
      return c ? { id: c.id, name: c.name, role: m.role as Role, menus: (m.menus ?? []) as Menu[] } : null;
    })
    .filter((c): c is { id: string; name: string; role: Role; menus: Menu[] } => c !== null);

  if (clinics.length === 0) redirect("/onboarding");

  const preferred = (await cookies()).get(CLINIC_COOKIE)?.value;
  const active = clinics.find((c) => c.id === preferred) ?? clinics[0];

  const { data: pros } = await supabase
    .from("professionals")
    .select("id")
    .eq("clinic_id", active.id)
    .eq("user_id", auth.user.id);

  const menus: Menu[] = active.role === "admin" ? defaultMenus("admin") : Array.from(new Set<Menu>(["inicio", ...active.menus]));

  return {
    userId: auth.user.id,
    userName: profile?.full_name ?? auth.user.email ?? "",
    clinicId: active.id,
    clinicName: active.name,
    role: active.role,
    menus,
    professionalIds: (pros ?? []).map((p) => p.id),
    clinics: clinics.map(({ id, name, role }) => ({ id, name, role })),
  };
});

export function can(ctx: Pick<ClinicContext, "menus">, menu: Menu) {
  return menu === "inicio" || ctx.menus.includes(menu);
}

/** Usado no topo de cada página: sem o menu liberado, volta para a Visão geral com o aviso de acesso restrito. */
export async function requireMenu(menu: Menu): Promise<ClinicContext> {
  const ctx = await getClinicContext();
  if (!can(ctx, menu)) redirect(`/?bloqueado=${menu}`);
  return ctx;
}

export function isProfessional(ctx: Pick<ClinicContext, "role">) {
  return ctx.role === "profissional";
}

/** Quem escreve no prontuário: administrador e profissionais. */
export function canWriteClinical(role: Role) {
  return role === "admin" || role === "profissional";
}

export { MENU_LABEL };
