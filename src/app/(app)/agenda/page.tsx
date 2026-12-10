import Link from "next/link";
import type { Metadata } from "next";
import { PageHeader, StatusChip } from "@/components/page-header";
import { getClinicContext } from "@/lib/clinic";
import { createClient } from "@/lib/supabase/server";
import { addDays, fmtLongDate, fmtTime, initials, todayISO, TZ, TZ_OFFSET } from "@/lib/format";
import { SPECIALTY_LABEL, type AppointmentStatus, type Specialty } from "@/lib/types";
import { NewAppointment } from "./new-appointment";
import { setStatus } from "./actions";

export const metadata: Metadata = { title: "Agenda" };

const START_HOUR = 7;
const END_HOUR = 21;
const HOUR_PX = 64;

const BLOCK: Record<AppointmentStatus, string> = {
  confirmada: "bg-royal-soft text-[#0E2A80] ring-royal",
  realizada: "bg-ink text-white ring-ink",
  agendada: "bg-surface text-body ring-[#A9B0BC]",
  falta: "bg-danger-soft text-[#8A1C13] ring-[#E5484D]",
  cancelada: "bg-white text-muted ring-[#C9CBD1]",
};

function minutesInDay(iso: string) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso));
  const h = Number(parts.find((p) => p.type === "hour")?.value);
  const m = Number(parts.find((p) => p.type === "minute")?.value);
  return h * 60 + m;
}

