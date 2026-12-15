import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { requireMenu } from "@/lib/clinic";
import { createClient } from "@/lib/supabase/server";
import { addDays, fmtDate, fmtMoney, fmtTime, todayISO, TZ_OFFSET } from "@/lib/format";
import { SPECIALTY_LABEL, type Specialty } from "@/lib/types";
import { addEntry, copyFixed, deleteEntry, launchRepasse, markPaid } from "./actions";
import { confirmPayment } from "../agenda/actions";

export const metadata = { title: "Financeiro" };

type Period = "semana" | "mes" | "periodo";
const ISO = /^\d{4}-\d{2}-\d{2}$/;

function range(p: Period, de?: string, ate?: string): [string, string, string] {
  const t = todayISO();
  if (p === "semana") {
    const dow = new Date(`${t}T12:00:00Z`).getUTCDay(); // 0 = domingo
    const start = addDays(t, -((dow + 6) % 7));
    return [start, addDays(start, 6), `Semana de ${fmtDate(start, { day: "2-digit", month: "2-digit" })} a ${fmtDate(addDays(start, 6), { day: "2-digit", month: "2-digit" })}`];
  }
  if (p === "periodo" && de && ate && ISO.test(de) && ISO.test(ate) && de <= ate) {
    return [de, ate, `${fmtDate(de)} a ${fmtDate(ate)}`];
  }
  const start = `${t.slice(0, 7)}-01`;
  const [y, m] = t.split("-").map(Number);
  const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const label = fmtDate(start, { month: "long", year: "numeric" });
  return [start, end, label.charAt(0).toUpperCase() + label.slice(1)];
}

