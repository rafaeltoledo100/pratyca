import Link from "next/link";
import type { Metadata } from "next";
import { can, requireMenu } from "@/lib/clinic";
import { createClient } from "@/lib/supabase/server";
import { addDays, fmtDate, fmtMoney, fmtTime, initials, todayISO, TZ, TZ_OFFSET } from "@/lib/format";
import { weekStart } from "@/lib/alerts";
import { dayHours, hoursSummary, slotsInDay } from "@/lib/hours";
import { PAYMENT_LABEL, SPECIALTY_LABEL, type AppointmentStatus, type OpeningHours, type PaymentMethod, type Specialty } from "@/lib/types";
import { NewSession } from "./new-session";
import { confirmPayment, setStatus } from "./actions";

export const metadata: Metadata = { title: "Agenda" };

type View = "dia" | "semana" | "mes";
const HOUR_PX = 64;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

// Tags: verde = confirmada (após pagamento), amarela = aguardando confirmação.
const TAG: Record<AppointmentStatus, { label: string; cls: string; dot: string }> = {
  confirmada: { label: "Confirmada", cls: "bg-[#DDF5E4] text-[#146C2E]", dot: "#22A04B" },
  agendada: { label: "Aguardando confirmação", cls: "bg-[#FFF4D6] text-[#7A5A00]", dot: "#E0B100" },
  realizada: { label: "Realizada", cls: "bg-ink text-white", dot: "#0E0E10" },
  falta: { label: "Falta", cls: "bg-danger-soft text-danger", dot: "#E5484D" },
  cancelada: { label: "Cancelada", cls: "bg-[#EEF0F3] text-muted line-through", dot: "#C9CBD1" },
};

