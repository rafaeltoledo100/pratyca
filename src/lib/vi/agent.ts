import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { adminClient } from "./admin";
import {
  allowedProfessionals, book, cancel, confirm, freeSlots, handoff, mySessions, patientsForPhone, preRegister, reschedule,
  ViRuleError, type ViContext,
} from "./agenda";
import { loadClinicAndConfig } from "./config";
import { buildContactPrompt, buildStablePrompt } from "./prompt";
import { markReadTyping, sendText, type IncomingMessage } from "./whatsapp";
import { SPECIALTY_LABEL } from "@/lib/types";

const anthropic = new Anthropic();
const MODEL = process.env.VI_MODEL ?? "claude-opus-5-5";
const HISTORY = 30;

// Executa a ação e devolve o resultado em JSON. Recusas de regra voltam como texto para a Vi explicar ao contato.
async function run(fn: () => Promise<unknown>): Promise<string> {
  try {
    return JSON.stringify(await fn());
  } catch (e) {
    if (e instanceof ViRuleError) return JSON.stringify({ ok: false, recusado: e.message });
    console.error("[vi] erro na ferramenta", e);
    return JSON.stringify({ ok: false, erro: "Falha técnica. Peça desculpas e transfira para a secretária." });
  }
}

const dateTime = z.string().describe("Data e hora no horário de Brasília, formato AAAA-MM-DD HH:MM");

function buildTools(ctx: ViContext) {
  return [
    betaZodTool({
      name: "listar_profissionais",
      description: "Lista os profissionais que a assistente pode agendar, com especialidade e id.",
      inputSchema: z.object({}),
      run: () => run(async () =>
        (await allowedProfessionals(ctx, ctx.patientIds.length === 0)).map((p) => ({ profissional_id: p.id, nome: p.full_name, especialidade: SPECIALTY_LABEL[p.specialty] }))),
    }),
    betaZodTool({
      name: "horarios_livres",
      description: "Horários livres de um profissional, já respeitando funcionamento da clínica, antecedência e agenda ocupada. Use antes de oferecer qualquer horário.",
      inputSchema: z.object({
        profissional_id: z.string(),
        dia: z.string().nullable().describe("AAAA-MM-DD para ver só um dia, ou null"),
        a_partir_de: z.string().nullable().describe("AAAA-MM-DD para buscar a partir de uma data, ou null para hoje"),
      }),
      run: (i) => run(() => freeSlots(ctx, i.profissional_id, i.a_partir_de ?? undefined, i.dia ?? undefined)),
    }),
    betaZodTool({
      name: "minhas_sessoes",
      description: "Próximas sessões (agendadas ou confirmadas) dos pacientes ligados a este número, com sessao_id.",
      inputSchema: z.object({}),
      run: () => run(() => mySessions(ctx)),
    }),
    betaZodTool({
      name: "agendar_sessao",
      description: "Agenda uma sessão (ou pacote semanal) depois que o contato confirmou paciente, profissional, dia e hora.",
      inputSchema: z.object({
        paciente_id: z.string(),
        profissional_id: z.string(),
        inicio: dateTime,
        modalidade: z.enum(["presencial", "online"]),
        semanas: z.number().int().describe("1 para sessão avulsa; 4 ou mais para pacote semanal no mesmo dia e hora"),
      }),
      run: (i) => run(() => book(ctx, i)),
    }),
    betaZodTool({
      name: "remarcar_sessao",
      description: "Remarca uma sessão do contato para um novo horário livre, depois da confirmação do contato.",
      inputSchema: z.object({ sessao_id: z.string(), novo_inicio: dateTime }),
      run: (i) => run(() => reschedule(ctx, i)),
    }),
    betaZodTool({
      name: "cancelar_sessao",
      description: "Cancela uma sessão do contato, depois da confirmação do contato.",
      inputSchema: z.object({ sessao_id: z.string(), motivo: z.string() }),
      run: (i) => run(() => cancel(ctx, i)),
    }),
    betaZodTool({
      name: "confirmar_presenca",
      description: "Confirma a presença numa sessão. pagar_na_clinica = true quando o paciente disser que vai pagar no dia, na clínica.",
      inputSchema: z.object({ sessao_id: z.string(), pagar_na_clinica: z.boolean() }),
      run: (i) => run(() => confirm(ctx, i)),
    }),
    betaZodTool({
      name: "pre_cadastrar_paciente",
      description: "Pré-cadastro de paciente novo, só quando ele já sabe profissional e especialidade. Menor de 18 anos exige responsável.",
      inputSchema: z.object({
        nome_completo: z.string(),
        data_nascimento: z.string().describe("AAAA-MM-DD"),
        responsavel_nome: z.string().nullable(),
        responsavel_parentesco: z.string().nullable(),
      }),
      run: (i) => run(() => preRegister(ctx, {
        ...i,
        responsavel_nome: i.responsavel_nome ?? undefined,
        responsavel_parentesco: i.responsavel_parentesco ?? undefined,
      })),
    }),
    betaZodTool({
      name: "transferir_para_secretaria",
      description: "Passa a conversa para a secretária. A assistente para de responder até a secretária devolver a conversa.",
      inputSchema: z.object({ motivo: z.string() }),
      run: (i) => run(() => handoff(ctx, i.motivo)),
    }),
  ];
}

