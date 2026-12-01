import { describe, expect, it } from "vitest";
import { DEFAULT_THRESHOLDS } from "@/config/thresholds";
import { buildDataset, type Dataset } from "./dataset";
import { deriveFuelEvents, fuelDays, levelAt } from "./fuel";
import { isValidPlate } from "./plates";
import { deriveSignals } from "./signals";
import { DAY, MINUTE, historyDayStarts } from "./time";
import { deriveWeighbridge } from "./weighbridge";

// Saturday 28 Nov 2026. The doc's "today" counts must hold at any demo time from mid-morning on.
const TIMES = [
  new Date(2026, 10, 28, 9, 30),
  new Date(2026, 10, 28, 11, 30),
  new Date(2026, 10, 28, 16, 45),
  new Date(2026, 10, 30, 10, 15), // a Monday, after a Sunday
];

const cache = new Map<number, Dataset>();
function data(now: Date): Dataset {
  const k = now.getTime();
  if (!cache.has(k)) cache.set(k, buildDataset(now));
  return cache.get(k)!;
}

const count = <T>(xs: readonly T[], f: (x: T) => boolean) => xs.filter(f).length;

describe("master data (doc section 7)", () => {
  const d = data(TIMES[1]);
  const v = d.master.vehicles;

  it("has 50 vehicles: 35 GPS-fitted, 15 without GPS", () => {
    expect(v).toHaveLength(50);
    expect(count(v, (x) => x.fitment === "fitted")).toBe(35);
    expect(count(v, (x) => x.fitment !== "fitted")).toBe(15);
    expect(count(v, (x) => x.ownership === "vendor")).toBe(12);
    expect(new Set(v.map((x) => x.id)).size).toBe(50);
    expect(v.every((x) => isValidPlate(x.plate))).toBe(true);
  });

  it("has 28 online (18 moving, 10 stopped/idle) and 7 offline", () => {
    expect(count(v, (x) => x.status === "moving")).toBe(18);
    expect(count(v, (x) => x.status === "stopped" || x.status === "idle")).toBe(10);
    expect(count(v, (x) => x.status === "offline")).toBe(7);
    expect(count(v, (x) => x.fitment === "fitted" && x.status !== "offline")).toBe(28);
    expect(v.filter((x) => x.fitment !== "fitted").every((x) => x.status === "no_gps")).toBe(true);
  });

  it("has 115 people: 80 employees, 35 third-party, 45 drivers", () => {
    const p = d.master.people;
    expect(p).toHaveLength(115);
    expect(count(p, (x) => x.category === "employee")).toBe(80);
    expect(count(p, (x) => x.category === "third_party")).toBe(35);
    expect(count(p, (x) => x.isDriver)).toBe(45);
    expect(new Set(p.map((x) => x.name)).size).toBe(115);
    expect(p.every((x) => /x/.test(x.mobile))).toBe(true);
  });

  it("has the devices: 35 GPS trackers, 20 fuel sensors, 7 attendance (1 offline), 3 ANPR, 3 indicators", () => {
    const dev = d.master.devices;
    expect(count(dev, (x) => x.type === "gps_tracker")).toBe(35);
    expect(count(dev, (x) => x.type === "fuel_sensor")).toBe(20);
    expect(count(dev, (x) => x.type === "attendance")).toBe(7);
    expect(count(dev, (x) => x.type === "attendance" && x.status === "offline")).toBe(1);
    expect(count(dev, (x) => x.type === "anpr_camera")).toBe(3);
    expect(count(dev, (x) => x.type === "weighbridge")).toBe(3);
  });

  it("is the same on every build", () => {
    const again = buildDataset(TIMES[1]);
    expect(again.master.people.map((p) => p.name)).toEqual(d.master.people.map((p) => p.name));
    expect(again.trips.map((t) => t.id)).toEqual(d.trips.map((t) => t.id));
  });
});

