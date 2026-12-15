import type { OpeningHours } from "@/lib/types";

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
};
const toHHMM = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

export function weekday(isoDay: string): number {
  return new Date(`${isoDay}T12:00:00Z`).getUTCDay();
}

/** Horário de abertura do dia, ou null se a clínica está fechada. */
export function dayHours(hours: OpeningHours, isoDay: string): [string, string] | null {
  const h = hours[String(weekday(isoDay)) as keyof OpeningHours];
  return h && h[0] < h[1] ? h : null;
}

/** Horários de início possíveis no dia (de hora em hora), dentro do horário de funcionamento. */
export function slotsInDay(hours: OpeningHours, isoDay: string, step = 60, duration = 50): string[] {
  const h = dayHours(hours, isoDay);
  if (!h) return [];
  const out: string[] = [];
  for (let t = toMin(h[0]); t + duration <= toMin(h[1]); t += step) out.push(toHHMM(t));
  return out;
}

/** A sessão (início HH:MM + duração) cabe no horário de funcionamento do dia? */
export function fitsHours(hours: OpeningHours, isoDay: string, start: string, duration: number): boolean {
  const h = dayHours(hours, isoDay);
  if (!h) return false;
  return toMin(start) >= toMin(h[0]) && toMin(start) + duration <= toMin(h[1]);
}

export function addMinutes(hhmm: string, n: number): string {
  return toHHMM(toMin(hhmm) + n);
}

export function hoursSummary(hours: OpeningHours): string {
  const names = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
  const open = [1, 2, 3, 4, 5, 6, 0].filter((d) => hours[String(d) as keyof OpeningHours]);
  if (open.length === 0) return "Fechada todos os dias";
  const groups: { days: number[]; h: string }[] = [];
  for (const d of open) {
    const h = hours[String(d) as keyof OpeningHours]!;
    const label = `${h[0].replace(":00", "h")}–${h[1].replace(":00", "h")}`;
    const last = groups[groups.length - 1];
    const prev = last?.days[last.days.length - 1];
    if (last && last.h === label && (d === (prev! + 1) % 7)) last.days.push(d);
    else groups.push({ days: [d], h: label });
  }
  return groups.map((g) => `${names[g.days[0]]}${g.days.length > 1 ? "–" + names[g.days[g.days.length - 1]] : ""} ${g.h}`).join(" · ");
}
