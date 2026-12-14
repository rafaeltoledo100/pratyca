import "server-only";
import { TZ, TZ_OFFSET } from "@/lib/format";
import { SPECIALTY_LABEL, type Specialty } from "@/lib/types";
import { adminClient } from "./admin";
import type { ClinicInfo, ViConfig } from "./config";

// Operações de agenda da Vi. Toda regra é conferida aqui, no servidor:
// a IA só escolhe o que pedir, nunca decide se pode.

export type ViContext = {
  clinic: ClinicInfo;
  config: ViConfig;
  conversationId: string;
  phone: string;
  patientIds: string[]; // pacientes ligados a este telefone (o próprio ou como responsável)
  now: Date;
};

export class ViRuleError extends Error {}

const DAY_MS = 86_400_000;

function localDate(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
}
function localTime(d: Date): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(d);
}
function weekday(dateISO: string): number {
  return new Date(`${dateISO}T12:00:00${TZ_OFFSET}`).getUTCDay();
}
export function describe(d: Date): string {
  const day = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, weekday: "long", day: "2-digit", month: "2-digit" }).format(d);
  return `${day} às ${localTime(d)}`;
}
export function parseLocal(value: string): Date {
  const m = value.trim().match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})$/);
  if (!m) throw new ViRuleError("Data e hora devem vir no formato AAAA-MM-DD HH:MM.");
  return new Date(`${m[1]}T${m[2]}:${m[3]}:00${TZ_OFFSET}`);
}
function hoursUntil(ctx: ViContext, d: Date): number {
  return (d.getTime() - ctx.now.getTime()) / 3_600_000;
}

// Dentro do horário de funcionamento da clínica (dia aberto e sessão inteira dentro do expediente).
export function withinBusinessHours(clinic: ClinicInfo, start: Date, end: Date): boolean {
  const day = localDate(start);
  const hours = clinic.businessHours[String(weekday(day))];
  if (!hours) return false;
  const open = new Date(`${day}T${hours[0]}:00${TZ_OFFSET}`);
  const close = new Date(`${day}T${hours[1]}:00${TZ_OFFSET}`);
  return start >= open && end <= close && localDate(end) === day;
}

type Professional = { id: string; full_name: string; specialty: Specialty };

export async function allowedProfessionals(ctx: ViContext, forNewPatient = false): Promise<Professional[]> {
  const { data } = await adminClient()
    .from("professionals")
    .select("id, full_name, specialty")
    .eq("clinic_id", ctx.clinic.id)
    .eq("active", true)
    .order("full_name");
  const list = (data ?? []) as Professional[];
  const names = forNewPatient ? ctx.config.prosNovos : ctx.config.pros;
  return names.length ? list.filter((p) => names.includes(p.full_name)) : list;
}

async function getProfessional(ctx: ViContext, id: string, forNewPatient: boolean): Promise<Professional> {
  const p = (await allowedProfessionals(ctx, forNewPatient)).find((x) => x.id === id);
  if (!p) throw new ViRuleError("Este profissional não está disponível para agendamento pela assistente.");
  return p;
}

async function busy(ctx: ViContext, professionalId: string, from: Date, to: Date, ignoreId?: string) {
  let q = adminClient()
    .from("appointments")
    .select("id, starts_at, ends_at")
    .eq("clinic_id", ctx.clinic.id)
    .eq("professional_id", professionalId)
    .neq("status", "cancelada")
    .lt("starts_at", to.toISOString())
    .gt("ends_at", from.toISOString());
  if (ignoreId) q = q.neq("id", ignoreId);
  const { data } = await q;
  return (data ?? []).map((a) => ({ start: new Date(a.starts_at), end: new Date(a.ends_at) }));
}

function overlaps(list: { start: Date; end: Date }[], s: Date, e: Date) {
  return list.some((b) => b.start < e && b.end > s);
}

