import "server-only";
import { adminClient } from "./admin";

// Campos de "Assistente IA › Configure seu agente". Os nomes seguem o protótipo.
// O que não estiver salvo em vi_config.config usa estes padrões.
export const VI_DEFAULTS = {
  // Identidade e tom
  nome: "Vi",
  apresentacao: "",
  tom: "Acolhedor",
  tratamento: "Você",
  emojis: true,
  despedida: "",
  extras: "",
  // Canal e horários
  ligada: true,
  horarioSec: "Segunda a sexta, das 8h às 18h",
  foraHorario: "",
  // O que a Vi pode fazer
  agendarCad: true,
  agendarNovo: true,
  exigirProf: true,
  preCadastro: true,
  pacote: true,
  remarcar: true,
  cancelar: true,
  pros: [] as string[], // nomes dos profissionais que a Vi pode agendar; vazio = todos
  prosNovos: [] as string[], // nomes que aceitam paciente novo; vazio = todos
  // Regras de agenda
  duracaoSessao: 50,
  intervaloHorarios: 60,
  qtdHorarios: 3,
  antecAgendar: 2,
  antecRemarcar: 24,
  antecCancelar: 24,
  limiteRemarc: 2,
  politica: "",
  // Confirmação de presença
  prazo: 60,
  // Pagamento
  pagarClinica: true,
  formas: "",
  // Transferência
  tentativas: 2,
  msgTransf: "Vou chamar a secretária para continuar com você. Ela responde em breve por aqui mesmo.",
  emergencia: "CVV: ligue 188 (24 horas, gratuito)\nSAMU: 192\nEm risco imediato, procure o pronto-socorro mais próximo.",
  // Base de conhecimento
  local: "",
  bios: "",
  primeira: "",
  divulgar: false,
  convenios: "",
  faq: "",
  proibidos: "",
  // Privacidade
  link: "",
  avisoPriv: "",
};

export type ViConfig = typeof VI_DEFAULTS;

export type ClinicInfo = {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  businessHours: Record<string, [string, string]>;
};

export async function loadClinicAndConfig(clinicId: string): Promise<{ clinic: ClinicInfo; config: ViConfig }> {
  const db = adminClient();
  const [{ data: clinic, error }, { data: row }] = await Promise.all([
    db.from("clinics").select("id, name, phone, address, business_hours").eq("id", clinicId).single(),
    db.from("vi_config").select("config").eq("clinic_id", clinicId).maybeSingle(),
  ]);
  if (error || !clinic) throw new Error(`Clínica ${clinicId} não encontrada`);
  const saved = (row?.config ?? {}) as Partial<ViConfig>;
  const config = { ...VI_DEFAULTS };
  for (const k of Object.keys(VI_DEFAULTS) as (keyof ViConfig)[]) {
    const v = saved[k];
    if (v !== undefined && v !== null && typeof v === typeof VI_DEFAULTS[k]) (config as Record<string, unknown>)[k] = v;
  }
  return {
    clinic: {
      id: clinic.id,
      name: clinic.name,
      phone: clinic.phone,
      address: clinic.address,
      businessHours: (clinic.business_hours ?? {}) as Record<string, [string, string]>,
    },
    config,
  };
}
