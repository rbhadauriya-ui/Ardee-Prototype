import { describe, expect, it } from "vitest";
import { DEFAULT_THRESHOLDS } from "@/config/thresholds";
import { buildDataset } from "@/data/dataset";
import type { Trip } from "@/data/types";
import { deriveWeighbridge, type WeighmentView } from "@/data/weighbridge";
import { getSite } from "@/config/sites";
import { hubPlace } from "@/data/places";
import { tripLoads } from "./trip-load";

const H = 3_600_000;
const place = { label: "x", lat: 0, lng: 0 };
const trip = (id: string, start: number, end: number, status: Trip["status"] = "completed"): Trip => ({
  id,
  vehicleId: "V1",
  siteId: "unit-2",
  start,
  end,
  from: place,
  to: place,
  km: 10,
  maxSpeedKmh: 40,
  status,
});
const ticket = (id: string, direction: "inward" | "outward", first: number, second?: number): WeighmentView => ({
  id,
  siteId: "unit-2",
  plate: "V1",
  vehicleId: "V1",
  direction,
  first: { time: first, kg: direction === "outward" ? 9_000 : 21_000 },
  second: second === undefined ? undefined : { time: second, kg: direction === "outward" ? 21_000 : 9_000 },
  netKg: second === undefined ? undefined : 12_000,
  material: "MS plates",
  detectionIds: [],
  cls: "ardee",
  status: second === undefined ? "in_progress" : "completed",
  exceptions: [],
  linkedDetectionIds: [],
});
const name = () => ({ name: "Unit 2", hubLabel: "x" });

describe("loaded / empty from weighbridge tickets", () => {
  const trips = [trip("A", 0, 1 * H), trip("B", 3 * H, 4 * H), trip("C", 6 * H, 7 * H)];

  it("outward (loading): the trip before arrived empty, the trip after left loaded", () => {
    const m = tripLoads(trips, [ticket("W", "outward", 1.5 * H, 2 * H)], name);
    expect(m.get("A")!.state).toBe("empty");
    expect(m.get("B")).toMatchObject({ state: "loaded", netKg: 12_000, material: "MS plates", ticketId: "W" });
    expect(m.get("C")!.state).toBe("unknown");
  });

  it("inward (delivery): the trip before arrived loaded, the trip after left empty", () => {
    const m = tripLoads(trips, [ticket("W", "inward", 1.5 * H, 2 * H)], name);
    expect(m.get("A")).toMatchObject({ state: "loaded", netKg: 12_000 });
    expect(m.get("B")!.state).toBe("empty");
  });

  it("an open ticket (first weight only) tags only the trip that came in", () => {
    const m = tripLoads(trips, [ticket("W", "outward", 1.5 * H)], name);
    expect(m.get("A")!.state).toBe("empty");
    expect(m.get("B")!.state).toBe("unknown");
  });

  it("what a trip left with beats what it arrived with", () => {
    // B left loaded (W1), and W2 says it arrived empty: the departure (loaded) wins.
    const m = tripLoads(trips, [ticket("W1", "outward", 1.5 * H, 2 * H), ticket("W2", "outward", 4.5 * H, 5 * H)], name);
    expect(m.get("B")!.state).toBe("loaded");
    expect(m.get("C")!.state).toBe("loaded");
  });

  it("needs the trip to start or end at the weighbridge's hub", () => {
    const away = { label: "Vizag Port", lat: 0, lng: 0 };
    const t2 = [{ ...trip("A", 0, 1 * H), to: away }, { ...trip("B", 3 * H, 4 * H), from: away }];
    const m = tripLoads(t2, [ticket("W", "outward", 1.5 * H, 2 * H)], name);
    expect(m.get("A")!.state).toBe("unknown");
    expect(m.get("B")!.state).toBe("unknown");
  });

  it("needs the trips close in time to the weighing (not the next day)", () => {
    const m = tripLoads([trip("A", 0, 1 * H), trip("B", 30 * H, 31 * H)], [ticket("W", "outward", 3 * H, 3.5 * H)], name);
    expect(m.get("A")!.state).toBe("unknown"); // weighed 2 h after arriving
    expect(m.get("B")!.state).toBe("unknown"); // left 26 h after the second weight
  });

  it("ignores a ticket that overlaps a trip, and leaves cancelled trips untagged", () => {
    const m = tripLoads([trip("A", 0, 3 * H), trip("X", 4 * H, 4.1 * H, "cancelled")], [ticket("W", "outward", 1 * H, 2 * H)], name);
    expect(m.get("A")!.state).toBe("unknown");
    expect(m.get("X")!.basis).toMatch(/Cancelled/);
  });
});

describe("on the generated sample data", () => {
  const NOW = new Date(2026, 10, 28, 11, 30);
  const data = buildDataset(NOW);
  const wb = deriveWeighbridge(data.weighbridge.detections, data.weighbridge.weighments, data.master.vehicles, new Set(), DEFAULT_THRESHOLDS, NOW.getTime());
  const hubOf = (id: WeighmentView["siteId"]) => ({ name: getSite(id).name, hubLabel: hubPlace(id).label });
  const m = tripLoads(data.trips, wb.weighments, hubOf);

  it("tags every trip, with loaded and empty trips present", () => {
    expect(m.size).toBe(data.trips.length);
    const states = [...m.values()].map((l) => l.state);
    expect(states.filter((s) => s === "loaded").length).toBeGreaterThan(100);
    expect(states.filter((s) => s === "empty").length).toBeGreaterThan(100);
  });

  it("only tags trips of vehicles based at a weighbridge unit", () => {
    for (const t of data.trips) {
      const l = m.get(t.id)!;
      if (l.state !== "unknown") expect(["unit-1", "unit-2", "unit-5"]).toContain(t.siteId);
    }
  });

  it("a tagged trip starts or ends at the hub of its ticket's weighbridge", () => {
    const byId = new Map(wb.weighments.map((w) => [w.id, w]));
    for (const t of data.trips) {
      const l = m.get(t.id)!;
      if (!l.ticketId) continue;
      const hub = hubPlace(byId.get(l.ticketId)!.siteId).label;
      expect(l.basis.startsWith("Left") ? t.from.label : t.to.label).toBe(hub);
    }
  });

  it("a tagged trip is within hours of its ticket", () => {
    const byId = new Map(wb.weighments.map((w) => [w.id, w]));
    for (const t of data.trips) {
      const l = m.get(t.id)!;
      if (!l.ticketId) continue;
      const w = byId.get(l.ticketId)!;
      if (l.basis.startsWith("Left")) expect(t.start - w.second!.time).toBeLessThanOrEqual(4 * H);
      else expect(w.first.time - t.end).toBeLessThanOrEqual(1 * H);
    }
  });

  it("every loaded trip points at a completed ticket of the same vehicle with a net weight", () => {
    const byId = new Map(wb.weighments.map((w) => [w.id, w]));
    for (const t of data.trips) {
      const l = m.get(t.id)!;
      if (l.state !== "loaded") continue;
      const w = byId.get(l.ticketId!)!;
      expect(w.vehicleId).toBe(t.vehicleId);
      expect(l.netKg).toBe(w.netKg);
    }
  });
});