export async function freeSlots(ctx: ViContext, professionalId: string, fromDay?: string, onlyDay?: string) {
  await getProfessional(ctx, professionalId, ctx.patientIds.length === 0);
  const dur = ctx.config.duracaoSessao * 60_000;
  const step = Math.max(ctx.config.intervaloHorarios, ctx.config.duracaoSessao) * 60_000;
  const earliest = new Date(ctx.now.getTime() + ctx.config.antecAgendar * 3_600_000);
  const startDay = onlyDay ?? fromDay ?? localDate(ctx.now);
  const days = onlyDay ? 1 : 21;
  const first = new Date(`${startDay}T00:00:00${TZ_OFFSET}`);
  const taken = await busy(ctx, professionalId, first, new Date(first.getTime() + days * DAY_MS));
  const want = onlyDay ? 12 : Math.max(1, ctx.config.qtdHorarios);
  const out: { inicio: string; descricao: string }[] = [];
  for (let i = 0; i < days && out.length < want; i++) {
    const day = localDate(new Date(first.getTime() + i * DAY_MS + 12 * 3_600_000));
    const hours = ctx.clinic.businessHours[String(weekday(day))];
    if (!hours) continue;
    const close = new Date(`${day}T${hours[1]}:00${TZ_OFFSET}`);
    for (let s = new Date(`${day}T${hours[0]}:00${TZ_OFFSET}`); s.getTime() + dur <= close.getTime() && out.length < want; s = new Date(s.getTime() + step)) {
      const e = new Date(s.getTime() + dur);
      if (s < earliest || overlaps(taken, s, e)) continue;
      out.push({ inicio: `${day} ${localTime(s)}`, descricao: describe(s) });
    }
  }
  return out;
}

async function ownAppointment(ctx: ViContext, id: string) {
  const { data } = await adminClient()
    .from("appointments")
    .select("id, patient_id, professional_id, room_id, starts_at, ends_at, status, notes")
    .eq("clinic_id", ctx.clinic.id)
    .eq("id", id)
    .maybeSingle();
  if (!data || !ctx.patientIds.includes(data.patient_id)) throw new ViRuleError("Sessão não encontrada para este contato.");
  return data;
}

export async function mySessions(ctx: ViContext) {
  if (!ctx.patientIds.length) return [];
  const { data } = await adminClient()
    .from("appointments")
    .select("id, starts_at, status, modality, patients(full_name), professionals(full_name, specialty)")
    .eq("clinic_id", ctx.clinic.id)
    .in("patient_id", ctx.patientIds)
    .in("status", ["agendada", "confirmada"])
    .gte("starts_at", ctx.now.toISOString())
    .order("starts_at")
    .limit(10);
  return (data ?? []).map((a) => {
    const pat = a.patients as unknown as { full_name: string } | null;
    const pro = a.professionals as unknown as { full_name: string; specialty: Specialty } | null;
    return {
      sessao_id: a.id,
      quando: describe(new Date(a.starts_at)),
      paciente: pat?.full_name,
      profissional: pro ? `${pro.full_name} (${SPECIALTY_LABEL[pro.specialty]})` : undefined,
      status: a.status,
      modalidade: a.modality,
    };
  });
}

async function logAction(ctx: ViContext, kind: string, body: string, meta: Record<string, unknown>) {
  await adminClient().from("wa_messages").insert({
    clinic_id: ctx.clinic.id,
    conversation_id: ctx.conversationId,
    direction: "acao",
    author: "vi",
    body,
    meta: { tipo: kind, ...meta },
  });
}

