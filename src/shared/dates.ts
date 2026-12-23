import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  eachMonthOfInterval,
  endOfMonth,
  format,
  isAfter,
  isBefore,
  isValid,
  parseISO,
  startOfMonth,
  subMonths
} from 'date-fns';

export const ISO_DAY_FORMAT = 'yyyy-MM-dd';

export function toDateInput(date: Date): string {
  return format(date, ISO_DAY_FORMAT);
}

export function todayISO(now: Date = new Date()): string {
  return toDateInput(now);
}

export function parseDateOnly(value: string): Date {
  return parseISO(`${value}T00:00:00`);
}

export function isValidDateOnly(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = parseDateOnly(value);
  return isValid(parsed) && toDateInput(parsed) === value;
}

export function addDaysToDate(value: string, days: number): string {
  return toDateInput(addDays(parseDateOnly(value), days));
}

export function addMonthsToDate(value: string, months: number): string {
  return toDateInput(addMonths(parseDateOnly(value), months));
}

/** Number of calendar days from `from` to `to`; positive when `to` is later. */
export function daysBetween(from: string, to: string): number {
  return differenceInCalendarDays(parseDateOnly(to), parseDateOnly(from));
}

export function maxDate(a: string, b: string): string {
  return a >= b ? a : b;
}

export function minDate(a: string, b: string): string {
  return a <= b ? a : b;
}

export function isDateBefore(a: string, b: string): boolean {
  return isBefore(parseDateOnly(a), parseDateOnly(b));
}

export function isDateAfter(a: string, b: string): boolean {
  return isAfter(parseDateOnly(a), parseDateOnly(b));
}

export function formatDate(value: string | null | undefined, fallback = '—'): string {
  if (!value) return fallback;
  const parsed = parseISO(value.length <= 10 ? `${value}T00:00:00` : value);
  return isValid(parsed) ? format(parsed, 'dd MMM yyyy') : fallback;
}

export function formatShortDate(value: string | null | undefined, fallback = '—'): string {
  if (!value) return fallback;
  const parsed = parseISO(value.length <= 10 ? `${value}T00:00:00` : value);
  return isValid(parsed) ? format(parsed, 'dd MMM') : fallback;
}

export function formatDateTime(value: string | null | undefined, fallback = '—'): string {
  if (!value) return fallback;
  const parsed = parseISO(value);
  return isValid(parsed) ? format(parsed, 'dd MMM yyyy, HH:mm') : fallback;
}

export function formatTime(value: string | null | undefined, fallback = '—'): string {
  if (!value) return fallback;
  const parsed = parseISO(value);
  return isValid(parsed) ? format(parsed, 'HH:mm') : fallback;
}

export function formatLongDate(value: Date = new Date()): string {
  return format(value, 'EEEE, d MMMM yyyy');
}

export function monthKey(date: Date = new Date()): string {
  return format(date, 'yyyy-MM');
}

export function monthKeyFromDateOnly(value: string): string {
  return value.slice(0, 7);
}

export function monthLabel(key: string): string {
  if (!/^\d{4}-\d{2}$/.test(key)) return key;
  return format(parseISO(`${key}-01T00:00:00`), 'MMM yyyy');
}

export function monthShortLabel(key: string): string {
  if (!/^\d{4}-\d{2}$/.test(key)) return key;
  return format(parseISO(`${key}-01T00:00:00`), 'MMM');
}

export function lastNMonthKeys(count: number, now: Date = new Date()): string[] {
  const end = endOfMonth(now);
  const start = startOfMonth(subMonths(now, Math.max(0, count - 1)));
  return eachMonthOfInterval({ start, end }).map((date) => format(date, 'yyyy-MM'));
}

export function firstDayOfMonth(date: Date = new Date()): string {
  return toDateInput(startOfMonth(date));
}

export function lastDayOfMonth(date: Date = new Date()): string {
  return toDateInput(endOfMonth(date));
}

export function timestampNow(now: Date = new Date()): string {
  return now.toISOString();
}

export function dayRange(date: string): { start: string; end: string } {
  const start = parseDateOnly(date);
  const end = addDays(start, 1);
  return { start: start.toISOString(), end: end.toISOString() };
}

export function monthRange(date: Date = new Date()): { from: string; to: string } {
  return { from: toDateInput(startOfMonth(date)), to: toDateInput(endOfMonth(date)) };
}