export default async function AgendaPage({ searchParams }: PageProps<"/agenda">) {
  const sp = await searchParams;
  const day = typeof sp.d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.d) ? sp.d : todayISO();
  const by = sp.by === "sala" ? "sala" : "prof";
  const patientId = typeof sp.paciente === "string" ? sp.paciente : undefined;
  const ctx = await getClinicContext();
  const supabase = await createClient();

  const [{ data: appts }, { data: pros }, { data: rooms }, { data: patients }] = await Promise.all([
    supabase
      .from("appointments")
      .select("id, starts_at, ends_at, status, professional_id, room_id, patients(id, full_name)")
      .eq("clinic_id", ctx.clinicId)
      .gte("starts_at", `${day}T00:00:00${TZ_OFFSET}`)
      .lte("starts_at", `${day}T23:59:59${TZ_OFFSET}`)
      .order("starts_at"),
    supabase.from("professionals").select("id, full_name, specialty, color").eq("clinic_id", ctx.clinicId).eq("active", true).order("full_name"),
    supabase.from("rooms").select("id, name, description").eq("clinic_id", ctx.clinicId).eq("active", true).order("name"),
    supabase.from("patients").select("id, full_name").eq("clinic_id", ctx.clinicId).eq("active", true).order("full_name").limit(500),
  ]);

  const columns =
    by === "sala"
      ? (rooms ?? []).map((r) => ({ id: r.id, name: r.name, sub: r.description ?? "Sala" }))
      : (pros ?? []).map((p) => ({ id: p.id, name: p.full_name, sub: SPECIALTY_LABEL[p.specialty as Specialty] }));
  const list = appts ?? [];
  const href = (d: string, b = by) => `/agenda?d=${d}&by=${b}`;
  const tab = (on: boolean) => `flex h-9 items-center rounded-full px-3.5 text-[13px] font-semibold ${on ? "bg-royal text-white" : "text-body"}`;

  return (
    <>
      <PageHeader eyebrow="Agenda › Dia" title={fmtLongDate(day)}>
        <nav aria-label="Visualizar por" className="flex gap-1 rounded-full border border-line bg-white p-1">
          <Link href={href(day, "prof")} className={tab(by === "prof")} aria-current={by === "prof" ? "page" : undefined}>Por profissional</Link>
          <Link href={href(day, "sala")} className={tab(by === "sala")} aria-current={by === "sala" ? "page" : undefined}>Por sala</Link>
        </nav>
        <nav aria-label="Navegar entre dias" className="flex gap-1 rounded-full border border-line bg-white p-1">
          <Link href={href(addDays(day, -1))} className={tab(false)} aria-label="Dia anterior">‹</Link>
          <Link href={href(todayISO())} className={tab(false)}>Hoje</Link>
          <Link href={href(addDays(day, 1))} className={tab(false)} aria-label="Próximo dia">›</Link>
        </nav>
      </PageHeader>

      <div className="flex flex-wrap items-start gap-4">
        <section aria-label="Grade do dia" className="card min-w-0 flex-[3_1_620px] overflow-x-auto p-4">
          {columns.length === 0 ? (
            <p className="p-8 text-center text-sm text-muted">
              Cadastre {by === "sala" ? "as salas" : "os profissionais"} em <Link href="/configuracoes" className="font-semibold text-royal-text">Configurações</Link> para montar a agenda.
            </p>
          ) : (
            <div className="grid min-w-[640px] gap-x-2.5" style={{ gridTemplateColumns: `56px repeat(${columns.length}, minmax(140px, 1fr))` }}>
              <span />
              {columns.map((c) => (
                <div key={c.id} className="flex h-14 items-center gap-2.5 px-1">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-ink text-[11px] font-bold text-white" aria-hidden="true">{initials(c.name)}</span>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-[13px] font-bold">{c.name}</span>
                    <span className="truncate text-[11px] text-muted">{c.sub}</span>
                  </span>
                </div>
              ))}
              <div className="relative" style={{ height: (END_HOUR - START_HOUR) * HOUR_PX }}>
                {Array.from({ length: END_HOUR - START_HOUR }, (_, i) => (
                  <span key={i} className="absolute text-[11px] text-muted" style={{ top: i * HOUR_PX + 2 }}>{String(START_HOUR + i).padStart(2, "0")}:00</span>
                ))}
              </div>
              {columns.map((c) => (
                <div
                  key={c.id}
                  className="relative"
                  style={{
                    height: (END_HOUR - START_HOUR) * HOUR_PX,
                    backgroundImage: `repeating-linear-gradient(to bottom, #E6E8EC 0 1px, transparent 1px ${HOUR_PX}px)`,
                  }}
                >
                  {list
                    .filter((a) => (by === "sala" ? a.room_id : a.professional_id) === c.id)
                    .map((a) => {
                      const top = ((minutesInDay(a.starts_at) - START_HOUR * 60) / 60) * HOUR_PX;
                      const h = Math.max(((minutesInDay(a.ends_at) - minutesInDay(a.starts_at)) / 60) * HOUR_PX - 6, 36);
                      const p = a.patients as unknown as { id: string; full_name: string } | null;
                      return (
                        <Link
                          key={a.id}
                          href={p ? `/pacientes/${p.id}` : "#"}
                          className={`absolute inset-x-0 flex flex-col gap-0.5 overflow-hidden rounded-2xl px-2.5 py-2 ring-2 ring-inset ${BLOCK[a.status as AppointmentStatus]}`}
                          style={{ top: top + 3, height: h }}
                        >
                          <span className="truncate text-xs font-bold">{p?.full_name}</span>
                          <span className="text-[11px] opacity-85">{fmtTime(a.starts_at)}–{fmtTime(a.ends_at)}</span>
                        </Link>
                      );
                    })}
                </div>
              ))}
            </div>
          )}
        </section>

        <aside className="flex min-w-0 flex-[1_1_300px] flex-col gap-4">
          <NewAppointment
            date={day}
            patientId={patientId}
            patients={(patients ?? []).map((p) => ({ id: p.id, label: p.full_name }))}
            professionals={(pros ?? []).map((p) => ({ id: p.id, label: `${p.full_name} · ${SPECIALTY_LABEL[p.specialty as Specialty]}` }))}
            rooms={(rooms ?? []).map((r) => ({ id: r.id, label: r.name }))}
          />
          <section className="card flex flex-col gap-3" aria-label="Status das sessões">
            <h2 className="text-base font-bold">Sessões do dia</h2>
            {list.length === 0 && <p className="text-sm text-muted">Nenhuma sessão neste dia.</p>}
            {list.map((a) => {
              const p = a.patients as unknown as { full_name: string } | null;
              return (
                <div key={a.id} className="flex flex-col gap-2 rounded-2xl bg-subtle p-3">
                  <div className="flex items-center justify-between gap-2 text-[13px]">
                    <span className="truncate"><b>{fmtTime(a.starts_at)}</b> · {p?.full_name}</span>
                    <StatusChip status={a.status} />
                  </div>
                  <form action={setStatus} className="flex flex-wrap gap-1.5">
                    <input type="hidden" name="id" value={a.id} />
                    {(["confirmada", "realizada", "falta", "cancelada"] as AppointmentStatus[]).map((s) => (
                      <button key={s} name="status" value={s} disabled={a.status === s} className="rounded-full border border-line bg-white px-2.5 py-1 text-[11px] font-semibold text-body hover:border-ink disabled:opacity-40">
                        {s === "confirmada" ? "Confirmar" : s === "realizada" ? "Realizada" : s === "falta" ? "Falta" : "Cancelar"}
                      </button>
                    ))}
                  </form>
                </div>
              );
            })}
          </section>
        </aside>
      </div>
    </>
  );
}
