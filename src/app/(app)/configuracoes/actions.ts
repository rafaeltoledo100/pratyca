"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { can, getClinicContext } from "@/lib/clinic";
import { MENUS, type FieldType, type Menu, type OpeningHours, type Role, type TemplateField } from "@/lib/types";

async function guard() {
  const ctx = await getClinicContext();
  if (!can(ctx, "config")) redirect("/?bloqueado=config");
  return ctx;
}

// ---------------------------------------------------------------------------
// Dados da clínica e horário de funcionamento
// ---------------------------------------------------------------------------
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const ClinicSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome da clínica."),
  tagline: z.string().trim(),
  unit_name: z.string().trim(),
  cnpj: z.string().trim(),
  phone: z.string().trim(),
  email: z.string().trim(),
  address: z.string().trim(),
  session_minutes: z.number().int().min(10).max(240),
  business_hours: z.record(z.string().regex(/^[0-6]$/), z.tuple([z.string().regex(HHMM), z.string().regex(HHMM)])),
});

export async function saveClinic(input: z.input<typeof ClinicSchema>): Promise<{ error?: string; ok?: boolean }> {
  const ctx = await guard();
  const parsed = ClinicSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const v = parsed.data;
  const bad = Object.values(v.business_hours).find(([a, b]) => a >= b);
  if (bad) return { error: "Em cada dia aberto, o horário de fechamento precisa ser depois da abertura." };
  const blank = (s: string) => s || null;
  const supabase = await createClient();
  const { error } = await supabase
    .from("clinics")
    .update({
      name: v.name,
      tagline: blank(v.tagline),
      unit_name: blank(v.unit_name),
      cnpj: blank(v.cnpj),
      phone: blank(v.phone),
      email: blank(v.email),
      address: blank(v.address),
      session_minutes: v.session_minutes,
      business_hours: v.business_hours as OpeningHours,
    })
    .eq("id", ctx.clinicId);
  if (error) return { error: "Não foi possível salvar." };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function uploadLogo(formData: FormData): Promise<{ error?: string; url?: string }> {
  const ctx = await guard();
  const file = formData.get("logo");
  if (!(file instanceof File) || file.size === 0) return { error: "Escolha uma imagem." };
  if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type)) return { error: "Use PNG, JPG, WEBP ou SVG." };
  if (file.size > 2 * 1024 * 1024) return { error: "Imagem até 2 MB." };
  const supabase = await createClient();
  const ext = file.type === "image/svg+xml" ? "svg" : file.type.split("/")[1].replace("jpeg", "jpg");
  const path = `${ctx.clinicId}/logo-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from("logos").upload(path, file, { contentType: file.type, upsert: true });
  if (error) return { error: "Não foi possível enviar o logo." };
  const url = supabase.storage.from("logos").getPublicUrl(path).data.publicUrl;
  await supabase.from("clinics").update({ logo_url: url }).eq("id", ctx.clinicId);
  revalidatePath("/", "layout");
  return { url };
}

export async function removeLogo() {
  const ctx = await guard();
  const supabase = await createClient();
  await supabase.from("clinics").update({ logo_url: null }).eq("id", ctx.clinicId);
  revalidatePath("/", "layout");
}

// ---------------------------------------------------------------------------
// Senha de quem está conectado
// ---------------------------------------------------------------------------
export async function changePassword(input: { current: string; next: string }): Promise<{ error?: string; ok?: boolean }> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user?.email) return { error: "Sessão expirada. Entre de novo." };
  const p = input.next;
  if (p.length < 8 || !/[A-Za-zÀ-ÿ]/.test(p) || !/\d/.test(p) || !/[A-ZÀ-Þ]/.test(p)) {
    return { error: "A nova senha precisa de 8 caracteres, letras, números e uma letra maiúscula." };
  }
  const check = await supabase.auth.signInWithPassword({ email: auth.user.email, password: input.current });
  if (check.error) return { error: "Senha atual incorreta." };
  const { error } = await supabase.auth.updateUser({ password: p });
  if (error) return { error: "Não foi possível trocar a senha." };
  // Encerra as outras sessões: outros dispositivos precisam entrar de novo.
  await supabase.auth.signOut({ scope: "others" });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Salas
// ---------------------------------------------------------------------------
export async function addRoom(formData: FormData) {
  const ctx = await guard();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;
  const supabase = await createClient();
  await supabase.from("rooms").insert({ clinic_id: ctx.clinicId, name, description: String(formData.get("description") ?? "").trim() || null });
  revalidatePath("/configuracoes");
}

export async function toggleRoom(formData: FormData) {
  const ctx = await guard();
  const supabase = await createClient();
  await supabase.from("rooms").update({ active: formData.get("active") === "1" }).eq("id", String(formData.get("id"))).eq("clinic_id", ctx.clinicId);
  revalidatePath("/configuracoes");
  revalidatePath("/agenda");
}

// ---------------------------------------------------------------------------
// Formulários de prontuário
// ---------------------------------------------------------------------------
const FieldSchema = z.object({
  key: z.string().regex(/^[a-z0-9_]+$/),
  label: z.string().trim().min(1, "Todo campo precisa de nome."),
  type: z.enum(["longo", "curto", "escala", "simnao", "opcoes", "data"]),
  options: z.array(z.string().trim().min(1)).optional(),
});
const FormSchema = z.object({
  id: z.string().uuid().nullable(),
  name: z.string().trim().min(2, "Dê um nome ao formulário."),
  specialty: z.enum(["psicologia", "fonoaudiologia", "terapia_ocupacional", "psiquiatria"]),
  kind: z.enum(["anamnese", "evolucao", "plano_terapeutico"]),
  fields: z.array(FieldSchema),
});
export type FormInput = z.input<typeof FormSchema>;

/**
 * Salva um formulário. Se for um modelo padrão do Prátyca, cria a cópia da clínica (based_on),
 * que passa a valer no lugar dele. Retorna o id que vale a partir de agora.
 */
export async function saveForm(input: FormInput): Promise<{ error?: string; id?: string }> {
  const ctx = await guard();
  const parsed = FormSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const v = parsed.data;
  const bad = v.fields.find((f) => f.type === "opcoes" && (f.options ?? []).length < 2);
  if (bad) return { error: `O campo "${bad.label}" precisa de pelo menos 2 opções.` };
  const fields: TemplateField[] = v.fields.map((f) => ({ key: f.key, label: f.label, type: f.type as FieldType, ...(f.type === "opcoes" ? { options: f.options } : {}) }));
  const supabase = await createClient();

  if (v.id) {
    const { data: cur } = await supabase.from("clinical_templates").select("id, clinic_id, is_default").eq("id", v.id).maybeSingle();
    if (!cur) return { error: "Formulário não encontrado." };
    if (cur.clinic_id === ctx.clinicId) {
      const { error } = await supabase.from("clinical_templates").update({ name: v.name, specialty: v.specialty, kind: v.kind, fields }).eq("id", v.id);
      if (error) return { error: "Não foi possível salvar." };
      revalidatePath("/configuracoes");
      return { id: v.id };
    }
    // Modelo padrão: vira cópia da clínica.
    const { data, error } = await supabase
      .from("clinical_templates")
      .insert({ clinic_id: ctx.clinicId, name: v.name, specialty: v.specialty, kind: v.kind, fields, is_default: cur.is_default, based_on: cur.id })
      .select("id")
      .single();
    if (error || !data) return { error: "Não foi possível salvar." };
    revalidatePath("/configuracoes");
    return { id: data.id };
  }
  const { data, error } = await supabase
    .from("clinical_templates")
    .insert({ clinic_id: ctx.clinicId, name: v.name, specialty: v.specialty, kind: v.kind, fields, is_default: false })
    .select("id")
    .single();
  if (error || !data) return { error: "Não foi possível criar o formulário." };
  revalidatePath("/configuracoes");
  return { id: data.id };
}

/** Torna o formulário o padrão da especialidade (um por especialidade). */
export async function makeDefaultForm(id: string): Promise<{ error?: string; id?: string }> {
  const ctx = await guard();
  const supabase = await createClient();
  const { data: cur } = await supabase.from("clinical_templates").select("id, clinic_id, name, specialty, kind, fields").eq("id", id).maybeSingle();
  if (!cur) return { error: "Formulário não encontrado." };
  let ownId = cur.id;
  if (cur.clinic_id !== ctx.clinicId) {
    const { data } = await supabase
      .from("clinical_templates")
      .insert({ clinic_id: ctx.clinicId, name: cur.name, specialty: cur.specialty, kind: cur.kind, fields: cur.fields, based_on: cur.id })
      .select("id")
      .single();
    if (!data) return { error: "Não foi possível alterar o padrão." };
    ownId = data.id;
  }
  await supabase.from("clinical_templates").update({ is_default: false }).eq("clinic_id", ctx.clinicId).eq("specialty", cur.specialty);
  await supabase.from("clinical_templates").update({ is_default: true }).eq("id", ownId);
  revalidatePath("/configuracoes");
  return { id: ownId };
}

/** Exclui um formulário da clínica (fica inativo: prontuários já preenchidos continuam legíveis). Em cópia de modelo padrão, restaura o original. */
export async function archiveForm(id: string): Promise<{ error?: string }> {
  const ctx = await guard();
  const supabase = await createClient();
  const { error } = await supabase.from("clinical_templates").update({ active: false, is_default: false }).eq("id", id).eq("clinic_id", ctx.clinicId);
  if (error) return { error: "Não foi possível excluir." };
  revalidatePath("/configuracoes");
  return {};
}

// ---------------------------------------------------------------------------
// Equipe e acessos (somente administrador)
// ---------------------------------------------------------------------------
const UserSchema = z.object({
  userId: z.string().uuid().nullable(),
  name: z.string().trim().min(3, "Informe o nome."),
  email: z.string().trim().email("E-mail inválido."),
  role: z.enum(["admin", "recepcao", "profissional", "financeiro"]),
  password: z.string(),
  menus: z.array(z.enum(MENUS as [Menu, ...Menu[]])),
  professionalId: z.string().uuid().nullable(),
});
export type UserInput = z.input<typeof UserSchema>;

export async function saveUser(input: UserInput): Promise<{ error?: string; ok?: boolean }> {
  const ctx = await guard();
  if (ctx.role !== "admin") return { error: "Só administradores gerenciam usuários." };
  const parsed = UserSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const v = parsed.data;
  if (v.role === "profissional" && !v.professionalId) return { error: "Escolha o profissional vinculado (define a agenda e os pacientes que vê)." };
  if (!v.userId && v.password.length < 8) return { error: "A senha inicial precisa de pelo menos 8 caracteres." };
  if (v.userId && v.password && v.password.length < 8) return { error: "A nova senha precisa de pelo menos 8 caracteres." };
  if (v.userId === ctx.userId && v.role !== "admin") return { error: "Você não pode tirar o seu próprio acesso de administrador." };

  const admin = createAdminClient();
  // Sem a chave de serviço dá para mudar tipo e menus, mas não criar login nem trocar senha/e-mail.
  if (!admin && (!v.userId || v.password)) return { error: "Falta configurar a chave SUPABASE_SERVICE_ROLE_KEY no servidor para criar logins ou trocar senhas." };
  const supabase = await createClient();

  let userId = v.userId;
  if (!admin) {
    const { error } = await supabase.from("memberships").update({ role: v.role as Role, menus: v.menus }).eq("clinic_id", ctx.clinicId).eq("user_id", userId!);
    if (error) return { error: "Não foi possível salvar as permissões." };
  } else if (!userId) {
    const created = await admin.auth.admin.createUser({ email: v.email, password: v.password, email_confirm: true, user_metadata: { full_name: v.name } });
    if (created.error) {
      // Já tem conta (por exemplo, em outra clínica): só vincula a esta clínica.
      const found = await findUserIdByEmail(admin, v.email);
      if (!found) return { error: "Não foi possível criar o usuário. Confira o e-mail." };
      userId = found;
    } else {
      userId = created.data.user.id;
    }
    const { error } = await supabase.from("memberships").insert({ clinic_id: ctx.clinicId, user_id: userId, role: v.role as Role, menus: v.menus });
    if (error) return { error: error.code === "23505" ? "Este e-mail já tem acesso à clínica." : "Não foi possível dar acesso." };
  } else {
    const upd: { email?: string; password?: string; user_metadata: { full_name: string } } = { user_metadata: { full_name: v.name } };
    if (v.password) upd.password = v.password;
    upd.email = v.email;
    const { error: ue } = await admin.auth.admin.updateUserById(userId, upd);
    if (ue) return { error: "Não foi possível atualizar o login (o e-mail pode já estar em uso)." };
    const { error } = await supabase.from("memberships").update({ role: v.role as Role, menus: v.menus }).eq("clinic_id", ctx.clinicId).eq("user_id", userId);
    if (error) return { error: "Não foi possível salvar as permissões." };
  }
  if (admin) await admin.from("profiles").update({ full_name: v.name }).eq("id", userId!);

  // Vínculo com o cadastro do profissional.
  await supabase.from("professionals").update({ user_id: null }).eq("clinic_id", ctx.clinicId).eq("user_id", userId);
  if (v.role === "profissional" && v.professionalId) {
    await supabase.from("professionals").update({ user_id: userId!, email: v.email }).eq("id", v.professionalId).eq("clinic_id", ctx.clinicId);
  }
  revalidatePath("/configuracoes");
  return { ok: true };
}

async function findUserIdByEmail(admin: NonNullable<ReturnType<typeof createAdminClient>>, email: string): Promise<string | null> {
  for (let page = 1; page <= 20; page++) {
    const { data } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    const hit = data?.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (hit) return hit.id;
    if (!data || data.users.length < 200) break;
  }
  return null;
}

export async function removeUser(userId: string): Promise<{ error?: string }> {
  const ctx = await guard();
  if (ctx.role !== "admin") return { error: "Só administradores gerenciam usuários." };
  if (userId === ctx.userId) return { error: "Você não pode remover o seu próprio acesso." };
  const supabase = await createClient();
  await supabase.from("professionals").update({ user_id: null }).eq("clinic_id", ctx.clinicId).eq("user_id", userId);
  const { error } = await supabase.from("memberships").delete().eq("clinic_id", ctx.clinicId).eq("user_id", userId);
  if (error) return { error: "Não foi possível remover o acesso." };
  revalidatePath("/configuracoes");
  return {};
}
