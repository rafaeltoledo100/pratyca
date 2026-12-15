"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { addMinutes, dayHours, fitsHours, slotsInDay } from "@/lib/hours";
import type { OpeningHours, PaymentMethod } from "@/lib/types";
import { createSessions, loadBusy, type Busy } from "./actions";

type Opt = { id: string; label: string };
type Choice = "alt" | "skip";

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const addMonths = (iso: string, n: number) => {
  const [y, m, d] = iso.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
};
const br = (iso: string) => iso.split("-").reverse().slice(0, 2).join("/");
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dow = (iso: string) => ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"][new Date(`${iso}T12:00:00Z`).getUTCDay()];
// Início/fim de um horário local (São Paulo, -03:00) em milissegundos.
const ms = (date: string, time: string) => Date.parse(`${date}T${time}:00-03:00`);

export function NewSession(props: {
  patients: Opt[];
  professionals: Opt[];
  rooms: Opt[];
  hours: OpeningHours;
  defaultDate: string;
  defaultPro?: string;
  defaultPatient?: string;
  sessionMinutes: number;
  closeHref: string;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDivElement>(null);
  const [patient, setPatient] = useState(props.defaultPatient ?? "");
  const [pro, setPro] = useState(props.defaultPro ?? props.professionals[0]?.id ?? "");
  const [room, setRoom] = useState(props.rooms[0]?.id ?? "online");
  const [date, setDate] = useState(props.defaultDate);
  const [time, setTime] = useState("");
  const [duration, setDuration] = useState(props.sessionMinutes);
  const [valor, setValor] = useState("");
  const [recurring, setRecurring] = useState(false);
  const [recN, setRecN] = useState(4);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [pay, setPay] = useState<PaymentMethod | "">("");
  const [pixN, setPixN] = useState(2);
  const [pixVenc, setPixVenc] = useState(props.defaultDate);
  const [cardN, setCardN] = useState(1);
  const [busy, setBusy] = useState<Busy[]>([]);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const online = room === "online";
  const n = recurring ? recN : 1;
  const dates = useMemo(() => Array.from({ length: n }, (_, i) => addDays(date, 7 * i)), [date, n]);

  // Ocupação do profissional e da sala nas datas do agendamento.
  useEffect(() => {
    if (!pro || !date) return;
    let alive = true;
    loadBusy(pro, online ? null : room, date, addDays(date, 7 * (n - 1))).then((b) => alive && setBusy(b));
    return () => {
      alive = false;
    };
  }, [pro, room, online, date, n]);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    dialog.current?.querySelector<HTMLElement>("select, input, button")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && router.push(props.closeHref, { scroll: false });
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, [router, props.closeHref]);

  const isBusy = (d: string, t: string) => {
    const a = ms(d, t);
    const b = a + duration * 60_000;
    return busy.some((x) => Date.parse(x.start) < b && Date.parse(x.end) > a);
  };
  const freeSlots = (d: string) => slotsInDay(props.hours, d, 60, duration).filter((t) => !isBusy(d, t));
  const hourOpts = slotsInDay(props.hours, date, 60, duration);
  const effTime = time && hourOpts.includes(time) ? time : (freeSlots(date)[0] ?? "");

  // Para cada data: livre, ou conflito com o próximo horário livre do mesmo dia (nunca outro dia).
  const plan = dates.map((d) => {
    if (!fitsHours(props.hours, d, effTime, duration)) {
      const alt = freeSlots(d)[0];
      return { d, ok: false, reason: slotsInDay(props.hours, d, 60, duration).length ? "fora do horário de funcionamento" : "clínica fechada", alt };
    }
    if (isBusy(d, effTime)) {
      const free = freeSlots(d);
      const alt = free.find((t) => t > effTime) ?? free[0];
      return { d, ok: false, reason: online ? "profissional ocupado" : "profissional ou sala ocupados", alt };
    }
    return { d, ok: true, reason: "", alt: undefined as string | undefined };
  });
  const conflicts = plan.filter((p) => !p.ok);
  const choiceOf = (d: string, alt?: string): Choice => choices[d] ?? (alt ? "alt" : "skip");
  const final = plan.flatMap((p) => (p.ok ? [{ date: p.d, time: effTime }] : choiceOf(p.d, p.alt) === "alt" && p.alt ? [{ date: p.d, time: p.alt }] : []));

  const price = Number(valor.replace(/\./g, "").replace(",", "."));
  const total = Number.isFinite(price) ? price * final.length : 0;
  const pixSched = Array.from({ length: pixN }, (_, i) => addMonths(pixVenc, i));

  const submit = () => {
    setError("");
    if (!patient) return setError("Escolha o paciente.");
    if (!effTime) return setError("Não há horário livre nesse dia. Escolha outra data.");
    if (!(price > 0)) return setError("Informe o valor por sessão.");
    if (!pay) return setError("Escolha a forma de pagamento.");
    if (recurring && final.length < 4) return setError("A recorrência semanal precisa de no mínimo 4 sessões agendadas. Aumente o total ou use os horários sugeridos.");
    start(async () => {
      const r = await createSessions({
        patient_id: patient,
        professional_id: pro,
        room_id: online ? undefined : room,
        online,
        duration,
        price,
        sessions: final,
        recurring,
        payment_method: pay,
        installments: pay === "pix_parcelado" ? pixN : pay === "cartao" ? cardN : 1,
        first_due_date: pay === "pix_parcelado" ? pixVenc : null,
      });
      if (r.error) setError(r.error);
      else router.push(`/agenda?d=${final[0].date}&aviso=${r.created}`, { scroll: false });
    });
  };

  const seg = (on: boolean) => `flex min-h-11 flex-1 items-center justify-center rounded-xl px-3 text-[13px] font-semibold ${on ? "bg-ink text-white" : "bg-surface text-body"}`;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/40 p-4 md:p-8">
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="novo-titulo" className="flex w-full max-w-[640px] flex-col gap-4 rounded-3xl bg-white p-6">
        <div className="flex items-center justify-between">
          <h2 id="novo-titulo" className="text-xl font-light">Agendar sessão</h2>
          <Link href={props.closeHref} scroll={false} aria-label="Fechar" className="flex size-11 items-center justify-center rounded-full hover:bg-surface">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12" /></svg>
          </Link>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="field sm:col-span-2">Paciente
            <select value={patient} onChange={(e) => setPatient(e.target.value)} className="input">
              <option value="" disabled>Selecione</option>
              {props.patients.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
          <label className="field">Profissional
            <select value={pro} onChange={(e) => setPro(e.target.value)} className="input">
              {props.professionals.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
          <label className="field">Sala
            <select value={room} onChange={(e) => setRoom(e.target.value)} className="input">
              {props.rooms.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
              <option value="online">Online</option>
            </select>
          </label>
          <label className="field">Data
            <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="input" />
          </label>
          <label className="field">Horário
            <select value={effTime} onChange={(e) => setTime(e.target.value)} className="input" disabled={hourOpts.length === 0}>
              {hourOpts.length === 0 && <option value="">Clínica fechada neste dia</option>}
              {hourOpts.map((t) => (
                <option key={t} value={t} disabled={isBusy(date, t)}>
                  {t}
                  {isBusy(date, t) ? " · ocupado" : ""}
                </option>
              ))}
            </select>
            <span className="text-xs font-normal text-muted">{(() => { const h = dayHours(props.hours, date); return h ? `Funcionamento neste dia: ${h[0]} às ${h[1]}` : "Clínica fechada neste dia"; })()}</span>
          </label>
          <label className="field">Duração
            <select value={duration} onChange={(e) => setDuration(Number(e.target.value))} className="input">
              {[30, 45, 50, 60, 90].map((m) => <option key={m} value={m}>{m} min</option>)}
            </select>
          </label>
          <label className="field">Valor por sessão (R$) *
            <input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="180,00" className="input" />
          </label>
        </div>

        <div className="flex flex-col gap-2 rounded-2xl bg-subtle p-4">
          <span className="flex flex-col">
            <span className="text-sm font-semibold">Recorrência</span>
            <span className="text-xs text-muted">Mesmo dia da semana, horário, profissional e sala.</span>
          </span>
          <div role="group" aria-label="Recorrência" className="flex gap-2">
            <button type="button" aria-pressed={!recurring} onClick={() => setRecurring(false)} className={seg(!recurring)}>Sessão única</button>
            <button type="button" aria-pressed={recurring} onClick={() => setRecurring(true)} className={seg(recurring)}>Semanal</button>
          </div>
          {recurring && (
            <>
              <label className="field">Total de sessões
                <select value={recN} onChange={(e) => setRecN(Number(e.target.value))} className="input">
                  {[4, 6, 8, 12, 16].map((k) => <option key={k} value={k}>{k} sessões{k === 4 ? " (mínimo)" : ""}</option>)}
                </select>
              </label>
              <span className="text-xs text-muted">esta + as próximas {recN - 1} semanas</span>
              <div className="flex flex-wrap gap-1.5">
                {plan.map((p) => (
                  <span key={p.d} title={p.ok ? "Livre" : p.reason} className={`rounded-lg px-2 py-1 text-xs ${p.ok ? "bg-white text-body ring-1 ring-line" : "bg-[#FFF4D6] text-[#7A5A00]"}`}>
                    {dow(p.d)} {br(p.d)}
                  </span>
                ))}
              </div>
            </>
          )}
          {conflicts.map((k) => (
            <div key={k.d} className="flex flex-col gap-2 rounded-xl bg-white p-3 ring-1 ring-[#F2D27A]">
              <span className="text-[13px] text-body">
                {dow(k.d)} {br(k.d)} às {effTime}: {k.reason}.{k.alt ? ` Próximo horário livre no mesmo dia: ${k.alt}.` : " Não há horário livre nesse dia."}
              </span>
              <div className="flex flex-wrap gap-2">
                {k.alt && (
                  <button type="button" aria-pressed={choiceOf(k.d, k.alt) === "alt"} onClick={() => setChoices({ ...choices, [k.d]: "alt" })} className={`btn min-h-10 ${choiceOf(k.d, k.alt) === "alt" ? "bg-ink text-white" : "border border-line"}`}>
                    Agendar às {k.alt}
                  </button>
                )}
                <button type="button" aria-pressed={choiceOf(k.d, k.alt) === "skip"} onClick={() => setChoices({ ...choices, [k.d]: "skip" })} className={`btn min-h-10 ${choiceOf(k.d, k.alt) === "skip" ? "bg-ink text-white" : "border border-line"}`}>
                  Não agendar esta data
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-col gap-2">
          <span className="flex flex-col">
            <span className="text-sm font-semibold">Forma de pagamento *</span>
            <span className="text-xs text-muted">Escolhida pelo paciente. A sessão fica com valor em aberto até a secretária confirmar o pagamento.</span>
          </span>
          <div role="radiogroup" aria-label="Forma de pagamento" className="grid gap-2 sm:grid-cols-3">
            {(
              [
                ["pix", "Pix", "valor integral"],
                ["pix_parcelado", "Pix parcelado", "cobrança mensal no vencimento"],
                ["cartao", "Cartão de crédito", "parcelas ofertadas"],
              ] as [PaymentMethod, string, string][]
            ).map(([v, l, s]) => (
              <button key={v} type="button" role="radio" aria-checked={pay === v} onClick={() => setPay(v)} className={`flex flex-col items-start gap-0.5 rounded-2xl p-3 text-left ${pay === v ? "bg-ink text-white" : "bg-surface text-ink"}`}>
                <span className="text-sm font-semibold">{l}</span>
                <span className={`text-xs ${pay === v ? "text-[#C9CBD1]" : "text-muted"}`}>{s}</span>
              </button>
            ))}
          </div>
          {pay === "pix_parcelado" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="field">Número de parcelas
                <select value={pixN} onChange={(e) => setPixN(Number(e.target.value))} className="input">
                  {[2, 3, 4, 5, 6].map((k) => <option key={k} value={k}>{k} parcelas</option>)}
                </select>
              </label>
              <label className="field">Vencimento da 1ª parcela
                <input type="date" value={pixVenc} onChange={(e) => e.target.value && setPixVenc(e.target.value)} className="input" />
              </label>
              <div className="flex flex-wrap gap-1.5 sm:col-span-2">
                {pixSched.map((d, i) => (
                  <span key={d} className="rounded-lg bg-surface px-2 py-1 text-xs">{i + 1}ª · {br(d)} · {brl(total / pixN)}</span>
                ))}
              </div>
              <span className="text-xs text-muted sm:col-span-2">Todo mês, no vencimento, o paciente recebe a cobrança da parcela.</span>
            </div>
          )}
          {pay === "cartao" && (
            <label className="field">Parcelas ofertadas ao paciente
              <select value={cardN} onChange={(e) => setCardN(Number(e.target.value))} className="input">
                {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((k) => <option key={k} value={k}>{k === 1 ? "1x (à vista)" : `${k}x`}</option>)}
              </select>
            </label>
          )}
          {pay && total > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-royal-soft px-4 py-3 text-sm text-royal-text">
              <span>
                {final.length} {final.length === 1 ? "sessão" : "sessões"} × {brl(price)}
                {pay === "pix_parcelado" ? ` · ${pixN}x de ${brl(total / pixN)}` : pay === "cartao" && cardN > 1 ? ` · até ${cardN}x de ${brl(total / cardN)}` : ""}
              </span>
              <b className="font-semibold">Total {brl(total)}</b>
            </div>
          )}
        </div>

        {error && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}

        <div className="flex justify-end gap-2.5">
          <Link href={props.closeHref} scroll={false} className="btn-ghost">Cancelar</Link>
          <button type="button" onClick={submit} disabled={pending} className="btn-primary">
            {pending ? "Agendando…" : final.length > 1 ? `Agendar ${final.length} sessões` : "Agendar"}
          </button>
        </div>
        <span className="sr-only" aria-live="polite">{effTime ? `Horário ${effTime}, termina ${addMinutes(effTime, duration)}` : ""}</span>
      </div>
    </div>
  );
}
