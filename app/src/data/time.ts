import { format, startOfDay, subDays } from "date-fns";
import { HISTORY_DAYS } from "@/lib/date-range";

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** "2026-11-28": the key used in seeds and ids. */
export function dayKey(t: number | Date): string {
  return format(t, "yyyy-MM-dd");
}

/** Start of each of the 90 history days, oldest first; the last one is today. */
export function historyDayStarts(now: Date): number[] {
  const today = startOfDay(now);
  const days: number[] = [];
  for (let i = HISTORY_DAYS - 1; i >= 0; i--) days.push(startOfDay(subDays(today, i)).getTime());
  return days;
}

/** A time on a day, in hours from its midnight (8.5 = 08:30). Local time. */
export function atHour(dayStart: number, hours: number): number {
  const d = new Date(dayStart);
  d.setHours(0, 0, 0, 0);
  return d.getTime() + Math.round(hours * HOUR);
}

/** Hours since midnight, local time. */
export function hourOf(t: number): number {
  const d = new Date(t);
  return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
}

/**
 * Where today's fixed-count events (the doc's "12 fuel events today",
 * "42 weighbridge transactions today") are spread: 06:00 → now. Before 07:00
 * the window starts at midnight instead, so it's never shorter than an hour.
 */
export function todayEventWindow(now: Date): { from: number; to: number } {
  const midnight = startOfDay(now).getTime();
  const six = midnight + 6 * HOUR;
  const to = now.getTime() - 2 * MINUTE;
  const from = to - six >= HOUR ? six : midnight;
  return { from, to: Math.max(to, from + 30 * MINUTE) };
}

/** Evenly spread `n` times over [from, to], each nudged a little at random. */
export function spreadTimes(n: number, from: number, to: number, jitter: () => number): number[] {
  if (n <= 0) return [];
  const step = (to - from) / n;
  return Array.from({ length: n }, (_, i) => Math.round(from + step * (i + 0.15 + 0.7 * jitter())));
}

export function isSameLocalDay(a: number, b: number): boolean {
  return startOfDay(a).getTime() === startOfDay(b).getTime();
}
