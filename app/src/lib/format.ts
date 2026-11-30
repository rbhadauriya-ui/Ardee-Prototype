import { format, isSameDay } from "date-fns";

export function fmtNum(n: number, digits = 0): string {
  return n.toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export const fmtKg = (n: number) => `${fmtNum(n)} kg`;
export const fmtL = (n: number, digits = 0) => `${fmtNum(n, digits)} L`;
export const fmtKm = (n: number) => `${fmtNum(n, n < 100 ? 1 : 0)} km`;

export const fmtTime = (t: number) => format(t, "HH:mm");
export const fmtDate = (t: number) => format(t, "d MMM yyyy");
export const fmtDateTime = (t: number) => format(t, "d MMM, HH:mm");

/** "10:42" for today, "26 Nov, 10:42" otherwise. */
export function fmtWhen(t: number, now: number = Date.now()): string {
  return isSameDay(t, now) ? fmtTime(t) : fmtDateTime(t);
}

export function fmtDuration(min: number): string {
  if (min < 1) return "<1 min";
  if (min < 60) return `${Math.round(min)} min`;
  // Round once, so 2,879.6 min is "48 h" rather than "47 h 60 min".
  const total = Math.round(min);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h < 48) return m ? `${h} h ${m} min` : `${h} h`;
  return `${Math.round(h / 24)} days`;
}

export function fmtAgo(t: number, now: number): string {
  return `${fmtDuration((now - t) / 60_000)} ago`;
}

export function pct(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}