export async function book(
  ctx: ViContext,
  input: { paciente_id: string; profissional_id: string; inicio: string; modalidade: "presencial" | "online"; semanas: number },
) {
  if (!ctx.patientIds.includes(input.paciente_id)) throw new ViRuleError("Paciente não ligado a este contato.");
  const { count } = await adminClient()
    .from("appointments")
    .select("id", { count: "exact", head: true })
    .eq("patient_id", input.paciente_id)
    .neq("status", "cancelada");
  const isNew = !count;
  if (isNew ? !ctx.config.agendarNovo : !ctx.config.agendarCad) throw new ViRuleError("Agendamento pela assistente está desligado: transfira para a secretária.");
  const pro = await getProfessional(ctx, input.profissional_id, isNew);
  const weeks = input.semanas <= 1 ? 1 : input.semanas;
  if (weeks > 1 && !ctx.config.pacote) throw new ViRuleError("Pacote recorrente pela assistente está desligado.");
  if (weeks > 1 && weeks < 4) throw new ViRuleError("Pacote recorrente precisa ter no mínimo 4 sessões.");
  if (weeks > 52) throw new ViRuleError("Pacote recorrente de no máximo 52 semanas.");

  const start = parseLocal(input.inicio);
  if (hoursUntil(ctx, start) < ctx.config.antecAgendar) throw new ViRuleError(`Agendamentos precisam de pelo menos ${ctx.config.antecAgendar}h de antecedência.`);
  const dur = ctx.config.duracaoSessao * 60_000;
  const slots = Array.from({ length: weeks }, (_, i) => {
    const s = new Date(start.getTime() + i * 7 * DAY_MS);
    return { s, e: new Date(s.getTime() + dur) };
  });
  const last = slots[slots.length - 1];
  const taken = await busy(ctx, pro.id, start, last.e);
  const problems = slots.filter(({ s, e }) => !withinBusinessHours(ctx.clinic, s, e) || overlaps(taken, s, e));
  if (problems.length) {
    throw new ViRuleError(`Horário indisponível (${problems.map(({ s }) => describe(s)).join("; ")}). Consulte os horários livres e ofereça outra opção.`);
  }
  const { data, error } = await adminClient()
    .from("appointments")
    .insert(slots.map(({ s, e }) => ({
      clinic_id: ctx.clinic.id,
      patient_id: input.paciente_id,
      professional_id: pro.id,
      starts_at: s.toISOString(),
      ends_at: e.toISOString(),
      modality: input.modalidade,
      status: "agendada",
      notes: "Agendado pela assistente Vi (WhatsApp)",
      created_by: null,
    })))
    .select("id");
  if (error) throw new ViRuleError(error.message.includes("Conflito") ? "Horário acabou de ser ocupado. Ofereça outro." : "Não foi possível agendar.");
  const when = slots.map(({ s }) => describe(s));
  await logAction(ctx, "agendar", `Agendou ${weeks} sessão(ões) com ${pro.full_name}: ${when[0]}${weeks > 1 ? " (semanal)" : ""}`, { ids: data?.map((d) => d.id) });
  return { ok: true, profissional: pro.full_name, sessoes: when, status: "agendada (aguardando confirmação)" };
}

async function monthlyReschedules(ctx: ViContext, patientId: string) {
  const monthStart = `${localDate(ctx.now).slice(0, 7)}-01T00:00:00${TZ_OFFSET}`;
  const { count } = await adminClient()
    .from("wa_messages")
    .select("id", { count: "exact", head: true })
    .eq("clinic_id", ctx.clinic.id)
    .eq("direction", "acao")
    .contains("meta", { tipo: "remarcar", paciente_id: patientId })
    .gte("created_at", new Date(monthStart).toISOString());
  return count ?? 0;
}

export async function reschedule(ctx: ViContext, input: { sessao_id: string; novo_inicio: string }) {
  if (!ctx.config.remarcar) throw new ViRuleError("Remarcação pela assistente está desligada: transfira para a secretária.");
  const a = await ownAppointment(ctx, input.sessao_id);
  const oldStart = new Date(a.starts_at);
  if (!["agendada", "confirmada"].includes(a.status)) throw new ViRuleError("Só é possível remarcar sessões agendadas ou confirmadas.");
  if (hoursUntil(ctx, oldStart) < ctx.config.antecRemarcar) {
    throw new ViRuleError(`Fora do prazo: remarcar exige ${ctx.config.antecRemarcar}h de antecedência. Informe a política e ofereça a secretária.`);
  }
  if ((await monthlyReschedules(ctx, a.patient_id)) >= ctx.config.limiteRemarc) {
    throw new ViRuleError(`Limite de ${ctx.config.limiteRemarc} remarcações no mês atingido. Transfira para a secretária.`);
  }
  const s = parseLocal(input.novo_inicio);
  const e = new Date(s.getTime() + (new Date(a.ends_at).getTime() - oldStart.getTime()));
  if (hoursUntil(ctx, s) < ctx.config.antecAgendar) throw new ViRuleError("Novo horário muito próximo. Ofereça outro.");
  if (!withinBusinessHours(ctx.clinic, s, e) || overlaps(await busy(ctx, a.professional_id, s, e, a.id), s, e)) {
    throw new ViRuleError("Novo horário indisponível. Consulte os horários livres.");
  }
  const { error } = await adminClient()
    .from("appointments")
    .update({ starts_at: s.toISOString(), ends_at: e.toISOString(), status: "agendada" })
    .eq("id", a.id)
    .eq("clinic_id", ctx.clinic.id);
  if (error) throw new ViRuleError("Não foi possível remarcar. Ofereça outro horário.");
  await logAction(ctx, "remarcar", `Remarcou de ${describe(oldStart)} para ${describe(s)}`, { sessao_id: a.id, paciente_id: a.patient_id });
  return { ok: true, de: describe(oldStart), para: describe(s), status: "agendada (aguardando confirmação)" };
}

