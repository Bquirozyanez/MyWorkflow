/**
 * Utilidades de líneas de tiempo compartidas por Roadmap y la carta Gantt de las pizarras.
 * Los días se cuentan como índices enteros desde el inicio del rango visible (fecha local).
 */
import { parseDateOnly, toDateOnly } from './format';

export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const diffDays = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / 86_400_000);
/** Suma días a una fecha 'YYYY-MM-DD'. */
export const shiftDate = (d: string, n: number) => toDateOnly(addDays(parseDateOnly(d), n));
/** Días entre dos fechas 'YYYY-MM-DD' (b − a). */
export const daysBetween = (a: string, b: string) => diffDays(parseDateOnly(a), parseDateOnly(b));

export const monthFmt = new Intl.DateTimeFormat('es', { month: 'short', year: 'numeric' });
export const monthShort = new Intl.DateTimeFormat('es', { month: 'short' });
export const weekdayNarrow = new Intl.DateTimeFormat('es', { weekday: 'narrow' });

export type TickUnit = 'day' | 'week' | 'month' | 'quarter' | 'year';

export interface Tick {
  /** Índice del primer día del tramo. */
  i: number;
  /** Días que ocupa (el primero y el último pueden ir recortados). */
  len: number;
  date: Date;
}

/** Marcas del eje: cada día, lunes de cada semana, primer día de cada mes, trimestre o año. */
export function ticks(start: Date, days: number, unit: TickUnit): Tick[] {
  const out: Tick[] = [];
  for (let i = 0; i < days; i++) {
    const d = addDays(start, i);
    const isStart =
      unit === 'day'
        ? true
        : unit === 'week'
          ? d.getDay() === 1
          : unit === 'month'
            ? d.getDate() === 1
            : unit === 'quarter'
              ? d.getDate() === 1 && d.getMonth() % 3 === 0
              : d.getDate() === 1 && d.getMonth() === 0;
    if (isStart || i === 0) out.push({ i, len: 0, date: d });
  }
  out.forEach((t, k) => (t.len = (out[k + 1]?.i ?? days) - t.i));
  return out;
}

export const quarterLabel = (d: Date) => `T${Math.floor(d.getMonth() / 3) + 1} ${d.getFullYear()}`;
export const isWeekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6;

/**
 * Rango visible que cubre las fechas dadas (y hoy) con margen: desde `before` meses antes del
 * primer mes hasta `after` meses después del último. Con `quarters` se ajusta a trimestres.
 */
export function timelineRange(dates: Date[], opts: { before: number; after: number; quarters?: boolean; minEnd?: Date }) {
  const today = new Date();
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const all = [base, ...dates];
  const min = new Date(Math.min(...all.map((d) => d.getTime())));
  const max = new Date(Math.max(...all.map((d) => d.getTime()), opts.minEnd?.getTime() ?? 0));
  let start = new Date(min.getFullYear(), min.getMonth() - opts.before, 1);
  let end = new Date(max.getFullYear(), max.getMonth() + opts.after + 1, 0);
  if (opts.quarters) {
    start = new Date(start.getFullYear(), Math.floor(start.getMonth() / 3) * 3, 1);
    end = new Date(end.getFullYear(), Math.floor(end.getMonth() / 3) * 3 + 3, 0);
  }
  return { start, days: diffDays(start, end) + 1, today: diffDays(start, base) };
}
