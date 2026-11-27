import { endOfDay, format, isSameDay, startOfDay, subDays } from "date-fns";

/** Date selector presets (requirements doc 4.1). */
export type DatePreset = "today" | "yesterday" | "7d" | "30d" | "90d" | "custom";

/** Presets that need no dates picked. */
export type QuickPreset = Exclude<DatePreset, "custom">;

export const QUICK_PRESETS: readonly { id: QuickPreset; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
  { id: "90d", label: "90 days" },
];

/** Sample data covers this many days, today included. */
export const HISTORY_DAYS = 90;

export interface DateRange {
  from: Date;
  to: Date;
}

/** The earliest moment the sample data covers. */
export function historyStart(now: Date): Date {
  return startOfDay(subDays(now, HISTORY_DAYS - 1));
}

function lastDays(now: Date, days: number): DateRange {
  return { from: startOfDay(subDays(now, days - 1)), to: now };
}

/**
 * Turns a preset into a concrete range. Ranges that include today end at
 * `now`, not midnight, because no sample data exists in the future. A custom
 * range is ordered, clamped to the 90 days of history and never runs past now.
 */
export function resolveRange(preset: DatePreset, now: Date, custom?: DateRange): DateRange {
  switch (preset) {
    case "today":
      return { from: startOfDay(now), to: now };
    case "yesterday": {
      const y = subDays(now, 1);
      return { from: startOfDay(y), to: endOfDay(y) };
    }
    case "7d":
      return lastDays(now, 7);
    case "30d":
      return lastDays(now, 30);
    case "90d":
      return lastDays(now, HISTORY_DAYS);
    case "custom": {
      if (!custom) return { from: startOfDay(now), to: now };
      const [a, b] = custom.from <= custom.to ? [custom.from, custom.to] : [custom.to, custom.from];
      const earliest = historyStart(now);
      const from = startOfDay(a) < earliest ? earliest : startOfDay(a);
      const to = endOfDay(b) > now ? now : endOfDay(b);
      return from > to ? { from: startOfDay(now), to: now } : { from, to };
    }
  }
}

/** "Today, 27 Nov 2026" / "Last 7 days · 21–27 Nov 2026" / "3 Nov – 9 Nov 2026". */
export function rangeLabel(preset: DatePreset, range: DateRange): string {
  const day = (d: Date) => format(d, "d MMM yyyy");
  switch (preset) {
    case "today":
      return `Today, ${day(range.from)}`;
    case "yesterday":
      return `Yesterday, ${day(range.from)}`;
    case "7d":
    case "30d":
    case "90d": {
      const n = preset === "7d" ? 7 : preset === "30d" ? 30 : 90;
      return `Last ${n} days · ${format(range.from, "d MMM")} – ${day(range.to)}`;
    }
    case "custom":
      return isSameDay(range.from, range.to)
        ? day(range.from)
        : `${format(range.from, "d MMM")} – ${day(range.to)}`;
  }
}
