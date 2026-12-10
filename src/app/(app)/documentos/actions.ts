"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getClinicContext } from "@/lib/clinic";

export type DocState = { error?: string } | undefined;

const KINDS = ["laudo", "atestado", "pedido_exame", "relatorio", "receituario", "termo", "outro"];

export async function issueDocument(_: DocState, formData: FormData): Promise<DocState> {
  const ctx = await getClinicContext();
  const patient_id = String(formData.get("patient_id") ?? "");
  const template_id = String(formData.get("template_id") ?? "") || null;
  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  const kind = String(formData.get("kind") ?? "outro");
  const professional_id = String(formData.get("professional_id") ?? "") || null;
  if (!patient_id) return { error: "Escolha o paciente." };
  if (!title || !body) return { error: "Preencha o título e o texto do documento." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("documents")
    .insert({ clinic_id: ctx.clinicId, patient_id, template_id, professional_id, kind: KINDS.includes(kind) ? kind : "outro", title, body })
    .select("id")
    .single();
  if (error || !data) return { error: "Não foi possível emitir o documento." };
  revalidatePath("/documentos");
  revalidatePath(`/pacientes/${patient_id}`);
  redirect(`/documentos/${data.id}`);
}

export async function createTemplate(formData: FormData) {
  const ctx = await getClinicContext();
  const name = String(formData.get("name") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  const kind = String(formData.get("kind") ?? "outro");
  if (!name || !body) return;
  const supabase = await createClient();
  await supabase.from("document_templates").insert({ clinic_id: ctx.clinicId, name, body, kind: KINDS.includes(kind) ? kind : "outro" });
  revalidatePath("/documentos");
}