type Row = { direction: string; body: string };

function toMessages(rows: Row[]): Anthropic.Beta.Messages.BetaMessageParam[] {
  const out: Anthropic.Beta.Messages.BetaMessageParam[] = [];
  for (const r of rows) {
    const role = r.direction === "in" ? "user" : "assistant";
    const last = out[out.length - 1];
    if (last && last.role === role) last.content = `${last.content}\n${r.body}`;
    else out.push({ role, content: r.body });
  }
  while (out.length && out[0].role !== "user") out.shift();
  return out;
}

function finalText(msg: Anthropic.Beta.Messages.BetaMessage): string {
  if (msg.stop_reason === "refusal") return "";
  return msg.content
    .filter((b): b is Anthropic.Beta.Messages.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
}

// Clínica atendida por este número: VI_CLINIC_ID, ou a única clínica cadastrada (fase de teste).
async function resolveClinicId(): Promise<string> {
  if (process.env.VI_CLINIC_ID) return process.env.VI_CLINIC_ID;
  const { data } = await adminClient().from("clinics").select("id").limit(2);
  if (data?.length !== 1) throw new Error("Defina VI_CLINIC_ID: há mais de uma clínica (ou nenhuma)");
  return data[0].id;
}

// Recebe uma mensagem do WhatsApp, decide se a Vi responde e responde.
export async function handleIncoming(msg: IncomingMessage) {
  const db = adminClient();
  const clinicId = await resolveClinicId();
  const now = new Date();

  const { data: conv } = await db
    .from("wa_conversations")
    .upsert({ clinic_id: clinicId, phone: msg.from, contact_name: msg.name, last_message_at: now.toISOString() }, { onConflict: "clinic_id,phone" })
    .select("id, status, patient_id")
    .single();
  if (!conv) throw new Error("Não foi possível abrir a conversa");

  const body = msg.text ?? `[${msg.kind}: a assistente ainda não lê este tipo de mensagem]`;
  const { error: dup } = await db.from("wa_messages").insert({
    clinic_id: clinicId, conversation_id: conv.id, direction: "in", author: "paciente", body, wa_message_id: msg.id,
  });
  if (dup) return; // mesma mensagem reenviada pela Meta

  const { clinic, config } = await loadClinicAndConfig(clinicId);
  if (!config.ligada || conv.status === "secretaria" || conv.status === "aguardando_secretaria") return;
  if (conv.status === "encerrada") await db.from("wa_conversations").update({ status: "vi" }).eq("id", conv.id);

  await markReadTyping(msg.id);

  const patients = await patientsForPhone(clinicId, msg.from);
  const ctx: ViContext = { clinic, config, conversationId: conv.id, phone: msg.from, patientIds: patients.map((p) => p.id), now };

  const { data: rows } = await db
    .from("wa_messages")
    .select("direction, body")
    .eq("conversation_id", conv.id)
    .in("direction", ["in", "out"])
    .order("created_at", { ascending: false })
    .limit(HISTORY);
  const history = (rows ?? []).reverse();

  let reply = "";
  try {
    const final = await anthropic.beta.messages.toolRunner({
      model: MODEL,
      max_tokens: 4000,
      max_iterations: 8,
      thinking: { type: "adaptive" },
      output_config: { effort: (process.env.VI_EFFORT as "low" | "medium" | "high" | undefined) ?? "medium" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: [
        { type: "text", text: buildStablePrompt(clinic, config), cache_control: { type: "ephemeral" } },
        { type: "text", text: buildContactPrompt(now, msg.name, patients, history.length <= 1) },
      ],
      tools: buildTools(ctx),
      messages: toMessages(history),
    });
    reply = finalText(final);
  } catch (e) {
    console.error("[vi] erro na IA", e);
  }

  if (!reply) {
    await handoff(ctx, "A assistente não conseguiu responder (erro técnico ou recusa)");
    reply = config.msgTransf;
  }

  // Se chegou outra mensagem enquanto a Vi pensava, quem responde é o processamento dela (com o histórico completo).
  const { data: latest } = await db
    .from("wa_messages").select("wa_message_id").eq("conversation_id", conv.id).eq("direction", "in")
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (latest && latest.wa_message_id !== msg.id) return;

  const waId = await sendText(msg.from, reply);
  await db.from("wa_messages").insert({ clinic_id: clinicId, conversation_id: conv.id, direction: "out", author: "vi", body: reply, wa_message_id: waId ?? null });
  await db.from("wa_conversations").update({ last_message_at: new Date().toISOString() }).eq("id", conv.id);
}
