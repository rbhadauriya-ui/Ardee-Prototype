import { describe, expect, it } from "vitest";
import { historyStart, rangeLabel, resolveRange } from "./date-range";

// Friday 27 Nov 2026, 11:30 local time.
const NOW = new Date(2026, 10, 27, 11, 30);
const day = (d: number, m = 10, h = 0, min = 0) => new Date(2026, m, d, h, min);

describe("resolveRange", () => {
  it("today runs from midnight to now", () => {
    expect(resolveRange("today", NOW)).toEqual({ from: day(27), to: NOW });
  });

  it("yesterday is the whole previous day", () => {
    const r = resolveRange("yesterday", NOW);
    expect(r.from).toEqual(day(26));
    expect(r.to).toEqual(new Date(2026, 10, 26, 23, 59, 59, 999));
  });

  it("7, 30 and 90 days include today and end now", () => {
    expect(resolveRange("7d", NOW)).toEqual({ from: day(21), to: NOW });
    expect(resolveRange("30d", NOW)).toEqual({ from: day(29, 9), to: NOW });
    expect(resolveRange("90d", NOW).from).toEqual(historyStart(NOW));
    expect(historyStart(NOW)).toEqual(day(30, 7));
  });

  it("custom is ordered, clamped to 90 days of history and never runs past now", () => {
    const r = resolveRange("custom", NOW, { from: day(30, 11), to: day(1, 6) });
    expect(r.from).toEqual(historyStart(NOW));
    expect(r.to).toEqual(NOW);
  });

  it("custom keeps a valid range as whole days", () => {
    const r = resolveRange("custom", NOW, { from: day(3, 10, 15), to: day(9, 10, 8) });
    expect(r.from).toEqual(day(3));
    expect(r.to).toEqual(new Date(2026, 10, 9, 23, 59, 59, 999));
  });

  it("custom without dates, or entirely before the history, falls back to today", () => {
    expect(resolveRange("custom", NOW)).toEqual({ from: day(27), to: NOW });
    expect(resolveRange("custom", NOW, { from: day(1, 0), to: day(2, 0) })).toEqual({
      from: day(27),
      to: NOW,
    });
  });
});

describe("rangeLabel", () => {
  it("names each preset", () => {
    expect(rangeLabel("today", resolveRange("today", NOW))).toBe("Today, 27 Nov 2026");
    expect(rangeLabel("yesterday", resolveRange("yesterday", NOW))).toBe("Yesterday, 26 Nov 2026");
    expect(rangeLabel("7d", resolveRange("7d", NOW))).toBe("Last 7 days · 21 Nov – 27 Nov 2026");
    expect(rangeLabel("custom", { from: day(3), to: day(9) })).toBe("3 Nov – 9 Nov 2026");
    expect(rangeLabel("custom", { from: day(3), to: day(3, 10, 23) })).toBe("3 Nov 2026");
  });
});