export async function cancel(ctx: ViContext, input: { sessao_id: string; motivo: string }) {
  if (!ctx.config.cancelar) throw new ViRuleError("Cancelamento pela assistente está desligado: transfira para a secretária.");
  const a = await ownAppointment(ctx, input.sessao_id);
  if (!["agendada", "confirmada"].includes(a.status)) throw new ViRuleError("Esta sessão não pode ser cancelada.");
  const start = new Date(a.starts_at);
  if (hoursUntil(ctx, start) < ctx.config.antecCancelar) {
    throw new ViRuleError(`Fora do prazo: cancelar exige ${ctx.config.antecCancelar}h de antecedência. Informe a política e transfira para a secretária.`);
  }
  const notes = [a.notes, `Cancelada pela Vi (WhatsApp): ${input.motivo}`].filter(Boolean).join("\n");
  await adminClient().from("appointments").update({ status: "cancelada", notes }).eq("id", a.id).eq("clinic_id", ctx.clinic.id);
  await logAction(ctx, "cancelar", `Cancelou a sessão de ${describe(start)}`, { sessao_id: a.id, paciente_id: a.patient_id });
  return { ok: true, cancelada: describe(start) };
}

export async function confirm(ctx: ViContext, input: { sessao_id: string; pagar_na_clinica: boolean }) {
  const a = await ownAppointment(ctx, input.sessao_id);
  const start = new Date(a.starts_at);
  if (a.status === "confirmada") return { ok: true, ja_estava_confirmada: true, quando: describe(start) };
  if (a.status !== "agendada") throw new ViRuleError("Esta sessão não pode ser confirmada.");
  if (hoursUntil(ctx, start) * 60 < ctx.config.prazo) {
    throw new ViRuleError(`O prazo para confirmar terminou (${ctx.config.prazo} min antes da sessão). Transfira para a secretária.`);
  }
  const payNote = input.pagar_na_clinica && ctx.config.pagarClinica ? "Paciente vai pagar na clínica (pagamento em aberto)." : null;
  const notes = [a.notes, payNote].filter(Boolean).join("\n") || null;
  await adminClient().from("appointments").update({ status: "confirmada", notes }).eq("id", a.id).eq("clinic_id", ctx.clinic.id);
  await logAction(ctx, "confirmar", `Confirmou presença em ${describe(start)}${payNote ? " (pagará na clínica)" : ""}`, { sessao_id: a.id, paciente_id: a.patient_id });
  return { ok: true, confirmada: describe(start), pagamento: payNote ? "em aberto, na clínica" : undefined };
}

function onlyDigits(v: string) {
  return v.replace(/\D/g, "");
}

