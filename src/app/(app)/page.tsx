import Link from "next/link";
import { PageHeader, StatusChip } from "@/components/page-header";
import { getClinicContext, canSeeFinance } from "@/lib/clinic";
import { createClient } from "@/lib/supabase/server";
import { fmtLongDate, fmtMoney, fmtTime, todayISO, TZ_OFFSET } from "@/lib/format";
import { SPECIALTY_LABEL, type Specialty } from "@/lib/types";

export default async function DashboardPage() {
  const ctx = await getClinicContext();
  const supabase = await createClient();
  const today = todayISO();
  const monthStart = `${today.slice(0, 7)}-01`;

  const [appts, patients, finance] = await Promise.all([
    supabase
      .from("appointments")
      .select("id, starts_at, status, patients(id, full_name), professionals(full_name, specialty), rooms(name)")
      .eq("clinic_id", ctx.clinicId)
      .gte("starts_at", `${today}T00:00:00${TZ_OFFSET}`)
      .lte("starts_at", `${today}T23:59:59${TZ_OFFSET}`)
      .order("starts_at"),
    supabase.from("patients").select("id", { count: "exact", head: true }).eq("clinic_id", ctx.clinicId).eq("active", true),
    canSeeFinance(ctx.role)
      ? supabase.from("financial_entries").select("type, amount").eq("clinic_id", ctx.clinicId).gte("due_date", monthStart)
      : Promise.resolve({ data: null }),
  ]);

  const list = appts.data ?? [];
  const count = (s: string) => list.filter((a) => a.status === s).length;
  const revenue = (finance.data ?? []).filter((e) => e.type === "entrada").reduce((s, e) => s + Number(e.amount), 0);
  const firstName = ctx.userName.split(" ")[0];

  return (
    <>
      <PageHeader eyebrow={fmtLongDate(today)} title={`Olá, ${firstName}`}>
        <Link href="/agenda?novo=1" className="btn-primary">+ Nova sessão</Link>
      </PageHeader>

      <section aria-label="Indicadores" className="flex flex-wrap gap-4">
        <Kpi label="Sessões hoje" value={String(list.length)} note={`${count("confirmada")} confirmadas · ${count("agendada")} aguardando · ${count("falta")} faltas`} />
        <Kpi label="Pacientes ativos" value={String(patients.count ?? 0)} note="cadastrados na clínica" />
        {canSeeFinance(ctx.role) && <Kpi label="Entradas do mês" value={fmtMoney(revenue)} note="lançadas no financeiro" />}
        <Kpi dark label="Realizadas hoje" value={String(count("realizada"))} note="evoluções a registrar no prontuário" />
      </section>

      <section className="card flex flex-col gap-3.5" aria-label="Agenda de hoje">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold">Agenda de hoje</h2>
          <Link href="/agenda" className="text-[13px] font-semibold text-royal-text">Ver agenda completa</Link>
        </div>
        {list.length === 0 && <p className="rounded-2xl bg-subtle p-6 text-center text-sm text-muted">Nenhuma sessão marcada para hoje.</p>}
        {list.map((a) => {
          const p = a.patients as unknown as { id: string; full_name: string } | null;
          const pro = a.professionals as unknown as { full_name: string; specialty: Specialty } | null;
          const room = a.rooms as unknown as { name: string } | null;
          return (
            <Link key={a.id} href={p ? `/pacientes/${p.id}` : "/agenda"} className="flex items-center gap-3.5 rounded-2xl bg-subtle px-3.5 py-3 hover:bg-surface">
              <span className="w-14 text-sm font-bold">{fmtTime(a.starts_at)}</span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-bold">{p?.full_name}</span>
                <span className="truncate text-xs text-muted">
                  {pro ? `${SPECIALTY_LABEL[pro.specialty]} · ${pro.full_name}` : ""}{room ? ` · ${room.name}` : ""}
                </span>
              </span>
              <StatusChip status={a.status} />
            </Link>
          );
        })}
      </section>
    </>
  );
}

function Kpi({ label, value, note, dark }: { label: string; value: string; note: string; dark?: boolean }) {
  return (
    <div className={`flex flex-[1_1_200px] flex-col gap-2.5 rounded-3xl p-5 ${dark ? "bg-ink text-white" : "bg-white"}`}>
      <span className={`text-[13px] font-semibold ${dark ? "text-[#C9CBD1]" : "text-muted"}`}>{label}</span>
      <span className="text-3xl font-extrabold tracking-tight">{value}</span>
      <span className={`text-xs ${dark ? "text-[#C9CBD1]" : "text-body"}`}>{note}</span>
    </div>
  );
}
