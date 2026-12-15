import type { SupabaseClient } from "@supabase/supabase-js";
import type { RecordKind, Specialty, TemplateField } from "@/lib/types";

export type ClinicalForm = {
  id: string;
  clinic_id: string | null;
  name: string;
  specialty: Specialty;
  kind: RecordKind;
  fields: TemplateField[];
  is_default: boolean;
  based_on: string | null;
};

/**
 * Formulários de prontuário que valem para a clínica: os próprios da clínica e os modelos padrão
 * do Prátyca que a clínica ainda não personalizou. Um padrão por especialidade.
 */
export async function loadForms(supabase: SupabaseClient, clinicId: string): Promise<ClinicalForm[]> {
  const { data } = await supabase
    .from("clinical_templates")
    .select("id, clinic_id, name, specialty, kind, fields, is_default, based_on, active")
    .or(`clinic_id.is.null,clinic_id.eq.${clinicId}`)
    .order("name");
  const rows = (data ?? []) as (ClinicalForm & { active: boolean })[];
  const own = rows.filter((r) => r.clinic_id === clinicId);
  const overridden = new Set(own.filter((r) => r.active).map((r) => r.based_on).filter(Boolean));
  const list = [...own.filter((r) => r.active), ...rows.filter((r) => r.clinic_id === null && r.kind !== "plano_terapeutico" && !overridden.has(r.id))];
  // Se a clínica escolheu um padrão para a especialidade, o padrão global deixa de ser padrão.
  const ownDefault = new Set(own.filter((r) => r.active && r.is_default).map((r) => r.specialty));
  return list
    .map((r) => ({ ...r, is_default: r.clinic_id === null ? r.is_default && !ownDefault.has(r.specialty) : r.is_default, fields: (r.fields ?? []).map((f) => ({ ...f, type: f.type ?? "longo" })) }))
    .sort((a, b) => Number(b.is_default) - Number(a.is_default) || a.name.localeCompare(b.name));
}
