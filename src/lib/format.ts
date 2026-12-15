export const TZ = "America/Sao_Paulo";
// O Brasil não tem horário de verão desde 2019: o fuso de São Paulo é fixo em -03:00.
export const TZ_OFFSET = "-03:00";

export function todayISO(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}

export function fmtTime(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

export function fmtDate(iso: string, opts: Intl.DateTimeFormatOptions = { day: "2-digit", month: "2-digit", year: "numeric" }): string {
  const d = iso.length === 10 ? new Date(`${iso}T12:00:00${TZ_OFFSET}`) : new Date(iso);
  return new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, ...opts }).format(d);
}

export function fmtLongDate(isoDay: string): string {
  const s = fmtDate(isoDay, { weekday: "long", day: "numeric", month: "long" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function fmtMoney(v: number | string | null | undefined): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(v ?? 0));
}

export function ageFrom(birth: string | null): string | null {
  if (!birth) return null;
  const b = new Date(`${birth}T12:00:00${TZ_OFFSET}`);
  const now = new Date();
  let age = now.getFullYear() - b.getFullYear();
  const m = now.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < b.getDate())) age--;
  return `${age} ${age === 1 ? "ano" : "anos"}`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter((p) => !/^(dr|dra|de|da|do|dos|das)\.?$/i.test(p));
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export function addDays(isoDay: string, n: number): string {
  const d = new Date(`${isoDay}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Idade em anos completos na data de hoje (fuso de São Paulo). */
export function ageYears(birth: string): number {
  const t = todayISO();
  let age = Number(t.slice(0, 4)) - Number(birth.slice(0, 4));
  if (t.slice(5) < birth.slice(5)) age--;
  return age;
}

/** Menor de 18 anos pela data de nascimento: responsável obrigatório. */
export function isMinor(birth: string | null | undefined): boolean {
  return !!birth && /^\d{4}-\d{2}-\d{2}$/.test(birth) && ageYears(birth) < 18;
}
