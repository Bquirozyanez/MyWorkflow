/** Utilidades de fechas sin hora ('YYYY-MM-DD') en la zona horaria local del equipo. */

const pad = (n: number) => String(n).padStart(2, '0');

export function toDateOnly(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDateOnly(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y!, m! - 1, d!);
}

export const todayLocal = () => toDateOnly(new Date());

export function addDays(dateOnly: string, days: number): string {
  const d = parseDateOnly(dateOnly);
  d.setDate(d.getDate() + days);
  return toDateOnly(d);
}

/** Semana de lunes a domingo que contiene `today`. */
export function weekRange(today: string): { from: string; to: string } {
  const d = parseDateOnly(today);
  const offset = (d.getDay() + 6) % 7; // lunes = 0
  const from = addDays(today, -offset);
  return { from, to: addDays(from, 6) };
}
