import "server-only";
import { createClient } from "@/lib/supabase/server";
import { can, type ClinicContext } from "@/lib/clinic";
import { addDays, fmtDate, fmtMoney, todayISO, TZ_OFFSET } from "@/lib/format";
import type { SidebarAlert } from "@/components/sidebar";

/** Segunda-feira da semana de um dia (AAAA-MM-DD). */
export function weekStart(isoDay: string): string {
  const dow = new Date(`${isoDay}T12:00:00Z`).getUTCDay();
  return addDays(isoDay, dow === 0 ? -6 : 1 - dow);
}

export function weekLabel(isoDay: string): string {
  const a = weekStart(isoDay);
  const b = addDays(a, 6);
  const end = fmtDate(b, { day: "numeric", month: "long" });
  const start = a.slice(5, 7) === b.slice(5, 7) ? String(Number(a.slice(8))) : fmtDate(a, { day: "numeric", month: "long" });
  return `Semana de ${start} a ${end}`;
}

/** Alertas da semana no menu lateral. Cada um só aparece para quem tem o menu correspondente. */
export async function loadAlerts(ctx: ClinicContext): Promise<SidebarAlert[]> {
  const supabase = await createClient();
  const today = todayISO();
  const tomorrow = addDays(today, 1);
  const monthStart = `${today.slice(0, 7)}-01`;
  const alerts: SidebarAlert[] = [];

  const [fin, pend, faltas, patients, links] = await Promise.all([
    can(ctx, "financeiro")
      ? supabase.from("financial_entries").select("amount").eq("clinic_id", ctx.clinicId).eq("type", "entrada").is("paid_at", null).lte("due_date", addDays(today, 7))
      : null,
    can(ctx, "agenda")
      ? supabase
          .from("appointments")
          .select("id", { count: "exact", head: true })
          .eq("clinic_id", ctx.clinicId)
          .eq("status", "agendada")
          .gte("starts_at", `${tomorrow}T00:00:00${TZ_OFFSET}`)
          .lte("starts_at", `${tomorrow}T23:59:59${TZ_OFFSET}`)
      : null,
    can(ctx, "pacientes")
      ? supabase.from("appointments").select("patient_id, patients(full_name)").eq("clinic_id", ctx.clinicId).eq("status", "falta").gte("starts_at", `${monthStart}T00:00:00${TZ_OFFSET}`)
      : null,
    can(ctx, "equipe") ? supabase.from("patients").select("id").eq("clinic_id", ctx.clinicId).eq("active", true) : null,
    can(ctx, "equipe") ? supabase.from("patient_professionals").select("patient_id").eq("clinic_id", ctx.clinicId) : null,
  ]);

  if (fin?.data && fin.data.length > 0) {
    const sum = fin.data.reduce((s, e) => s + Number(e.amount), 0);
    alerts.push({
      title: "Pagamentos em aberto:",
      text: `${fin.data.length} ${fin.data.length === 1 ? "sessão soma" : "sessões somam"} ${fmtMoney(sum)}.`,
      href: "/financeiro",
      dot: "#E8590C",
    });
  }
  if (pend?.count) {
    alerts.push({
      title: `${pend.count} ${pend.count === 1 ? "confirmação pendente" : "confirmações pendentes"}`,
      text: `para amanhã (${fmtDate(tomorrow, { weekday: "long", day: "2-digit", month: "2-digit" })}).`,
      href: `/agenda?dia=${tomorrow}`,
      dot: "#E0B100",
    });
  }
  if (faltas?.data) {
    const byPatient = new Map<string, { name: string; n: number }>();
    for (const f of faltas.data) {
      const name = (f.patients as unknown as { full_name: string } | null)?.full_name ?? "Paciente";
      const cur = byPatient.get(f.patient_id) ?? { name, n: 0 };
      cur.n++;
      byPatient.set(f.patient_id, cur);
    }
    for (const [id, p] of byPatient) {
      if (p.n >= 2) alerts.push({ title: p.name, text: `faltou ${p.n} vezes este mês. Vale um contato.`, href: `/pacientes/${id}`, dot: "#E5484D" });
    }
  }
  if (patients?.data && links?.data) {
    const linked = new Set(links.data.map((l) => l.patient_id));
    const n = patients.data.filter((p) => !linked.has(p.id)).length;
    if (n > 0) {
      alerts.push({
        title: `${n} ${n === 1 ? "paciente sem profissional" : "pacientes sem profissional"}`,
        text: "aguardando associação na Equipe.",
        href: "/equipe",
        dot: "#813F87",
      });
    }
  }
  return alerts;
}