describe.each(TIMES)("today's data at %s", (now) => {
  const d = data(now);
  const nowMs = now.getTime();
  const today = d.todayStart;

  it("trips: moving vehicles are on a trip now, nobody else is, and trips never overlap", () => {
    for (const v of d.master.vehicles) {
      const vt = d.trips.filter((t) => t.vehicleId === v.id);
      if (v.fitment !== "fitted") {
        expect(vt).toHaveLength(0);
        continue;
      }
      const live = vt.filter((t) => t.status === "in_progress");
      expect(live.length).toBe(v.status === "moving" ? 1 : 0);
      if (v.status === "moving") expect(live[0].start <= nowMs && live[0].end > nowMs).toBe(true);
      for (let i = 1; i < vt.length; i++) expect(vt[i].start).toBeGreaterThanOrEqual(vt[i - 1].end);
      if (v.status === "offline") {
        const cutoff = nowMs - (v.offlineForMin ?? 0) * MINUTE;
        expect(vt.every((t) => t.end <= cutoff)).toBe(true);
      }
      expect(vt.every((t) => t.start <= nowMs)).toBe(true);
    }
  });

  it("fuel: exactly 12 events today, 6 refuels, 3 drops, 3 low fuel", () => {
    const events = deriveFuelEvents(d.fuel, d.master.vehicles, d.trips, DEFAULT_THRESHOLDS).filter((e) => e.time >= today);
    expect(count(events, (e) => e.type === "refuel")).toBe(6);
    expect(count(events, (e) => e.type === "drop")).toBe(3);
    expect(count(events, (e) => e.type === "low_fuel")).toBe(3);
    expect(events.every((e) => e.time <= nowMs)).toBe(true);
    // One big night-time drop, for the demo story.
    expect(events.some((e) => e.type === "drop" && e.amountL >= 40 && new Date(e.time).getHours() < 5)).toBe(true);
  });

  it("fuel: levels stay inside the tank, and every day balances", () => {
    const days = historyDayStarts(now);
    for (const f of d.fuel.byVehicle.values()) {
      for (const p of f.points) {
        expect(p.litres).toBeGreaterThanOrEqual(0);
        expect(p.litres).toBeLessThanOrEqual(f.tankL);
      }
      for (let i = 1; i < f.points.length; i++) expect(f.points[i].t).toBeGreaterThanOrEqual(f.points[i - 1].t);
      for (const fd of fuelDays(f, days, nowMs)) {
        expect(fd.openingL + fd.refuelledL - fd.consumedL - fd.droppedL).toBeCloseTo(fd.closingL, -0.5);
      }
      expect(levelAt(f.points, f.reportingUntil)).toBeGreaterThan(0);
    }
  });

  it("weighbridge: 42 weighments today (Unit 2: 20, Unit 1: 14, Unit 5: 8)", () => {
    const w = d.weighbridge.weighments.filter((x) => x.first.time >= today);
    expect(w).toHaveLength(42);
    expect(count(w, (x) => x.siteId === "unit-2")).toBe(20);
    expect(count(w, (x) => x.siteId === "unit-1")).toBe(14);
    expect(count(w, (x) => x.siteId === "unit-5")).toBe(8);
    expect(w.every((x) => x.first.time <= nowMs && (!x.second || x.second.time <= nowMs))).toBe(true);
    expect(new Set(d.weighbridge.weighments.map((x) => x.id)).size).toBe(d.weighbridge.weighments.length);
  });

  it("weighbridge: an Ardee vehicle is never weighed while it's out on a trip", () => {
    const byVehicle = new Map<string, typeof d.trips>();
    for (const t of d.trips) byVehicle.set(t.vehicleId, [...(byVehicle.get(t.vehicleId) ?? []), t]);
    for (const w of d.weighbridge.weighments) {
      const trips = byVehicle.get(w.plate);
      if (!trips) continue;
      const end = w.second?.time ?? w.first.time;
      const clash = trips.find((t) => t.status !== "cancelled" && t.start < end && w.first.time < t.end);
      expect(clash, `${w.id} ${w.plate}`).toBeUndefined();
    }
  });

  it("weighbridge: a vehicle is never on two weighments at once, and few are unregistered", () => {
    const byPlate = new Map<string, typeof d.weighbridge.weighments>();
    for (const w of d.weighbridge.weighments) byPlate.set(w.plate, [...(byPlate.get(w.plate) ?? []), w]);
    for (const [plate, list] of byPlate) {
      const spans = list.map((w) => [w.first.time, w.second?.time ?? w.first.time] as const).sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < spans.length; i++) expect(spans[i][0], plate).toBeGreaterThan(spans[i - 1][1]);
    }
    // Few outside trucks: under 20% from late morning. Early on, 42 weighments in a short window need more of them,
    // all the more because the two live-demo vehicles sit today out.
    const known = new Set(d.master.vehicles.map((v) => v.id));
    const todays = d.weighbridge.weighments.filter((w) => w.first.time >= today);
    const share = todays.filter((w) => !known.has(w.plate)).length / todays.length;
    expect(share).toBeLessThanOrEqual(now.getHours() >= 11 ? 0.2 : 0.5);
  });

  it("weighbridge: the live-demo vehicles have no weighment yet today", () => {
    const todays = d.weighbridge.weighments.filter((w) => w.first.time >= today);
    expect(todays.filter((w) => w.plate === "TS12UE0199" || w.plate === "TS09UC5336")).toHaveLength(0);
  });

  it("weighbridge: links most reads, has all three classes and exactly one weighment open too long", () => {
    const view = deriveWeighbridge(d.weighbridge.detections, d.weighbridge.weighments, d.master.vehicles, new Set(), DEFAULT_THRESHOLDS, nowMs);
    const linked = count(view.weighments, (w) => w.linkedDetectionIds.length > 0);
    expect(linked / view.weighments.length).toBeGreaterThan(0.95);
    const classes = new Set(view.weighments.map((w) => w.cls));
    expect(classes).toEqual(new Set(["ardee", "vendor", "unregistered"]));
    expect(count(view.weighments, (w) => w.exceptions.includes("open_too_long"))).toBe(1);
    expect(count(view.weighments, (w) => w.exceptions.includes("overload"))).toBeGreaterThan(0);
  });

  it("attendance: today's numbers reconcile with the roster", () => {
    const todayRecs = d.attendance.filter((a) => a.dayStart === today);
    expect(todayRecs).toHaveLength(115);
    const rostered = todayRecs.filter((a) => a.status !== "weekly_off" && a.status !== "leave");
    const parts = ["checked_in", "checked_out", "yet_to_check_in", "absent"].map((s) => count(rostered, (a) => a.status === s));
    expect(parts.reduce((a, b) => a + b, 0)).toBe(rostered.length);
    // Unit 4's device is offline: nothing from today has synced.
    expect(todayRecs.filter((a) => a.hubId === "unit-4" && a.checkIn !== undefined)).toHaveLength(0);
    expect(d.attendance.filter((a) => a.dayStart < today).every((a) => !["checked_in", "checked_out", "yet_to_check_in"].includes(a.status))).toBe(true);
  });

  it("signals: every fuel event and offline device has one, and ids are unique", () => {
    const th = DEFAULT_THRESHOLDS;
    const fuelEvents = deriveFuelEvents(d.fuel, d.master.vehicles, d.trips, th);
    const wb = deriveWeighbridge(d.weighbridge.detections, d.weighbridge.weighments, d.master.vehicles, new Set(), th, nowMs);
    const days = historyDayStarts(now);
    const signals = deriveSignals({
      generatedAt: d.generatedAt,
      todayStart: today,
      vehicles: d.master.vehicles,
      people: d.master.people,
      devices: d.master.devices,
      trips: d.trips,
      attendance: d.attendance,
      fuelEvents,
      fuelDays: [...d.fuel.byVehicle.values()].flatMap((f) => fuelDays(f, days, nowMs)),
      wb,
      th,
    });
    expect(new Set(signals.map((s) => s.id)).size).toBe(signals.length);
    expect(count(signals, (s) => s.category === "fuel" && ["fuel.refuel", "fuel.drop", "fuel.low"].includes(s.type))).toBe(fuelEvents.length);
    expect(count(signals, (s) => s.type === "gps.device_offline")).toBe(7);
    expect(count(signals, (s) => s.type === "att.device_offline")).toBe(1);
    expect(count(signals, (s) => s.type === "fuel.sensor_offline")).toBe(5);
    // Informational signals are today-only and already closed.
    expect(signals.filter((s) => s.severity === "low" && s.type !== "fuel.refuel").every((s) => s.time >= today - DAY && s.baseStatus === "resolved")).toBe(true);
  });
});