function minutesInDay(iso: string) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso));
  return Number(parts.find((p) => p.type === "hour")?.value) * 60 + Number(parts.find((p) => p.type === "minute")?.value);
}
const localDay = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(iso));
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export default async function AgendaPage({ searchParams }: PageProps<"/agenda">) {
  const ctx = await requireMenu("agenda");
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const view: View = str("v") === "semana" || str("v") === "mes" ? (str("v") as View) : "dia";
  const day = ISO.test(str("d") ?? "") ? str("d")! : ISO.test(str("dia") ?? "") ? str("dia")! : todayISO();
  const by = str("by") === "sala" ? "sala" : "prof";
  const proFilter = str("pro") ?? "todos";
  const selId = str("sel");
  const showNew = str("novo") === "1";
  const aviso = str("aviso");
  const supabase = await createClient();

  let from = day, to = day;
  if (view === "semana") {
    from = weekStart(day);
    to = addDays(from, 6);
  } else if (view === "mes") {
    from = `${day.slice(0, 7)}-01`;
    const [y, m] = day.split("-").map(Number);
    to = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  }

  const [{ data: clinic }, { data: appts }, { data: pros }, { data: rooms }, { data: patients }, pendQ] = await Promise.all([
    supabase.from("clinics").select("business_hours, session_minutes").eq("id", ctx.clinicId).maybeSingle(),
    supabase
      .from("appointments")
      .select("id, starts_at, ends_at, status, professional_id, room_id, modality, price, payment_method, installments, first_due_date, paid_at, series_id, patients(id, full_name)")
      .eq("clinic_id", ctx.clinicId)
      .gte("starts_at", `${from}T00:00:00${TZ_OFFSET}`)
      .lte("starts_at", `${to}T23:59:59${TZ_OFFSET}`)
      .order("starts_at"),
    supabase.from("professionals").select("id, full_name, specialty, color").eq("clinic_id", ctx.clinicId).eq("active", true).order("full_name"),
    supabase.from("rooms").select("id, name, description").eq("clinic_id", ctx.clinicId).eq("active", true).order("name"),
    supabase.from("patients").select("id, full_name").eq("clinic_id", ctx.clinicId).eq("active", true).order("full_name").limit(1000),
    supabase
      .from("appointments")
      .select("id", { count: "exact", head: true })
      .eq("clinic_id", ctx.clinicId)
      .eq("status", "agendada")
      .gte("starts_at", `${addDays(todayISO(), 1)}T00:00:00${TZ_OFFSET}`)
      .lte("starts_at", `${addDays(todayISO(), 1)}T23:59:59${TZ_OFFSET}`),
  ]);

  const hours = (clinic?.business_hours ?? {}) as OpeningHours;
  const isPro = ctx.role === "profissional";
  const allPros = (pros ?? []).filter((p) => !isPro || ctx.professionalIds.includes(p.id));
  const proById = new Map((pros ?? []).map((p) => [p.id, p]));
  const roomById = new Map((rooms ?? []).map((r) => [r.id, r]));
  const all = appts ?? [];
  const list = all.filter((a) => proFilter === "todos" || a.professional_id === proFilter);
  const sel = selId ? all.find((a) => a.id === selId) : undefined;

  const q = (o: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const cur: Record<string, string | undefined> = { v: view, d: day, by, pro: proFilter, ...o };
    for (const [k, v] of Object.entries(cur)) if (v && !(k === "v" && v === "dia") && !(k === "by" && v === "prof") && !(k === "pro" && v === "todos")) p.set(k, v);
    return `/agenda?${p.toString()}`;
  };
  const step = view === "dia" ? 1 : view === "semana" ? 7 : 0;
  const shiftMonth = (n: number) => {
    const [y, m] = day.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10);
  };
  const prev = view === "mes" ? shiftMonth(-1) : addDays(day, -step);
  const next = view === "mes" ? shiftMonth(1) : addDays(day, step);
  const title =
    view === "dia"
      ? cap(fmtDate(day, { weekday: "long", day: "numeric", month: "long" }))
      : view === "semana"
        ? `${fmtDate(from, { day: "numeric", month: "short" })} – ${fmtDate(to, { day: "numeric", month: "short", year: "numeric" })}`
        : cap(fmtDate(from, { month: "long", year: "numeric" }));

  // Linhas de hora: do menor horário de abertura ao maior fechamento da semana.
  const opens = Object.values(hours).filter(Boolean) as [string, string][];
  const firstH = opens.length ? Math.min(...opens.map((h) => Number(h[0].slice(0, 2)))) : 8;
  const lastH = opens.length ? Math.max(...opens.map((h) => Math.ceil(Number(h[1].slice(0, 2)) + Number(h[1].slice(3)) / 60))) : 18;
  const hourRows = Array.from({ length: Math.max(1, lastH - firstH) }, (_, i) => firstH + i);

  const color = (proId: string) => proById.get(proId)?.color ?? "#1F5BFF";
  const where = (a: (typeof all)[number]) => (a.modality === "online" ? "Online" : (a.room_id && roomById.get(a.room_id)?.name) || "Sem sala");
  const patientName = (a: (typeof all)[number]) => (a.patients as unknown as { full_name: string } | null)?.full_name ?? "Paciente";

  const columns =
    by === "sala"
      ? [...(rooms ?? []).map((r) => ({ id: r.id, name: r.name, sub: r.description ?? "Sala" })), { id: "online", name: "Online", sub: "Sessões remotas" }]
      : (proFilter === "todos" ? allPros : allPros.filter((p) => p.id === proFilter)).map((p) => ({ id: p.id, name: p.full_name, sub: SPECIALTY_LABEL[p.specialty as Specialty] }));
  const inCol = (a: (typeof all)[number], col: string) => (by === "sala" ? (a.modality === "online" ? "online" : a.room_id) === col : a.professional_id === col);

  const counts = (Object.keys(TAG) as AppointmentStatus[]).map((s) => ({ s, n: list.filter((a) => a.status === s).length })).filter((c) => c.n > 0 || c.s === "confirmada" || c.s === "agendada");
  const dh = dayHours(hours, day);
  const tab = (on: boolean) => `flex min-h-10 items-center rounded-full px-4 text-[13px] font-semibold ${on ? "bg-ink text-white" : "text-body hover:bg-surface"}`;

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-[13px] text-muted">Agenda › {view === "dia" ? "Dia" : view === "semana" ? "Semana" : "Mês"}</span>
          <div className="flex items-center gap-2">
            <Link href={q({ d: prev, sel: undefined })} aria-label="Período anterior" className="flex size-11 items-center justify-center rounded-full border border-line bg-white text-lg">‹</Link>
            <h1 className="min-w-0 text-3xl font-light tracking-tight">{title}</h1>
            <Link href={q({ d: next, sel: undefined })} aria-label="Próximo período" className="flex size-11 items-center justify-center rounded-full border border-line bg-white text-lg">›</Link>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link href={q({ d: todayISO(), sel: undefined })} className="btn-ghost">Hoje</Link>
          <Link href={q({ novo: "1" })} scroll={false} className="btn-primary">+ Agendar sessão</Link>
        </div>
      </header>

      {aviso && (
        <p role="status" className="rounded-2xl bg-[#DDF5E4] px-4 py-3 text-sm text-[#146C2E]">
          {aviso === "1" ? "Sessão agendada" : `${aviso} sessões agendadas`}. O valor ficou em aberto no Financeiro até o pagamento ser confirmado.
        </p>
      )}

      <div className="flex flex-wrap items-start gap-4">
        <section aria-label="Agenda" className="card flex min-w-0 flex-[3_1_620px] flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-bold tracking-widest text-muted">PERÍODO</span>
            <div role="group" aria-label="Período" className="flex gap-1 rounded-full border border-line p-1">
              {(["dia", "semana", "mes"] as View[]).map((v) => (
                <Link key={v} href={q({ v, sel: undefined })} aria-current={view === v ? "true" : undefined} className={tab(view === v)}>
                  {v === "dia" ? "Dia" : v === "semana" ? "Semana" : "Mês"}
                </Link>
              ))}
            </div>
            {view === "dia" && (
              <div role="group" aria-label="Colunas" className="flex gap-1 rounded-full border border-line p-1">
                <Link href={q({ by: "prof" })} className={tab(by === "prof")}>Por profissional</Link>
                <Link href={q({ by: "sala" })} className={tab(by === "sala")}>Por sala</Link>
              </div>
            )}
          </div>

          {!isPro && (
            <div className="flex items-center gap-3">
              <span className="text-xs font-bold tracking-widest text-muted">PROFISSIONAL</span>
              <div role="group" aria-label="Filtrar por profissional" className="flex min-w-0 flex-1 gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]">
                <Link href={q({ pro: "todos" })} aria-current={proFilter === "todos" ? "true" : undefined} className={`flex min-h-11 shrink-0 items-center rounded-2xl px-4 text-[13px] font-semibold ${proFilter === "todos" ? "bg-ink text-white" : "bg-surface text-body"}`}>
                  Todos
                </Link>
                {allPros.map((p) => {
                  const on = proFilter === p.id;
                  return (
                    <Link key={p.id} href={q({ pro: p.id })} aria-current={on ? "true" : undefined} className={`flex min-h-11 shrink-0 items-center gap-2 rounded-2xl py-1.5 pl-1.5 pr-4 ${on ? "bg-ink text-white" : "bg-surface text-ink"}`}>
                      <span className="flex size-8 items-center justify-center rounded-full text-xs font-bold text-white" style={{ background: p.color }} aria-hidden="true">{initials(p.full_name)}</span>
                      <span className="flex flex-col leading-tight">
                        <span className="text-[13px] font-semibold">{p.full_name}</span>
                        <span className={`text-xs ${on ? "text-[#C9CBD1]" : "text-muted"}`}>{SPECIALTY_LABEL[p.specialty as Specialty]}</span>
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {view === "dia" && (
            <div className="overflow-x-auto">
              {columns.length === 0 ? (
                <p className="p-8 text-center text-sm text-muted">
                  Cadastre {by === "sala" ? "as salas em Configurações" : "os profissionais em Equipe"} para montar a agenda.
                </p>
              ) : !dh ? (
                <p className="rounded-2xl bg-subtle p-8 text-center text-sm text-muted">Clínica fechada neste dia. Nenhum horário fica disponível para agendamento.</p>
              ) : (
                <div className="grid min-w-[560px] gap-x-2.5" style={{ gridTemplateColumns: `56px repeat(${columns.length}, minmax(140px, 1fr))` }}>
                  <span />
                  {columns.map((c) => (
                    <div key={c.id} className="flex h-14 items-center gap-2.5 px-1">
                      {by === "prof" && <span className="flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white" style={{ background: color(c.id) }} aria-hidden="true">{initials(c.name)}</span>}
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate text-[13px] font-semibold">{c.name}</span>
                        <span className="truncate text-xs text-muted">{c.sub}</span>
                      </span>
                    </div>
                  ))}
                  <div className="relative" style={{ height: hourRows.length * HOUR_PX }}>
                    {hourRows.map((h, i) => (
                      <span key={h} className="absolute text-xs text-muted" style={{ top: i * HOUR_PX + 2 }}>{String(h).padStart(2, "0")}:00</span>
                    ))}
                  </div>
                  {columns.map((c) => {
                    const openMin = Number(dh[0].slice(0, 2)) * 60 + Number(dh[0].slice(3));
                    const closeMin = Number(dh[1].slice(0, 2)) * 60 + Number(dh[1].slice(3));
                    const total = hourRows.length * 60;
                    return (
                      <div key={c.id} className="relative" style={{ height: hourRows.length * HOUR_PX, backgroundImage: `repeating-linear-gradient(to bottom, #E6E8EC 0 1px, transparent 1px ${HOUR_PX}px)` }}>
                        {/* Fora do horário de funcionamento: hachurado */}
                        {openMin > firstH * 60 && <span aria-hidden="true" className="closed-hatch absolute inset-x-0 top-0 rounded-xl" style={{ height: ((openMin - firstH * 60) / 60) * HOUR_PX }} />}
                        {closeMin < firstH * 60 + total && <span aria-hidden="true" className="closed-hatch absolute inset-x-0 bottom-0 rounded-xl" style={{ height: ((firstH * 60 + total - closeMin) / 60) * HOUR_PX }} />}
                        {list
                          .filter((a) => inCol(a, c.id))
                          .map((a) => {
                            const top = ((minutesInDay(a.starts_at) - firstH * 60) / 60) * HOUR_PX;
                            const h = Math.max(((minutesInDay(a.ends_at) - minutesInDay(a.starts_at)) / 60) * HOUR_PX - 6, 40);
                            const tg = TAG[a.status as AppointmentStatus];
                            const on = a.id === selId;
                            return (
                              <Link
                                key={a.id}
                                href={q({ sel: a.id })}
                                scroll={false}
                                aria-label={`${patientName(a)}, ${fmtTime(a.starts_at)}, ${tg.label}`}
                                className={`absolute inset-x-0 flex flex-col gap-0.5 overflow-hidden rounded-2xl px-2.5 py-2 text-white ${on ? "ring-2 ring-ink ring-offset-2" : ""} ${a.status === "cancelada" ? "opacity-50" : ""}`}
                                style={{ top: top + 3, height: h, background: color(a.professional_id) }}
                              >
                                <span className="truncate text-xs font-semibold">{patientName(a)}</span>
                                <span className="truncate text-xs opacity-90">{fmtTime(a.starts_at)} · {by === "sala" ? proById.get(a.professional_id)?.full_name : where(a)}</span>
                                {h > 60 && <span className={`mt-auto self-start rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${tg.cls}`}>{tg.label}</span>}
                              </Link>
                            );
                          })}
                      </div>
                    );
                  })}
                </div>
              )}
              {dh && list.length === 0 && columns.length > 0 && <p className="pt-3 text-center text-sm text-muted">Nenhuma sessão neste dia para o filtro escolhido.</p>}
            </div>
          )}

          {view === "semana" && (
            <div className="overflow-x-auto">
              <div className="grid min-w-[720px] gap-1" style={{ gridTemplateColumns: "48px repeat(7, minmax(90px, 1fr))" }}>
                <span />
                {Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((d) => (
                  <Link key={d} href={q({ v: "dia", d })} className={`flex flex-col items-center rounded-xl py-1.5 ${d === todayISO() ? "bg-ink text-white" : "hover:bg-surface"}`}>
                    <span className="text-xs uppercase opacity-70">{fmtDate(d, { weekday: "short" }).replace(".", "")}</span>
                    <span className="text-lg font-light">{Number(d.slice(8))}</span>
                  </Link>
                ))}
                {hourRows.map((h) => (
                  <div key={h} className="contents">
                    <span className="pt-1 text-xs text-muted">{String(h).padStart(2, "0")}:00</span>
                    {Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((d) => {
                      const slot = `${String(h).padStart(2, "0")}:00`;
                      const open = slotsInDay(hours, d, 60, 1).includes(slot);
                      const items = list.filter((a) => localDay(a.starts_at) === d && Math.floor(minutesInDay(a.starts_at) / 60) === h);
                      return (
                        <div key={d} className={`flex min-h-12 flex-col gap-1 rounded-lg border border-line/60 p-1 ${open ? "" : "closed-hatch"}`}>
                          {items.map((a) => (
                            <Link key={a.id} href={q({ sel: a.id })} scroll={false} title={`${patientName(a)} · ${fmtTime(a.starts_at)} · ${TAG[a.status as AppointmentStatus].label}`} className={`flex items-center gap-1 truncate rounded-md px-1.5 py-1 text-xs text-white ${a.status === "cancelada" ? "opacity-50" : ""}`} style={{ background: color(a.professional_id) }}>
                              <span className="size-1.5 shrink-0 rounded-full" style={{ background: TAG[a.status as AppointmentStatus].dot }} aria-hidden="true" />
                              <b className="font-semibold">{initials(proById.get(a.professional_id)?.full_name ?? "")}</b>
                              <span className="truncate">{patientName(a)}</span>
                            </Link>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          )}

          {view === "mes" && (
            <div className="grid grid-cols-7 gap-1.5">
              {["seg", "ter", "qua", "qui", "sex", "sáb", "dom"].map((d) => (
                <span key={d} className="py-1 text-center text-xs font-semibold uppercase text-muted">{d}</span>
              ))}
              {(() => {
                const lead = (new Date(`${from}T12:00:00Z`).getUTCDay() + 6) % 7;
                const n = Number(to.slice(8));
                const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: n }, (_, i) => addDays(from, i))];
                return cells.map((d, i) => {
                  if (!d) return <span key={`x${i}`} />;
                  const items = list.filter((a) => localDay(a.starts_at) === d && a.status !== "cancelada");
                  const shut = !dayHours(hours, d);
                  return (
                    <Link key={d} href={q({ v: "dia", d })} className={`flex min-h-20 flex-col gap-1 rounded-xl p-2 ${shut ? "closed-hatch text-muted" : d === todayISO() ? "bg-ink text-white" : "bg-subtle hover:bg-surface"}`}>
                      <span className="text-sm">{Number(d.slice(8))}</span>
                      {shut && <span className="text-xs">Fechado</span>}
                      {items.length > 0 && (
                        <>
                          <span className="text-xs font-semibold">{items.length} {items.length === 1 ? "sessão" : "sessões"}</span>
                          <span className="flex flex-wrap gap-0.5">
                            {items.slice(0, 12).map((a) => (
                              <span key={a.id} title={proById.get(a.professional_id)?.full_name} className="size-2 rounded-full" style={{ background: color(a.professional_id) }} />
                            ))}
                          </span>
                        </>
                      )}
                    </Link>
                  );
                });
              })()}
            </div>
          )}

          <div aria-label="Legenda" className="flex flex-col gap-2.5 border-t border-line pt-4 text-[13px]">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-bold tracking-widest text-muted">FUNCIONAMENTO</span>
              <span className="flex items-center gap-1.5 text-body"><span className="closed-hatch size-3 rounded" />{hoursSummary(hours)} · fora desse horário fica fechado</span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-bold tracking-widest text-muted">TAGS</span>
              {counts.map((c) => (
                <span key={c.s} className="flex items-center gap-1.5 text-body">
                  <span className="size-2.5 rounded-full" style={{ background: TAG[c.s].dot }} />
                  {TAG[c.s].label} <b className="font-semibold text-ink">{c.n}</b>
                </span>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-bold tracking-widest text-muted">PROFISSIONAIS</span>
              {allPros.map((p) => (
                <span key={p.id} className="flex items-center gap-1.5 text-body"><span className="size-2.5 rounded-full" style={{ background: p.color }} />{p.full_name}</span>
              ))}
              {can(ctx, "equipe") && <Link href="/equipe" className="font-semibold text-royal-text">Mudar cores em Equipe ›</Link>}
            </div>
          </div>
        </section>

        <aside className="flex min-w-0 flex-[1_1_300px] flex-col gap-4">
          {sel && (
            <section aria-label="Sessão selecionada" className="card flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <span className="flex flex-col gap-0.5">
                  <b className="text-base font-semibold">{patientName(sel)}</b>
                  <span className="text-[13px] text-body">{fmtDate(sel.starts_at, { weekday: "short", day: "2-digit", month: "2-digit" })} · {fmtTime(sel.starts_at)}–{fmtTime(sel.ends_at)} · {where(sel)}</span>
                  <span className="text-[13px] text-muted">{proById.get(sel.professional_id)?.full_name}</span>
                </span>
                <Link href={q({ sel: undefined })} scroll={false} aria-label="Fechar" className="flex size-11 items-center justify-center rounded-full hover:bg-surface">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12" /></svg>
                </Link>
              </div>
              <span className={`self-start rounded-full px-3 py-1.5 text-xs font-semibold ${TAG[sel.status as AppointmentStatus].cls}`}>{TAG[sel.status as AppointmentStatus].label}</span>
              <span className="text-xs text-muted">A sessão só fica confirmada (tag verde) depois que o pagamento é confirmado.</span>
              {sel.price != null && (
                <div className="flex flex-col gap-1.5 rounded-2xl bg-subtle p-3">
                  <span className={`text-[13px] font-semibold ${sel.paid_at ? "text-[#146C2E]" : "text-[#B54708]"}`}>{sel.paid_at ? "Pagamento confirmado" : "Pagamento em aberto"}</span>
                  <span className="text-xs text-body">
                    {fmtMoney(sel.price)}
                    {sel.payment_method ? ` · ${PAYMENT_LABEL[sel.payment_method as PaymentMethod]}${sel.payment_method !== "pix" && (sel.installments ?? 1) > 1 ? ` · ${sel.installments}x` : ""}` : ""}
                    {sel.first_due_date ? ` · 1ª parcela ${fmtDate(sel.first_due_date)}` : ""}
                  </span>
                  {!sel.paid_at && !isPro && sel.status !== "cancelada" && (
                    <form action={confirmPayment}>
                      <input type="hidden" name="id" value={sel.id} />
                      <button className="btn-dark mt-1 w-full">Confirmar pagamento recebido</button>
                    </form>
                  )}
                </div>
              )}
              <form action={setStatus} className="flex flex-wrap gap-1.5">
                <input type="hidden" name="id" value={sel.id} />
                {(["realizada", "falta", "cancelada", "agendada"] as AppointmentStatus[]).map((s) => (
                  <button key={s} name="status" value={s} disabled={sel.status === s} className="min-h-10 rounded-full border border-line bg-white px-3 text-xs font-semibold text-body hover:border-ink disabled:opacity-40">
                    {s === "realizada" ? "Realizada" : s === "falta" ? "Falta" : s === "cancelada" ? "Cancelar" : "Voltar p/ aguardando"}
                  </button>
                ))}
              </form>
              {can(ctx, "prontuario") && <Link href={`/prontuario?sessao=${sel.id}`} className="btn-ghost">Abrir prontuário</Link>}
            </section>
          )}

          <section className="flex flex-col gap-1.5 rounded-3xl bg-ink p-5 text-white">
            <span className="text-[13px] text-[#C9CBD1]">{view === "dia" ? "Sessões no dia" : view === "semana" ? "Sessões na semana" : "Sessões no mês"}</span>
            <span className="text-3xl font-light">{list.filter((a) => a.status !== "cancelada").length}</span>
            <span className="text-xs text-[#C9CBD1]">
              {list.filter((a) => a.status === "confirmada").length} confirmadas · {list.filter((a) => a.status === "agendada").length} aguardando
            </span>
          </section>

          <section className="card flex flex-col gap-2">
            <h2 className="text-base font-semibold">Confirmações pendentes</h2>
            <span className="text-[13px] text-body">
              {pendQ.count
                ? `${pendQ.count} ${pendQ.count === 1 ? "sessão de amanhã ainda aguarda" : "sessões de amanhã ainda aguardam"} confirmação.`
                : "Nenhuma sessão de amanhã aguardando confirmação."}
            </span>
            {!!pendQ.count && <Link href={q({ v: "dia", d: addDays(todayISO(), 1), sel: undefined })} className="btn-ghost self-start">Ver amanhã</Link>}
          </section>
        </aside>
      </div>

      {showNew && (
        <NewSession
          patients={(patients ?? []).map((p) => ({ id: p.id, label: p.full_name }))}
          professionals={allPros.map((p) => ({ id: p.id, label: `${p.full_name} · ${SPECIALTY_LABEL[p.specialty as Specialty]}` }))}
          rooms={(rooms ?? []).map((r) => ({ id: r.id, label: r.name }))}
          hours={hours}
          defaultDate={day}
          defaultPro={proFilter !== "todos" ? proFilter : isPro ? ctx.professionalIds[0] : undefined}
          defaultPatient={str("paciente")}
          sessionMinutes={clinic?.session_minutes ?? 50}
          closeHref={q({ novo: undefined })}
        />
      )}
    </>
  );
}
