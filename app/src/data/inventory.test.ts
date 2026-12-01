import { describe, expect, it } from "vitest";
import { startOfDay } from "date-fns";
import { SITES, getSite } from "@/config/sites";
import { buildDataset } from "./dataset";
import { BARREL_L, bunkStockAt, bunkViews, buildInventory, deriveInventorySignals, deriveOpsInventorySignals, isVarianceFlag, partStock, stockKey, stockStatus } from "./inventory";

const NOW = new Date(2026, 10, 28, 11, 30);
const data = buildDataset(NOW);
const inv = buildInventory(data.master.vehicles, data.trips, data.fuel, NOW, data.master.people);
const now = NOW.getTime();

describe("fuel inventory", () => {
  it("has a fuel store at Units 1–6 and none at Unit 7: barrels at Units 4 and 6, tanks elsewhere", () => {
    expect(inv.bunks.map((b) => b.siteId)).toEqual(["unit-1", "unit-2", "unit-3", "unit-4", "unit-5", "unit-6"]);
    expect(inv.bunks.filter((b) => b.storage === "barrels").map((b) => b.siteId)).toEqual(["unit-4", "unit-6"]);
    for (const b of inv.bunks.filter((x) => x.storage === "barrels")) {
      expect(b.name).toBe(`${getSite(b.siteId).name} fuel storage`);
      expect(b.capacityL % (b.barrelL ?? BARREL_L)).toBe(0);
    }
  });

  it("delivers whole barrels to a barrel store", () => {
    for (const b of inv.bunks.filter((x) => x.storage === "barrels")) {
      const receipts = inv.fuelMoves.filter((m) => m.bunkId === b.id && m.kind === "receipt");
      for (const m of receipts) expect(m.litres % (b.barrelL ?? BARREL_L)).toBe(0);
    }
  });

  it("issues the sensor vehicles' own refuels at their hub's fuel storage, litre for litre (give or take the meter)", () => {
    for (const m of inv.fuelMoves.filter((x) => x.sensorL !== undefined)) {
      expect(m.kind).toBe("issue");
      expect(Math.abs(m.litres - m.sensorL!) / m.sensorL!).toBeLessThan(0.09);
    }
    const sensorRefuelsAtBunk = [...data.fuel.byVehicle.values()].flatMap((f) => {
      const v = data.master.vehicles.find((x) => x.id === f.vehicleId)!;
      const bunk = inv.bunks.find((b) => b.siteId === v.homeSiteId);
      // The fuel module calls every site's refuel point "Unit N fuel storage", whether it is a tank or barrels.
      return f.refuels.filter((r) => bunk && r.location === `${getSite(v.homeSiteId).name} fuel storage` && r.t >= inv.fuelMoves[0].time - 1 && r.t <= now);
    });
    expect(inv.fuelMoves.filter((m) => m.sensorL !== undefined).length).toBe(sensorRefuelsAtBunk.length);
  });

  it("never lets a bunk run dry or overflow", () => {
    for (const b of inv.bunks) {
      for (const m of inv.fuelMoves.filter((x) => x.bunkId === b.id)) {
        const s = bunkStockAt(b, inv.openingFuel[b.id], inv.fuelMoves, m.time);
        expect(s).toBeGreaterThanOrEqual(0);
        expect(s).toBeLessThanOrEqual(b.capacityL * 1.0001);
      }
    }
  });

  it("gets tanker deliveries with supplier, invoice and rate, and nothing in the future", () => {
    const receipts = inv.fuelMoves.filter((m) => m.kind === "receipt");
    expect(receipts.length).toBeGreaterThan(10);
    for (const m of receipts) expect(m).toMatchObject({ supplier: expect.any(String), invoice: expect.any(String), ratePerL: expect.any(Number) });
    expect(inv.fuelMoves.every((m) => m.time <= now)).toBe(true);
  });

  it("closing = opening + receipts − issues, and the bunk view agrees", () => {
    const views = bunkViews(inv.bunks, inv.openingFuel, inv.fuelMoves, now);
    for (const v of views) {
      const mine = inv.fuelMoves.filter((m) => m.bunkId === v.id);
      const calc = inv.openingFuel[v.id] + mine.filter((m) => m.kind === "receipt").reduce((s, m) => s + m.litres, 0) - mine.filter((m) => m.kind === "issue").reduce((s, m) => s + m.litres, 0);
      expect(v.stockL).toBeCloseTo(calc, 0);
      expect(v.pct).toBe(Math.round((v.stockL / v.capacityL) * 100));
    }
  });

  it("flags a few meter-over-sensor variances to review", () => {
    const flagged = inv.fuelMoves.filter((m) => isVarianceFlag(m));
    expect(flagged.length).toBeGreaterThan(0);
    expect(flagged.length).toBeLessThan(inv.fuelMoves.filter((m) => m.sensorL !== undefined).length * 0.15);
  });
});

