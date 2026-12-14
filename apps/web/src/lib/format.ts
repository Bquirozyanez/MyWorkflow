const dateFmt = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });

/** 'YYYY-MM-DD' → Date local a medianoche (sin desfase de zona horaria). */
export function parseDateOnly(d: string): Date {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(y!, m! - 1, day!);
}

/** Fecha válida o null (evita el RangeError de Intl con fechas vacías o mal formadas). */
const validDate = (d: Date) => (Number.isFinite(d.getTime()) ? d : null);

export const formatDateOnly = (d: string | null) => {
  const x = d ? validDate(parseDateOnly(d)) : null;
  return x ? dateFmt.format(x) : '';
};
export const formatDateTime = (iso: string | null | undefined) => {
  const x = iso ? validDate(new Date(iso)) : null;
  return x ? dateTimeFmt.format(x) : '';
};

export function formatRelative(iso: string | null | undefined): string {
  const d = iso ? validDate(new Date(iso)) : null;
  if (!d) return '';
  const diff = (d.getTime() - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 45) return 'hace un momento';
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 86400 * 7) return rtf.format(Math.round(diff / 86400), 'day');
  return dateFmt.format(d);
}

/** Días desde hoy hasta una fecha 'YYYY-MM-DD' (negativo = vencida). */
export function daysUntil(d: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((parseDateOnly(d).getTime() - today.getTime()) / 86_400_000);
}

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');

/** Sugiere una clave de proyecto a partir del nombre: "Tareas de casa" → "TDC". */
export function suggestProjectKey(name: string): string {
  const clean = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ')
    .trim();
  const words = clean.split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  let key = words.length === 1 ? words[0]!.slice(0, 4) : words.map((w) => w[0]).join('').slice(0, 5);
  if (!/^[A-Z]/.test(key)) key = `P${key}`;
  if (key.length < 2) key = (words[0]! + 'X').slice(0, 2);
  return key.slice(0, 10);
}

const pad = (n: number) => String(n).padStart(2, '0');
export const toDateOnly = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayDateOnly = () => toDateOnly(new Date());
export function addDaysDateOnly(d: string, days: number): string {
  const x = parseDateOnly(d);
  x.setDate(x.getDate() + days);
  return toDateOnly(x);
}
const shortFmt = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' });
/** "1 dic – 14 dic" */
export function formatDateRange(from: string | null, to: string | null): string {
  if (!from && !to) return '';
  const f = (d: string | null) => (d ? shortFmt.format(parseDateOnly(d)) : '…');
  return `${f(from)} – ${f(to)}`;
}
