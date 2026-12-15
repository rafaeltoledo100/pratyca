import Link from "next/link";
import { StatusChip } from "@/components/page-header";
import { can, getClinicContext, isProfessional } from "@/lib/clinic";
import { createClient } from "@/lib/supabase/server";
import { addDays, fmtLongDate, fmtMoney, fmtTime, todayISO, TZ_OFFSET } from "@/lib/format";
import { weekStart } from "@/lib/alerts";
import { slotsInDay } from "@/lib/hours";
import { MENU_LABEL, SPECIALTY_LABEL, type Menu, type OpeningHours, type Specialty } from "@/lib/types";

export default async function DashboardPage({ searchParams }: PageProps<"/">) {
  const ctx = await getClinicContext();
  const sp = await searchParams;
  const blocked = typeof sp.bloqueado === "string" && sp.bloqueado in MENU_LABEL ? (sp.bloqueado as Menu) : null;
  const supabase = await createClient();
  const today = todayISO();
  const tomorrow = addDays(today, 1);
  const monthStart = `${today.slice(0, 7)}-01`;
  const prevMonthStart = (() => {
    const [y, m] = today.split("-").map(Number);
    return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 10);
  })();
  const prevMonthSameDay = addDays(prevMonthStart, Number(today.slice(8)) - 1);
  const wStart = weekStart(today);
  const wEnd = addDays(wStart, 6);
  const nowMs = new Date().getTime();
  const isPro = isProfessional(ctx);
  const canFin = can(ctx, "financeiro");
  const day = (d: string, end = false) => `${d}T${end ? "23:59:59" : "00:00:00"}${TZ_OFFSET}`;

  // As políticas do banco já limitam o profissional às próprias sessões e pacientes.
  const [clinicQ, prosQ, roomsQ, todayQ, weekQ, last30Q, patientsQ, newPatientsQ, tomorrowQ, finQ, prevFinQ, myRecordsQ] = await Promise.all([
    supabase.from("clinics").select("name, tagline, unit_name, business_hours").eq("id", ctx.clinicId).maybeSingle(),
    supabase.from("professionals").select("id, specialty, repasse_percent").eq("clinic_id", ctx.clinicId).eq("active", true),
    supabase.from("rooms").select("id", { count: "exact", head: true }).eq("clinic_id", ctx.clinicId).eq("active", true),
    supabase
      .from("appointments")
      .select("id, starts_at, ends_at, status, patients(id, full_name), professionals(full_name, specialty), rooms(name), modality")
      .eq("clinic_id", ctx.clinicId)
      .gte("starts_at", day(today))
      .lte("starts_at", day(today, true))
      .order("starts_at"),
    supabase.from("appointments").select("id, status, professional_id, price, starts_at").eq("clinic_id", ctx.clinicId).gte("starts_at", day(wStart)).lte("starts_at", day(wEnd, true)),
    supabase.from("appointments").select("status").eq("clinic_id", ctx.clinicId).gte("starts_at", day(addDays(today, -30))).lte("starts_at", day(today, true)),
    supabase.from("patients").select("id", { count: "exact", head: true }).eq("clinic_id", ctx.clinicId).eq("active", true),
    supabase.from("patients").select("id", { count: "exact", head: true }).eq("clinic_id", ctx.clinicId).gte("created_at", day(monthStart)),
    supabase.from("appointments").select("id", { count: "exact", head: true }).eq("clinic_id", ctx.clinicId).eq("status", "agendada").gte("starts_at", day(tomorrow)).lte("starts_at", day(tomorrow, true)),
    canFin ? supabase.from("financial_entries").select("type, amount, due_date, paid_at").eq("clinic_id", ctx.clinicId).gte("due_date", monthStart).lte("due_date", today) : null,
    canFin ? supabase.from("financial_entries").select("amount").eq("clinic_id", ctx.clinicId).eq("type", "entrada").gte("due_date", prevMonthStart).lte("due_date", prevMonthSameDay) : null,
    isPro ? supabase.from("clinical_records").select("appointment_id").eq("clinic_id", ctx.clinicId).not("appointment_id", "is", null).gte("created_at", day(wStart)) : null,
  ]);

  const clinic = clinicQ.data;
  const pros = prosQ.data ?? [];
  const sessions = todayQ.data ?? [];
  const week = weekQ.data ?? [];
  const last30 = (last30Q.data ?? []).filter((a) => a.status !== "cancelada");
  const faltas = last30.filter((a) => a.status === "falta").length;
  const faltaRate = last30.length ? `${((faltas / last30.length) * 100).toFixed(1).replace(".", ",")}%` : "—";
  const count = (s: string) => sessions.filter((a) => a.status === s).length;

  const entries = finQ?.data ?? [];
  const revenue = entries.filter((e) => e.type === "entrada").reduce((s, e) => s + Number(e.amount), 0);
  const prevRevenue = (prevFinQ?.data ?? []).reduce((s, e) => s + Number(e.amount), 0);
  const growth = prevRevenue > 0 ? ((revenue - prevRevenue) / prevRevenue) * 100 : null;

  const firstName = ctx.userName.split(" ").slice(0, /^Dra?\./.test(ctx.userName) ? 2 : 1).join(" ");
  const hour = Number(new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "numeric", hour12: false }).format(new Date()));
  const hello = `${hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite"}, ${firstName}`;

  type Kpi = { label: string; value: string; sub: string; dark?: boolean };
  let kpis: Kpi[];
  if (isPro) {
    const done = new Set((myRecordsQ?.data ?? []).map((r) => r.appointment_id));
    const toFill = week.filter((a) => (a.status === "realizada" || a.status === "confirmada") && Date.parse(a.starts_at) <= nowMs && !done.has(a.id)).length;
    const c = count("confirmada") + count("realizada");
    kpis = [
      { label: "Suas sessões hoje", value: String(sessions.length), sub: `${c} ${c === 1 ? "confirmada" : "confirmadas"} · ${count("agendada")} aguardando` },
      { label: "Sessões na semana", value: String(week.filter((a) => a.status !== "cancelada").length), sub: `${toFill} ${toFill === 1 ? "prontuário" : "prontuários"} a preencher` },
      { label: "Seus pacientes", value: String(patientsQ.count ?? 0), sub: "na sua carteira" },
      { label: "Sua taxa de faltas", value: faltaRate, sub: "últimos 30 dias", dark: true },
    ];
  } else {
    kpis = [
      { label: "Sessões hoje", value: String(sessions.length), sub: `${count("confirmada")} confirmadas · ${count("agendada")} aguardando · ${count("falta")} faltas` },
      canFin
        ? {
            label: "Receita do mês",
            value: fmtMoney(revenue),
            sub: growth === null ? "lançada no financeiro" : `${growth >= 0 ? "+" : "−"}${Math.abs(growth).toFixed(1).replace(".", ",")}% vs. mês anterior`,
          }
        : { label: "Confirmações pendentes", value: String(tomorrowQ.count ?? 0), sub: "para amanhã · enviar lembretes" },
      { label: "Pacientes ativos", value: String(patientsQ.count ?? 0), sub: `${newPatientsQ.count ?? 0} novos este mês` },
      { label: "Taxa de faltas", value: faltaRate, sub: "últimos 30 dias", dark: true },
    ];
  }

  // Ocupação da semana: sessões não canceladas / horários disponíveis (horário de funcionamento × profissionais).
  const hours = (clinic?.business_hours ?? {}) as OpeningHours;
  const slotsPerPro = Array.from({ length: 7 }, (_, i) => slotsInDay(hours, addDays(wStart, i)).length).reduce((a, b) => a + b, 0);
  const proSpec = new Map(pros.map((p) => [p.id, p.specialty as Specialty]));
  const specs = (Object.keys(SPECIALTY_LABEL) as Specialty[])
    .map((s) => {
      const nPros = isPro ? ctx.professionalIds.filter((id) => proSpec.get(id) === s).length : pros.filter((p) => p.specialty === s).length;
      const used = week.filter((a) => a.status !== "cancelada" && proSpec.get(a.professional_id) === s).length;
      const avail = nPros * slotsPerPro;
      return { name: SPECIALTY_LABEL[s], pct: avail ? Math.min(100, Math.round((used / avail) * 100)) : 0, show: nPros > 0 };
    })
    .filter((s) => s.show);

  // Repasses do mês: sessões realizadas × % de cada profissional, menos o que já foi pago.
  let repasse = { total: 0, pros: 0 };
  if (canFin) {
    const { data: doneMonth } = await supabase
      .from("appointments")
      .select("professional_id, price")
      .eq("clinic_id", ctx.clinicId)
      .eq("status", "realizada")
      .gte("starts_at", day(monthStart))
      .lte("starts_at", day(today, true));
    const { data: paidRep } = await supabase.from("financial_entries").select("amount").eq("clinic_id", ctx.clinicId).eq("type", "repasse").gte("due_date", monthStart);
    const pct = new Map(pros.map((p) => [p.id, Number(p.repasse_percent)]));
    const byPro = new Map<string, number>();
    for (const a of doneMonth ?? []) byPro.set(a.professional_id, (byPro.get(a.professional_id) ?? 0) + (Number(a.price ?? 0) * (pct.get(a.professional_id) ?? 0)) / 100);
    const paid = (paidRep ?? []).reduce((s, e) => s + Number(e.amount), 0);
    repasse = { total: Math.max(0, [...byPro.values()].reduce((a, b) => a + b, 0) - paid), pros: byPro.size };
  }

  // Receitas x despesas acumuladas no mês, dia a dia até hoje.
  const nDays = Number(today.slice(8));
  const daily = (t: string) => Array.from({ length: nDays }, (_, i) => entries.filter((e) => e.type === t && e.due_date === addDays(monthStart, i)).reduce((s, e) => s + Number(e.amount), 0));
  const acc = (arr: number[]) => arr.reduce<number[]>((o, v, i) => (o.push((o[i - 1] ?? 0) + v), o), []);
  const cin = acc(daily("entrada"));
  const cout = acc(daily("saida").map((v, i) => v + daily("repasse")[i]));

  const prontuarioHref = can(ctx, "prontuario") ? "/prontuario" : "/agenda";

  return (
    <>
      {blocked && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#F5C2C0] bg-danger-soft p-5">
          <div className="flex flex-col gap-1">
            <span className="text-base font-bold text-danger">Acesso restrito</span>
            <span className="text-sm text-body">
              O seu perfil não tem permissão para abrir {MENU_LABEL[blocked]}. Peça a um administrador para liberar este menu em Configurações › Equipe e acessos.
            </span>
          </div>
          <Link href="/" className="btn-ghost">Fechar aviso</Link>
        </div>
      )}

      <section aria-label="Clínica" className="relative flex flex-wrap items-center justify-between gap-4 overflow-hidden rounded-3xl bg-ink p-6 text-white">
        <div aria-hidden="true" className="absolute -right-16 -top-24 size-72 rounded-full bg-royal/40 blur-2xl" />
        <div className="relative flex flex-col gap-1">
          {clinic?.tagline && <span className="text-xs font-semibold tracking-[0.14em] text-[#C9CBD1]">{clinic.tagline.toUpperCase()}</span>}
          <span className="text-2xl font-light tracking-tight">{clinic?.name ?? ctx.clinicName}</span>
          <span className="text-[13px] text-[#C9CBD1]">
            {[clinic?.unit_name, `${pros.length} ${pros.length === 1 ? "profissional" : "profissionais"}`, `${roomsQ.count ?? 0} ${roomsQ.count === 1 ? "sala" : "salas"}`].filter(Boolean).join(" · ")}
          </span>
        </div>
        {can(ctx, "config") && (
          <Link href="/configuracoes" className="btn relative border border-white/30 text-white hover:bg-white/10">Dados da clínica</Link>
        )}
      </section>

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-[13px] text-muted">{fmtLongDate(today)}</span>
          <h1 className="text-3xl font-light tracking-tight">{hello}</h1>
          <span className="text-[13px] text-body">
            {isPro
              ? "Profissional · você vê só a sua agenda e os seus pacientes"
              : `${ctx.role === "admin" ? "Administrador" : ctx.role === "recepcao" ? "Recepção" : "Financeiro"} · ${canFin ? "visão completa da clínica" : "visão da clínica sem dados financeiros"}`}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {can(ctx, "pacientes") && (
            <form action="/pacientes" className="flex min-h-11 items-center gap-2 rounded-full border border-line bg-white px-4">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" />
              </svg>
              <input type="search" name="q" aria-label="Buscar paciente" placeholder="Buscar paciente…" className="w-44 bg-transparent text-sm outline-none" />
            </form>
          )}
          {can(ctx, "agenda") && (
            <Link href="/agenda?novo=1" className="btn-primary">+ Nova sessão</Link>
          )}
        </div>
      </header>

      <section aria-label="Indicadores do dia" className="flex flex-wrap gap-4">
        {kpis.map((k) => (
          <div key={k.label} className={`flex flex-[1_1_200px] flex-col gap-2.5 rounded-3xl p-5 ${k.dark ? "bg-ink text-white" : "bg-white"}`}>
            <span className={`text-[13px] ${k.dark ? "text-[#C9CBD1]" : "text-muted"}`}>{k.label}</span>
            <span className="text-3xl font-light tracking-tight">{k.value}</span>
            <span className={`text-xs ${k.dark ? "text-[#C9CBD1]" : "text-body"}`}>{k.sub}</span>
          </div>
        ))}
      </section>

      <div className="flex flex-wrap gap-4">
        <section className="card flex min-w-[320px] flex-[2_1_480px] flex-col gap-3" aria-label="Agenda de hoje">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-light">{isPro ? "Sua agenda de hoje" : "Agenda de hoje"}</h2>
            {can(ctx, "agenda") && <Link href="/agenda" className="text-[13px] font-semibold text-royal-text">Ver agenda completa</Link>}
          </div>
          {sessions.length === 0 && <p className="rounded-2xl bg-subtle p-6 text-center text-sm text-muted">{isPro ? "Nenhuma sessão sua hoje." : "Nenhuma sessão marcada para hoje."}</p>}
          {sessions.map((a) => {
            const p = a.patients as unknown as { id: string; full_name: string } | null;
            const pro = a.professionals as unknown as { full_name: string; specialty: Specialty } | null;
            const room = a.rooms as unknown as { name: string } | null;
            const live = a.status === "confirmada" && Date.parse(a.starts_at) <= nowMs && Date.parse(a.ends_at) > nowMs;
            return (
              <Link key={a.id} href={prontuarioHref} className="flex items-center gap-3.5 rounded-2xl bg-subtle px-3.5 py-3 hover:bg-surface">
                <span className="w-14 text-sm font-semibold">{fmtTime(a.starts_at)}</span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-semibold">{p?.full_name}</span>
                  <span className="truncate text-xs text-muted">
                    {[pro && SPECIALTY_LABEL[pro.specialty], pro?.full_name, a.modality === "online" ? "Online" : room?.name].filter(Boolean).join(" · ")}
                  </span>
                </span>
                {live ? <span className="whitespace-nowrap rounded-full bg-ink px-3 py-1.5 text-xs text-white">Em atendimento</span> : <StatusChip status={a.status} />}
              </Link>
            );
          })}
        </section>

        {(can(ctx, "agente") || canFin) && (
          <div className="flex min-w-[260px] flex-[1_1_280px] flex-col gap-4">
            {can(ctx, "agente") && (
              <section aria-label="Assistente IA" className="flex flex-col gap-2.5 rounded-3xl bg-royal p-5 text-white">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-semibold">Assistente IA · WhatsApp</span>
                  <span className="rounded-full bg-white/20 px-2.5 py-1 text-xs">em implantação</span>
                </div>
                <span className="text-lg font-light leading-snug">Configure como a assistente atende, confirma sessões e transfere para a secretária.</span>
                <Link href="/agente/configurar" className="btn self-start bg-white text-ink hover:bg-surface">Configurar agente</Link>
              </section>
            )}
            {canFin && (
              <section aria-label="Repasses" className="card flex flex-col gap-2">
                <span className="text-[13px] text-muted">Repasses a pagar · {new Intl.DateTimeFormat("pt-BR", { month: "long" }).format(new Date(`${today}T12:00:00`))}</span>
                <span className="text-3xl font-light tracking-tight">{fmtMoney(repasse.total)}</span>
                <span className="text-xs text-body">{repasse.pros} {repasse.pros === 1 ? "profissional" : "profissionais"} com sessões realizadas no mês</span>
                <Link href="/financeiro" className="btn-ghost mt-1 self-start">Abrir financeiro</Link>
              </section>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-4">
        {canFin && <RevenueChart cin={cin} cout={cout} monthStart={monthStart} />}
        <section className="card flex min-w-[280px] flex-[1_1_320px] flex-col gap-4" aria-label="Ocupação por especialidade">
          <h2 className="text-lg font-light">Ocupação da agenda</h2>
          {specs.length === 0 && <span className="text-sm text-muted">Cadastre profissionais em Equipe para ver a ocupação.</span>}
          {specs.map((s) => (
            <div key={s.name} className="flex flex-col gap-1.5">
              <div className="flex justify-between text-[13px]">
                <span>{s.name}</span>
                <span className="text-muted">{s.pct}%</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-surface">
                <div className="h-full rounded-full bg-royal transition-[width] duration-700" style={{ width: `${s.pct}%` }} />
              </div>
            </div>
          ))}
          <span className="text-xs text-muted">{isPro ? "Seus horários ocupados / disponíveis nesta semana." : "Sessões agendadas / horários disponíveis nesta semana."}</span>
        </section>
      </div>
    </>
  );
}

function RevenueChart({ cin, cout, monthStart }: { cin: number[]; cout: number[]; monthStart: string }) {
  const n = cin.length;
  const lastIn = cin[n - 1] ?? 0;
  const lastOut = cout[n - 1] ?? 0;
  const top = Math.max(1000, Math.ceil((Math.max(lastIn, lastOut) * 1.15) / 1000) * 1000);
  const X0 = 60, X1 = 600, Y0 = 190, Y1 = 16;
  const xAt = (i: number) => X0 + ((X1 - X0) * i) / Math.max(1, n - 1);
  const yAt = (v: number) => Y0 - (Y0 - Y1) * (v / top);
  const path = (vals: number[]) => vals.map((v, i) => `${i ? "L" : "M"}${xAt(i).toFixed(1)} ${yAt(v).toFixed(1)}`).join(" ");
  const kf = (v: number) => (v >= 1000 ? `R$ ${Math.round(v / 1000)} mil` : `R$ ${Math.round(v)}`);
  const monthName = new Intl.DateTimeFormat("pt-BR", { month: "long" }).format(new Date(`${monthStart}T12:00:00`));
  return (
    <section className="card flex min-w-[320px] flex-[2_1_480px] flex-col gap-3" aria-label="Receitas e despesas">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-light">Receitas x despesas</h2>
        <div className="flex gap-4 text-xs text-body">
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-royal" />Receitas</span>
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-ink" />Despesas</span>
        </div>
      </div>
      <span className="text-xs text-muted">1 a {n} de {monthName} · valores acumulados até hoje</span>
      <svg viewBox="0 0 620 220" role="img" aria-label={`Receitas acumuladas ${fmtMoney(lastIn)} e despesas acumuladas ${fmtMoney(lastOut)} no mês`} className="h-auto w-full">
        {[0, 0.25, 0.5, 0.75, 1].map((f) => {
          const y = Y0 - (Y0 - Y1) * f;
          return (
            <g key={f}>
              <line x1={X0} x2={X1} y1={y} y2={y} stroke="#E3E5EA" strokeDasharray={f ? "3 4" : undefined} />
              <text x={X0 - 8} y={y + 4} textAnchor="end" fontSize="11" fill="#5F636B">{kf(top * f)}</text>
            </g>
          );
        })}
        {n > 1 && (
          <>
            <path d={`${path(cin)} L${xAt(n - 1).toFixed(1)} ${Y0} L${X0} ${Y0} Z`} fill="#1F5BFF" opacity="0.08" />
            <path d={path(cin)} fill="none" stroke="#1F5BFF" strokeWidth="2.5" strokeLinejoin="round" pathLength={1} className="chart-line" />
            <path d={path(cout)} fill="none" stroke="#0E0E10" strokeWidth="2" strokeLinejoin="round" pathLength={1} className="chart-line" />
          </>
        )}
        {cin.map((_, i) =>
          n <= 16 || i % 3 === 0 || i === n - 1 ? (
            <text key={i} x={xAt(i)} y={210} textAnchor="middle" fontSize="11" fill="#5F636B">{String(i + 1).padStart(2, "0")}</text>
          ) : null,
        )}
      </svg>
      <div className="flex flex-wrap gap-x-6 gap-y-1 text-[13px] text-body">
        <span>Receitas no mês <b className="font-semibold text-ink">{fmtMoney(lastIn)}</b></span>
        <span>Despesas no mês <b className="font-semibold text-ink">{fmtMoney(lastOut)}</b></span>
        <span>Saldo <b className="font-semibold text-ink">{fmtMoney(lastIn - lastOut)}</b></span>
      </div>
    </section>
  );
}
