export type Role = "admin" | "profissional" | "recepcao" | "financeiro";
export type Specialty = "psicologia" | "fonoaudiologia" | "terapia_ocupacional" | "psiquiatria";
export type AppointmentStatus = "agendada" | "confirmada" | "realizada" | "falta" | "cancelada";
export type RecordKind = "anamnese" | "evolucao" | "plano_terapeutico" | "adendo";

export const SPECIALTY_LABEL: Record<Specialty, string> = {
  psicologia: "Psicologia",
  fonoaudiologia: "Fonoaudiologia",
  terapia_ocupacional: "Terapia ocupacional",
  psiquiatria: "Psiquiatria",
};

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Administrador(a)",
  profissional: "Profissional",
  recepcao: "Recepção",
  financeiro: "Financeiro",
};

export const STATUS_LABEL: Record<AppointmentStatus, string> = {
  agendada: "Aguardando confirmação",
  confirmada: "Confirmada",
  realizada: "Realizada",
  falta: "Falta",
  cancelada: "Cancelada",
};

export const RECORD_KIND_LABEL: Record<RecordKind, string> = {
  anamnese: "Anamnese",
  evolucao: "Evolução",
  plano_terapeutico: "Plano terapêutico",
  adendo: "Adendo",
};

export type TemplateField = { key: string; label: string };
