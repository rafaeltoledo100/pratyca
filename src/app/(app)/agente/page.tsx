import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { getClinicContext } from "@/lib/clinic";
import { createClient } from "@/lib/supabase/server";
import { TZ } from "@/lib/format";
import { replyAsSecretary, setConversationStatus } from "./actions";

export const metadata: Metadata = { title: "Assistente IA · Conversas" };

const STATUS: Record<string, { label: string; cls: string }> = {
  vi: { label: "Com a Vi", cls: "bg-royal-soft text-royal-text" },
  aguardando_secretaria: { label: "Aguardando secretária", cls: "bg-danger-soft text-danger" },
  secretaria: { label: "Com a secretária", cls: "bg-ink text-white" },
  encerrada: { label: "Encerrada", cls: "bg-[#EEF0F3] text-muted" },
};

const fmt = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

export default async function AgentPage({ searchParams }: PageProps<"/agente">) {
  const { c } = await searchParams;
  const ctx = await getClinicContext();
  const canSee = ctx.role === "admin" || ctx.role === "recepcao";
  const supabase = await createClient();

  const { data: convs } = canSee
    ? await supabase
        .from("wa_conversations")
        .select("id, phone, contact_name, status, handoff_reason, last_message_at, patients(full_name)")
        .eq("clinic_id", ctx.clinicId)
        .order("last_message_at", { ascending: false })
        .limit(50)
    : { data: [] };
  const list = convs ?? [];
  const selected = list.find((x) => x.id === c) ?? list[0];
  const { data: msgs } = selected
    ? await supabase.from("wa_messages").select("id, direction, author, body, created_at").eq("conversation_id", selected.id).order("created_at").limit(200)
    : { data: [] };

  return (
    <>
      <PageHeader eyebrow="Assistente IA" title="Conversas no WhatsApp" />
      {!canSee && <p className="card text-sm text-muted">Só administradores e recepção veem as conversas da Vi.</p>}
      {canSee && list.length === 0 && (
        <p className="card text-sm text-muted">Nenhuma conversa ainda. Assim que alguém mandar mensagem para o número conectado, ela aparece aqui.</p>
      )}
      {selected && (
        <div className="flex flex-wrap items-start gap-4">
          <nav className="card flex min-w-0 flex-[1_1_280px] flex-col gap-2" aria-label="Conversas">
            {list.map((x) => {
              const st = STATUS[x.status] ?? STATUS.vi;
              const pat = x.patients as unknown as { full_name: string } | null;
              return (
                <Link key={x.id} href={`/agente?c=${x.id}`} className={`flex flex-col gap-1 rounded-2xl px-4 py-3 text-[13px] ${x.id === selected.id ? "bg-royal-soft" : "bg-subtle"}`}>
                  <span className="flex items-center justify-between gap-2">
                    <b>{pat?.full_name ?? x.contact_name ?? `+${x.phone}`}</b>
                    <span className="text-muted">{fmt(x.last_message_at)}</span>
                  </span>
                  <span className={`chip self-start ${st.cls}`}>{st.label}</span>
                </Link>
              );
            })}
          </nav>
          <section className="card flex min-w-0 flex-[2_1_480px] flex-col gap-3" aria-label="Mensagens">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
              <span className="flex flex-col text-[13px]">
                <b>+{selected.phone}</b>
                {selected.handoff_reason && <span className="text-muted">Motivo da transferência: {selected.handoff_reason}</span>}
              </span>
              <div className="flex gap-2">
                {selected.status !== "vi" && (
                  <form action={setConversationStatus}><input type="hidden" name="id" value={selected.id} /><input type="hidden" name="status" value="vi" /><button className="btn-primary">Devolver à Vi</button></form>
                )}
                {selected.status === "vi" && (
                  <form action={setConversationStatus}><input type="hidden" name="id" value={selected.id} /><input type="hidden" name="status" value="secretaria" /><button className="btn-ghost">Assumir conversa</button></form>
                )}
              </div>
            </div>
            <ol className="flex flex-col gap-2">
              {(msgs ?? []).map((m) => (
                <li key={m.id} className={m.direction === "acao" ? "self-center text-[11px] text-muted" : `max-w-[80%] whitespace-pre-wrap rounded-2xl px-4 py-2 text-[13px] ${m.direction === "in" ? "self-start bg-subtle" : "self-end bg-royal text-white"}`}>
                  {m.direction === "out" && <span className="block text-[10px] opacity-75">{m.author === "secretaria" ? "Secretária" : "Vi"}</span>}
                  {m.body}
                  <span className="block text-[10px] opacity-60">{fmt(m.created_at)}</span>
                </li>
              ))}
            </ol>
            <form action={replyAsSecretary} className="flex gap-2 border-t border-line pt-3">
              <input type="hidden" name="id" value={selected.id} />
              <input name="text" className="input flex-1" placeholder="Responder como secretária (a Vi pausa nesta conversa)" />
              <button className="btn-dark">Enviar</button>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
