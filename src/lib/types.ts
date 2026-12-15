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
  admin: "Administrador",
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

export type TemplateField = { key: string; label: string; type?: FieldType; options?: string[] };

export type Menu = "inicio" | "agenda" | "pacientes" | "prontuario" | "documentos" | "equipe" | "financeiro" | "agente" | "config";

export const MENUS: Menu[] = ["inicio", "agenda", "pacientes", "prontuario", "documentos", "equipe", "financeiro", "agente", "config"];

export const MENU_LABEL: Record<Menu, string> = {
  inicio: "Visão geral",
  agenda: "Agenda",
  pacientes: "Pacientes",
  prontuario: "Prontuário",
  documentos: "Documentos",
  equipe: "Equipe",
  financeiro: "Financeiro",
  agente: "Assistente IA",
  config: "Configurações",
};

/** Menus padrão de cada tipo de usuário (o administrador pode ajustar por usuário). */
export function defaultMenus(role: Role): Menu[] {
  switch (role) {
    case "admin":
      return MENUS.slice();
    case "recepcao":
      return MENUS.filter((m) => m !== "financeiro");
    case "financeiro":
      return ["inicio", "financeiro"];
    default:
      return ["inicio", "agenda", "prontuario", "documentos"];
  }
}

export type PaymentMethod = "pix" | "pix_parcelado" | "cartao";
export const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  pix: "Pix valor integral",
  pix_parcelado: "Pix parcelado",
  cartao: "Cartão de crédito",
};

export type FieldType = "longo" | "curto" | "escala" | "simnao" | "opcoes" | "data";
export const FIELD_TYPE_LABEL: Record<FieldType, string> = {
  longo: "Texto longo",
  curto: "Texto curto",
  escala: "Escala 0 a 10",
  simnao: "Sim ou não",
  opcoes: "Lista de opções",
  data: "Data",
};

/** Horário de funcionamento: chave = dia da semana (0 domingo … 6 sábado), valor = [abre, fecha]. */
export type OpeningHours = Partial<Record<"0" | "1" | "2" | "3" | "4" | "5" | "6", [string, string]>>;
export const WEEKDAY_LABEL = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