function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export default async function FinancePage({ searchParams }: PageProps<"/financeiro">) {
  const ctx = await requireMenu("financeiro");
  const sp = await searchParams;
  const period: Period = sp.p === "semana" || sp.p === "periodo" ? sp.p : "mes";
  const [from, to, label] = range(period, typeof sp.de === "string" ? sp.de : undefined, typeof sp.ate === "string" ? sp.ate : undefined);
  const supabase = await createClient();

  const rx = sp.rx === "recebido" ? "recebido" : "aberto";
  const [{ data: entries }, { data: pros }, { data: done }, { data: sessEntries }] = await Promise.all([
    supabase.from("financial_entries").select("id, type, recurrence, category, description, amount, due_date, paid_at, professional_id").eq("clinic_id", ctx.clinicId).gte("due_date", from).lte("due_date", to).order("due_date", { ascending: false }),
    supabase.from("professionals").select("id, full_name, specialty, repasse_percent").eq("clinic_id", ctx.clinicId).order("full_name"),
    supabase.from("appointments").select("professional_id, price").eq("clinic_id", ctx.clinicId).eq("status", "realizada").gte("starts_at", `${from}T00:00:00${TZ_OFFSET}`).lte("starts_at", `${to}T23:59:59${TZ_OFFSET}`),
    // Valores das sessões agendadas: em aberto (todas as datas até o fim do período) e recebidos no período.
    supabase
      .from("financial_entries")
      .select("id, amount, due_date, paid_at, payment_method, appointment_id, patients(full_name), professionals(full_name), appointments(starts_at, status)")
      .eq("clinic_id", ctx.clinicId)
      .eq("type", "entrada")
      .not("appointment_id", "is", null)
      .lte("due_date", to)
      .order("due_date"),
  ]);
  const sess = (sessEntries ?? []).map((e) => ({
    ...e,
    patient: (e.patients as unknown as { full_name: string } | null)?.full_name ?? "Paciente",
    pro: (e.professionals as unknown as { full_name: string } | null)?.full_name ?? "",
    when: (e.appointments as unknown as { starts_at: string } | null)?.starts_at ?? null,
  }));
  const openRows = sess.filter((e) => !e.paid_at);
  const paidRows = sess.filter((e) => e.paid_at && e.paid_at >= from);
  const rxRows = rx === "aberto" ? openRows : paidRows;
  const total = (l: { amount: number | string }[]) => l.reduce((a, e) => a + Number(e.amount), 0);

  const list = entries ?? [];
  const sum = (t: string) => list.filter((e) => e.type === t).reduce((s, e) => s + Number(e.amount), 0);
  const inSum = sum("entrada"), outSum = sum("saida"), repSum = sum("repasse");

  // Gráfico: por dia até 31 dias, senão por mês.
  const span = daysBetween(from, to);
  const byMonth = span > 31;
  const keys: string[] = [];
  if (byMonth) {
    for (let d = from.slice(0, 7); d <= to.slice(0, 7); ) {
      keys.push(d);
      const [y, m] = d.split("-").map(Number);
      d = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
    }
  } else {
    for (let i = 0; i <= span; i++) keys.push(addDays(from, i));
  }
  const bucket = (date: string) => (byMonth ? date.slice(0, 7) : date);
  const series = keys.map((k) => {
    const rows = list.filter((e) => bucket(e.due_date) === k);
    const s = (t: string) => rows.filter((e) => e.type === t).reduce((a, e) => a + Number(e.amount), 0);
    return { k, label: byMonth ? fmtDate(`${k}-15`, { month: "short" }) : fmtDate(k, period === "semana" ? { weekday: "short" } : { day: "2-digit" }), in: s("entrada"), out: s("saida"), rep: s("repasse") };
  });
  const max = Math.max(1, ...series.flatMap((s) => [s.in, s.out, s.rep]));

  const cats = Object.entries(
    list.filter((e) => e.type === "saida").reduce<Record<string, { v: number; fixa: boolean }>>((acc, e) => {
      const c = e.category || "Sem categoria";
      acc[c] = { v: (acc[c]?.v ?? 0) + Number(e.amount), fixa: e.recurrence === "fixa" };
      return acc;
    }, {}),
  ).sort((a, b) => b[1].v - a[1].v);

  const repasses = (pros ?? []).map((p) => {
    const sessions = (done ?? []).filter((a) => a.professional_id === p.id);
    const gross = sessions.reduce((s, a) => s + Number(a.price ?? 0), 0);
    const due = Math.round(gross * Number(p.repasse_percent)) / 100;
    const paid = list.filter((e) => e.type === "repasse" && e.professional_id === p.id).reduce((s, e) => s + Number(e.amount), 0);
    return { ...p, sessions: sessions.length, gross, due, pending: Math.max(0, Math.round((due - paid) * 100) / 100) };
  }).filter((r) => r.sessions > 0 || r.pending > 0);

  const tab = (p: Period) => `flex h-9 items-center rounded-full px-3.5 text-[13px] font-semibold ${period === p ? "bg-ink text-white" : "text-body"}`;
  const typeChip: Record<string, string> = { entrada: "bg-royal-soft text-royal-text", saida: "bg-[#EEF0F3] text-body", repasse: "bg-ink text-white" };
  const typeLabel = (e: { type: string; recurrence: string }) => (e.type === "entrada" ? "Entrada" : e.type === "repasse" ? "Repasse" : e.recurrence === "fixa" ? "Saída fixa" : "Saída pontual");

  return (
    <>
      <PageHeader eyebrow={label} title="Financeiro">
        <nav aria-label="Período" className="flex gap-1 rounded-full border border-line bg-white p-1">
          <Link href="/financeiro?p=semana" className={tab("semana")}>Semanal</Link>
          <Link href="/financeiro?p=mes" className={tab("mes")}>Mensal</Link>
          <Link href={`/financeiro?p=periodo&de=${from}&ate=${to}`} className={tab("periodo")}>Personalizado</Link>
        </nav>
        {period === "periodo" && (
          <form className="flex items-center gap-1.5 text-[13px]">
            <input type="hidden" name="p" value="periodo" />
            <input type="date" name="de" defaultValue={from} aria-label="Data inicial" className="input min-h-10" />
            <span>até</span>
            <input type="date" name="ate" defaultValue={to} aria-label="Data final" className="input min-h-10" />
            <button className="btn-ghost min-h-10 px-4">Aplicar</button>
          </form>
        )}
      </PageHeader>

      <section aria-label="Resumo" className="flex flex-wrap gap-4">
        {[["Entradas", inSum, "sessões, convênios e pacotes"], ["Saídas", outSum, "fixas + pontuais"], ["Repasses", repSum, "aos profissionais"]].map(([l, v, n]) => (
          <div key={l as string} className="flex flex-[1_1_200px] flex-col gap-2.5 rounded-3xl bg-white p-5">
            <span className="text-[13px] font-semibold text-muted">{l}</span>
            <span className="text-3xl font-light tracking-tight">{fmtMoney(v as number)}</span>
            <span className="text-xs text-muted">{n}</span>
          </div>
        ))}
        <div className="flex flex-[1_1_200px] flex-col gap-2.5 rounded-3xl bg-ink p-5 text-white">
          <span className="text-[13px] font-semibold text-[#C9CBD1]">Resultado</span>
          <span className="text-3xl font-light tracking-tight">{fmtMoney(inSum - outSum - repSum)}</span>
          <span className="text-xs text-[#C9CBD1]">entradas − saídas − repasses</span>
        </div>
      </section>

      <div className="flex flex-wrap gap-4">
        <section aria-label="Fluxo de caixa" className="card flex min-w-0 flex-[2_1_460px] flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-light">Fluxo de caixa</h2>
            <div className="flex gap-3.5 text-xs text-body">
              <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] bg-royal" />Entradas</span>
              <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] bg-ink" />Saídas</span>
              <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] bg-[#A9C4FF]" />Repasses</span>
            </div>
          </div>
          <div className="flex h-52 items-end gap-1.5 border-b border-line pb-1" role="img" aria-label={`Gráfico de entradas, saídas e repasses: ${label}`}>
            {series.map((s) => (
              <div key={s.k} className="flex h-full flex-1 items-end justify-center gap-0.5" title={`${s.label}: entradas ${fmtMoney(s.in)}, saídas ${fmtMoney(s.out)}, repasses ${fmtMoney(s.rep)}`}>
                <div className="w-[28%] max-w-5 rounded-t-md bg-royal" style={{ height: `${(s.in / max) * 100}%` }} />
                <div className="w-[28%] max-w-5 rounded-t-md bg-ink" style={{ height: `${(s.out / max) * 100}%` }} />
                <div className="w-[28%] max-w-5 rounded-t-md bg-[#A9C4FF]" style={{ height: `${(s.rep / max) * 100}%` }} />
              </div>
            ))}
          </div>
          <div className="-mt-2 flex gap-1.5">
            {series.map((s, i) => (
              <span key={s.k} className="flex-1 text-center text-[11px] text-muted">{series.length > 16 && i % 3 !== 0 ? "" : s.label}</span>
            ))}
          </div>
        </section>

        <section aria-label="Saídas por categoria" className="card flex min-w-0 flex-[1_1_280px] flex-col gap-3.5">
          <h2 className="text-lg font-light">Saídas por categoria</h2>
          {cats.length === 0 && <p className="text-sm text-muted">Nenhuma saída no período.</p>}
          {cats.map(([name, c]) => (
            <div key={name} className="flex flex-col gap-1.5">
              <div className="flex justify-between gap-2 text-[13px]"><span><b>{name}</b> <span className="text-muted">· {c.fixa ? "fixa" : "pontual"}</span></span><span>{fmtMoney(c.v)}</span></div>
              <div className="h-2 overflow-hidden rounded-full bg-[#EEF0F3]"><div className={`h-full rounded-full ${c.fixa ? "bg-ink" : "bg-royal"}`} style={{ width: `${(c.v / Math.max(outSum, 1)) * 100}%` }} /></div>
            </div>
          ))}
        </section>
      </div>

      <section aria-label="Valores das sessões" className="card flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <span className="flex max-w-2xl flex-col gap-1">
            <h2 className="text-lg font-light">Sessões agendadas: em aberto e recebidas</h2>
            <span className="text-xs text-muted">Cada sessão agendada gera um valor em aberto. Quando a secretária confirma o pagamento, a sessão fica confirmada (tag verde) e o valor passa para recebido.</span>
          </span>
          <div role="group" aria-label="Situação" className="flex gap-1 rounded-full border border-line p-1">
            {(["aberto", "recebido"] as const).map((t) => (
              <Link key={t} href={`/financeiro?${new URLSearchParams({ ...(period !== "mes" ? { p: period } : {}), ...(period === "periodo" ? { de: from, ate: to } : {}), rx: t })}`} aria-current={rx === t ? "true" : undefined} className={`flex h-9 items-center rounded-full px-3.5 text-[13px] font-semibold ${rx === t ? "bg-ink text-white" : "text-body"}`}>
                {t === "aberto" ? "Em aberto" : "Recebidos"}
              </Link>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <div className="flex flex-[1_1_200px] flex-col gap-1 rounded-2xl bg-[#FFF1E6] p-4"><span className="text-xs text-[#B54708]">Em aberto</span><span className="text-2xl font-light">{fmtMoney(total(openRows))}</span><span className="text-xs text-body">{openRows.length} {openRows.length === 1 ? "sessão" : "sessões"}</span></div>
          <div className="flex flex-[1_1_200px] flex-col gap-1 rounded-2xl bg-[#DDF5E4] p-4"><span className="text-xs text-[#146C2E]">Recebido no período</span><span className="text-2xl font-light">{fmtMoney(total(paidRows))}</span><span className="text-xs text-body">{paidRows.length} {paidRows.length === 1 ? "sessão" : "sessões"}</span></div>
        </div>
        {rxRows.length === 0 ? (
          <span className="text-sm text-muted">Nada por aqui.</span>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-separate border-spacing-0 text-[13px]">
              <thead>
                <tr className="text-left text-xs text-muted">
                  {["Paciente", "Sessão", "Profissional", "Forma de pagamento", "Valor", rx === "aberto" ? "Ação" : "Recebido em"].map((h) => <th key={h} scope="col" className="border-b border-line px-3 py-3 font-semibold">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {rxRows.map((r) => (
                  <tr key={r.id}>
                    <th scope="row" className="border-b border-[#EEF0F3] px-3 py-2.5 text-left font-semibold">{r.patient}</th>
                    <td className="border-b border-[#EEF0F3] px-3 py-2.5 text-body">{r.when ? `${fmtDate(r.when, { day: "2-digit", month: "2-digit" })} · ${fmtTime(r.when)}` : fmtDate(r.due_date)}</td>
                    <td className="border-b border-[#EEF0F3] px-3 py-2.5 text-body">{r.pro}</td>
                    <td className="border-b border-[#EEF0F3] px-3 py-2.5 text-body">{r.payment_method ?? "—"}</td>
                    <td className="border-b border-[#EEF0F3] px-3 py-2.5">{fmtMoney(r.amount)}</td>
                    <td className="border-b border-[#EEF0F3] px-3 py-2.5">
                      {rx === "aberto" ? (
                        <form action={confirmPayment}>
                          <input type="hidden" name="id" value={r.appointment_id!} />
                          <button className="min-h-10 rounded-full bg-ink px-4 text-xs font-semibold text-white">Confirmar pagamento</button>
                        </form>
                      ) : (
                        <span className="text-xs text-[#146C2E]">{fmtDate(r.paid_at!)}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="flex flex-wrap items-start gap-4">
        <section aria-label="Lançamentos" className="card flex min-w-0 flex-[3_1_540px] flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-light">Lançamentos</h2>
            <form action={copyFixed}><button className="btn-ghost min-h-9 px-4 text-xs">Copiar despesas fixas do mês anterior</button></form>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] border-separate border-spacing-0 text-[13px]">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th scope="col" className="w-[12%] border-b border-line px-3 py-2.5 font-semibold">Data</th>
                  <th scope="col" className="w-[38%] border-b border-line px-3 py-2.5 font-semibold">Descrição</th>
                  <th scope="col" className="w-[16%] border-b border-line px-3 py-2.5 font-semibold">Tipo</th>
                  <th scope="col" className="w-[18%] border-b border-line px-3 py-2.5 text-right font-semibold">Valor</th>
                  <th scope="col" className="w-[16%] border-b border-line px-3 py-2.5 text-right font-semibold">Situação</th>
                </tr>
              </thead>
              <tbody>
                {list.length === 0 && (
                  <tr><td colSpan={5} className="px-3 py-8 text-center text-muted">Nenhum lançamento no período.</td></tr>
                )}
                {list.map((e) => (
                  <tr key={e.id}>
                    <td className="border-b border-[#EEF0F3] px-3 py-3 text-body">{fmtDate(e.due_date, { day: "2-digit", month: "2-digit" })}</td>
                    <td className="border-b border-[#EEF0F3] px-3 py-3">{e.description}{e.category ? <span className="text-muted"> · {e.category}</span> : null}</td>
                    <td className="border-b border-[#EEF0F3] px-3 py-3"><span className={`chip ${typeChip[e.type]}`}>{typeLabel(e)}</span></td>
                    <td className={`border-b border-[#EEF0F3] px-3 py-3 text-right font-bold ${e.type === "entrada" ? "text-royal-text" : ""}`}>{e.type === "entrada" ? "+ " : "− "}{fmtMoney(e.amount)}</td>
                    <td className="border-b border-[#EEF0F3] px-3 py-3 text-right">
                      {e.paid_at ? (
                        <span className="text-xs text-muted">Pago {fmtDate(e.paid_at, { day: "2-digit", month: "2-digit" })}</span>
                      ) : (
                        <span className="flex justify-end gap-1">
                          <form action={markPaid}><input type="hidden" name="id" value={e.id} /><button className="rounded-full border border-line px-2.5 py-1 text-[11px] font-semibold hover:border-ink">{e.type === "entrada" ? "Recebido" : "Pago"}</button></form>
                          <form action={deleteEntry}><input type="hidden" name="id" value={e.id} /><button aria-label="Excluir lançamento" className="rounded-full px-2 py-1 text-[11px] text-muted hover:text-danger">✕</button></form>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="flex min-w-0 flex-[2_1_340px] flex-col gap-4">
          <section aria-label="Repasses aos profissionais" className="card flex flex-col gap-3">
            <h2 className="text-lg font-light">Repasses do período</h2>
            <p className="text-xs text-muted">Calculado sobre as sessões marcadas como realizadas, com o percentual de cada profissional.</p>
            {repasses.length === 0 && <p className="text-sm text-muted">Nenhuma sessão realizada com valor no período.</p>}
            {repasses.map((r) => (
              <div key={r.id} className="flex flex-col gap-2 rounded-2xl bg-subtle p-3.5 text-[13px]">
                <div className="flex justify-between gap-2">
                  <span className="flex flex-col"><b>{r.full_name}</b><span className="text-xs text-muted">{SPECIALTY_LABEL[r.specialty as Specialty]} · {r.sessions} sessões · {Number(r.repasse_percent)}%</span></span>
                  <span className="text-right"><b>{fmtMoney(r.due)}</b><br /><span className="text-xs text-muted">de {fmtMoney(r.gross)}</span></span>
                </div>
                {r.pending > 0 ? (
                  <form action={launchRepasse} className="flex items-center justify-between gap-2">
                    <input type="hidden" name="professional_id" value={r.id} />
                    <input type="hidden" name="name" value={r.full_name} />
                    <input type="hidden" name="period" value={label} />
                    <input type="hidden" name="amount" value={String(r.pending).replace(".", ",")} />
                    <span className="text-xs text-body">A lançar: <b>{fmtMoney(r.pending)}</b></span>
                    <button className="btn-dark min-h-9 px-4 text-xs">Lançar repasse</button>
                  </form>
                ) : (
                  <span className="text-xs text-royal-text">Repasse lançado</span>
                )}
              </div>
            ))}
          </section>

          <form action={addEntry} className="card flex flex-col gap-3" aria-label="Novo lançamento">
            <h2 className="text-lg font-light">Novo lançamento</h2>
            <div className="grid grid-cols-2 gap-3">
              <label className="field">Tipo
                <select name="type" className="input"><option value="entrada">Entrada</option><option value="saida">Saída</option><option value="repasse">Repasse</option></select>
              </label>
              <label className="field">Recorrência
                <select name="recurrence" className="input"><option value="pontual">Pontual</option><option value="fixa">Fixa (mensal)</option></select>
              </label>
            </div>
            <label className="field">Descrição<input name="description" required className="input" placeholder="Ex.: Aluguel, sessão de Beatriz…" /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="field">Valor (R$)<input name="amount" required inputMode="decimal" placeholder="0,00" className="input" /></label>
              <label className="field">Data<input type="date" name="due_date" defaultValue={todayISO()} className="input" /></label>
              <label className="field">Categoria<input name="category" className="input" placeholder="Aluguel, materiais…" /></label>
              <label className="field">Forma de pagamento<input name="payment_method" className="input" placeholder="Pix, cartão…" /></label>
            </div>
            <label className="field">Profissional (para repasses)
              <select name="professional_id" defaultValue="" className="input">
                <option value="">—</option>
                {(pros ?? []).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="paid" className="size-4 accent-royal" />Já foi pago / recebido</label>
            <button className="btn-primary self-start">Lançar</button>
          </form>
        </div>
      </div>
    </>
  );
}
