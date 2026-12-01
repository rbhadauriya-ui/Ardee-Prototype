import { describe, expect, it } from "vitest";
import { buildDataset } from "@/data/dataset";
import { attendanceKpis, kpiStatusItems } from "./attendance-meta";

// Saturday 28 Nov 2026, mid-morning.
const NOW = new Date(2026, 10, 28, 11, 30);
const data = buildDataset(NOW);
const { people } = data.master;
const today = data.attendance.filter((r) => r.dayStart === data.todayStart);

describe("attendance KPI panel numbers", () => {
  const k = attendanceKpis(today, people);

  it("today: checked in + checked out + pending + absent = rostered; rostered + leave + weekly off = total", () => {
    expect(k.byStatus.checked_in + k.byStatus.checked_out + k.byStatus.yet_to_check_in + k.byStatus.absent).toBe(k.rostered);
    expect(k.rostered + k.byStatus.leave + k.byStatus.weekly_off).toBe(k.total);
    expect(k.total).toBe(people.length);
  });

  it("own + contractual = total (80 + 35 people)", () => {
    expect(k.people).toBe(115);
    expect(k.own).toBe(80);
    expect(k.contract).toBe(35);
  });

  it("Total = Rostered + On leave + Weekly off, and its split adds up", () => {
    expect(k.total).toBe(k.rostered + k.byStatus.leave + k.byStatus.weekly_off);
    expect(k.totalSplit.own + k.totalSplit.contract).toBe(k.total);
  });

  it("splits add up: rostered, present and absent", () => {
    expect(k.rosteredSplit.own + k.rosteredSplit.contract).toBe(k.rostered);
    expect(k.presentSplit.own + k.presentSplit.contract).toBe(k.present);
    expect(k.absentSplit.own + k.absentSplit.contract).toBe(k.byStatus.absent);
  });

  it("percentages match their parts", () => {
    expect(k.rosteredPct).toBeCloseTo((k.rostered / k.total) * 100, 0);
    expect(k.presentPct).toBeCloseTo((k.present / k.rostered) * 100, 0);
    expect(k.contractUtilisationPct).toBeCloseTo((k.presentSplit.contract / k.rosteredSplit.contract) * 100, 0);
    expect(k.ownUtilisationPct).toBeCloseTo((k.presentSplit.own / k.rosteredSplit.own) * 100, 0);
  });

  it("drivers: 30 own + 15 contractual", () => {
    const drivers = people.filter((p) => p.isDriver);
    const ids = new Set(drivers.map((p) => p.id));
    const d = attendanceKpis(
      today.filter((r) => ids.has(r.personId)),
      drivers,
    );
    expect([d.people, d.own, d.contract]).toEqual([45, 30, 15]);
    expect(d.rosteredSplit.own + d.rosteredSplit.contract).toBe(d.rostered);
  });

  it("past days: present + missed check-in + missed check-out + absent = rostered", () => {
    const past = data.attendance.filter((r) => r.dayStart < data.todayStart && r.dayStart >= data.todayStart - 7 * 86_400_000);
    const p = attendanceKpis(past, people);
    expect(p.byStatus.present + p.byStatus.missed_check_in + p.byStatus.missed_check_out + p.byStatus.absent).toBe(p.rostered);
  });

  it("present = every day someone was on site: today in / out; past days a full day or a missed punch", () => {
    const past = data.attendance.filter((r) => r.dayStart < data.todayStart && r.dayStart >= data.todayStart - 7 * 86_400_000);
    const p = attendanceKpis(past, people);
    expect(p.byStatus.missed_check_in).toBeGreaterThan(0);
    expect(p.present).toBe(p.byStatus.present + p.byStatus.missed_check_in + p.byStatus.missed_check_out);
    expect(k.present).toBe(k.byStatus.checked_in + k.byStatus.checked_out);
  });

  it("status grid: today's items, or past days' items, then absent, leave, weekly off, exceptions", () => {
    expect(kpiStatusItems(k, { today: true, past: false }).map((i) => i.key)).toEqual(["checked_in", "checked_out", "yet_to_check_in", "absent", "leave", "weekly_off", "exceptions"]);
    expect(kpiStatusItems(k, { today: false, past: true }).map((i) => i.key)).toEqual(["present", "missed_check_out", "missed_check_in", "absent", "leave", "weekly_off", "exceptions"]);
  });
});