describe("parts inventory", () => {
  const stock = partStock(inv.openingParts, inv.partMoves, now);

  it("never goes below zero at any hub", () => {
    for (const p of inv.parts) {
      for (const s of SITES) {
        let q = inv.openingParts[stockKey(p.id, s.id)];
        for (const m of inv.partMoves.filter((x) => x.partId === p.id && x.siteId === s.id).sort((a, b) => a.time - b.time)) {
          q += m.kind === "issue" ? -m.qty : m.qty;
          expect(q).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });

  it("issues parts to real Ardee vehicles at their home hub, and only parts that fit them", () => {
    const issues = inv.partMoves.filter((m) => m.kind === "issue");
    expect(issues.length).toBeGreaterThan(50);
    for (const m of issues) {
      const v = data.master.vehicles.find((x) => x.id === m.vehicleId)!;
      expect(v.ownership).toBe("ardee");
      expect(m.siteId).toBe(v.homeSiteId);
      expect(inv.parts.find((p) => p.id === m.partId)!.fits).toContain(v.category);
    }
  });

  it("has oil changes from the km driven", () => {
    expect(inv.partMoves.some((m) => m.partId === "p-engine-oil" && m.note === "10,000 km service")).toBe(true);
  });

  it("has receipts with a PO and vendor, and some stock below minimum right now (to show)", () => {
    for (const m of inv.partMoves.filter((x) => x.kind === "receipt")) expect(m).toMatchObject({ poNo: expect.any(String), vendor: expect.any(String) });
    const low = inv.parts.flatMap((p) => SITES.map((s) => stockStatus(stock.get(stockKey(p.id, s.id)) ?? 0, p.minStock))).filter((x) => x !== "ok");
    expect(low.length).toBeGreaterThan(0);
  });

  it("signals link to Bunk stock and Workshop Stores, and call a low bunk a fuel store", () => {
    const sig = deriveInventorySignals(inv.bunks, inv.openingFuel, inv.fuelMoves, inv.parts, inv.openingParts, inv.partMoves, (id) => id, now);
    for (const s of sig.filter((x) => x.type === "inv.bunk_reorder")) {
      expect(["Fuel storage below reorder level", "Fuel storage critically low"]).toContain(s.title);
      expect(s.link).toBe("/fuel-energy?tab=bunks");
    }
    for (const s of sig.filter((x) => x.type === "inv.variance")) expect(s.link).toBe("/fuel-energy?tab=bunks");
  });

  it("fuel variances follow the alert rule: open today or yesterday, closed in the daily review before that", () => {
    const sig = deriveInventorySignals(inv.bunks, inv.openingFuel, inv.fuelMoves, inv.parts, inv.openingParts, inv.partMoves, (id) => id, now);
    const recentFrom = startOfDay(now).getTime() - 86_400_000;
    const variances = sig.filter((x) => x.type === "inv.variance");
    expect(variances.some((s) => s.time < recentFrom)).toBe(true);
    for (const s of variances) expect(s.baseStatus).toBe(s.time >= recentFrom ? "open" : "resolved");
    const parts = sig.filter((x) => x.type === "inv.part_low");
    for (const s of parts) expect(s.link).toBe("/workshop");
    expect(sig.some((s) => s.link?.includes("tab=fuel") || s.link?.includes("tab=parts"))).toBe(false);
  });

  it("is the same every time for the same moment", () => {
    const again = buildInventory(data.master.vehicles, data.trips, data.fuel, NOW);
    expect(again.partMoves.length).toBe(inv.partMoves.length);
    expect(again.fuelMoves.length).toBe(inv.fuelMoves.length);
  });
});

describe("operations inventory", () => {
  it("issues supplies to departments (and people) at their hub", () => {
    const issues = inv.opsMoves.filter((m) => m.kind === "issue");
    expect(issues.length).toBeGreaterThan(50);
    for (const m of issues) {
      expect(m.department).toEqual(expect.any(String));
      expect(m.vehicleId).toBeUndefined();
      if (m.personId) expect(data.master.people.find((p) => p.id === m.personId)?.hubId).toBe(m.siteId);
    }
  });

  it("emits low / out-of-stock signals linking to Inventory", () => {
    const sig = deriveOpsInventorySignals(inv.opsItems, inv.openingOps, inv.opsMoves, now);
    for (const s of sig) {
      expect(s.type).toBe("inv.ops_low");
      expect(s.id).toMatch(/^inv\.ops_low:o-[^|]+\|unit-\d$/);
      expect(s.link).toBe("/inventory");
      expect(s.title).toMatch(/^(Low stock|Out of stock): /);
    }
  });
});