export async function preRegister(
  ctx: ViContext,
  input: { nome_completo: string; data_nascimento: string; responsavel_nome?: string; responsavel_parentesco?: string },
) {
  if (!ctx.config.agendarNovo || !ctx.config.preCadastro) throw new ViRuleError("Pré-cadastro pela assistente está desligado: transfira para a secretária.");
  if (ctx.patientIds.length >= 5) throw new ViRuleError("Este contato já tem muitos pacientes ligados. Transfira para a secretária.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.data_nascimento)) throw new ViRuleError("Data de nascimento no formato AAAA-MM-DD.");
  const birth = new Date(`${input.data_nascimento}T12:00:00${TZ_OFFSET}`);
  const age = (ctx.now.getTime() - birth.getTime()) / (365.25 * DAY_MS);
  if (!(age >= 0 && age < 120)) throw new ViRuleError("Data de nascimento inválida.");
  const minor = age < 18;
  if (minor && (!input.responsavel_nome || !input.responsavel_parentesco)) {
    throw new ViRuleError("Paciente menor de 18 anos: peça nome e grau de parentesco do responsável antes do pré-cadastro.");
  }
  const db = adminClient();
  const { data: p, error } = await db
    .from("patients")
    .insert({
      clinic_id: ctx.clinic.id,
      full_name: input.nome_completo.trim(),
      birth_date: input.data_nascimento,
      phone: minor ? null : ctx.phone,
      notes: "Pré-cadastro feito pela assistente Vi (WhatsApp). Completar dados na recepção.",
    })
    .select("id")
    .single();
  if (error || !p) throw new ViRuleError("Não foi possível fazer o pré-cadastro.");
  if (minor) {
    await db.from("guardians").insert({
      clinic_id: ctx.clinic.id,
      patient_id: p.id,
      full_name: input.responsavel_nome!.trim(),
      relationship: input.responsavel_parentesco,
      phone: ctx.phone,
    });
  }
  ctx.patientIds.push(p.id);
  await db.from("wa_conversations").update({ patient_id: p.id }).eq("id", ctx.conversationId).is("patient_id", null);
  await logAction(ctx, "pre_cadastro", `Pré-cadastrou ${input.nome_completo}`, { paciente_id: p.id });
  return { ok: true, paciente_id: p.id, observacao: "Pré-cadastro feito. A recepção completa CPF e endereço depois." };
}

export async function handoff(ctx: ViContext, motivo: string) {
  await adminClient()
    .from("wa_conversations")
    .update({ status: "aguardando_secretaria", handoff_reason: motivo })
    .eq("id", ctx.conversationId);
  await logAction(ctx, "transferir", `Transferiu para a secretária: ${motivo}`, {});
  return { ok: true, mensagem_para_o_paciente: ctx.config.msgTransf };
}

// Pacientes ligados a um telefone: pelo telefone do paciente ou do responsável.
// Compara os 8 últimos dígitos (o WhatsApp às vezes omite o 9º dígito do celular) e o DDD.
export async function patientsForPhone(clinicId: string, waPhone: string) {
  const digits = onlyDigits(waPhone);
  const tail = digits.slice(-8);
  const ddd = digits.startsWith("55") ? digits.slice(2, 4) : "";
  const db = adminClient();
  const [{ data: pats }, { data: guards }] = await Promise.all([
    db.from("patients").select("id, full_name, birth_date, phone").eq("clinic_id", clinicId).eq("active", true).like("phone", `%${tail.slice(-4)}%`),
    db.from("guardians").select("patient_id, full_name, relationship, phone, patients!inner(id, full_name, birth_date, active)").eq("clinic_id", clinicId).like("phone", `%${tail.slice(-4)}%`),
  ]);
  const matches = (phone: string | null) =>
    (phone ?? "").split(/[,;/]|\s{2,}/).some((part) => {
      const d = onlyDigits(part);
      if (d.slice(-8) !== tail) return false;
      const local = d.startsWith("55") && d.length >= 12 ? d.slice(2) : d;
      return !ddd || local.length < 10 || local.startsWith(ddd);
    });
  const out = new Map<string, { id: string; nome: string; nascimento: string | null; vinculo: string }>();
  for (const p of pats ?? []) if (matches(p.phone)) out.set(p.id, { id: p.id, nome: p.full_name, nascimento: p.birth_date, vinculo: "o próprio paciente" });
  for (const g of guards ?? []) {
    const p = g.patients as unknown as { id: string; full_name: string; birth_date: string | null; active: boolean };
    if (p.active && matches(g.phone) && !out.has(p.id)) {
      out.set(p.id, { id: p.id, nome: p.full_name, nascimento: p.birth_date, vinculo: `responsável (${g.relationship ?? "responsável"}: ${g.full_name})` });
    }
  }
  return [...out.values()];
}
