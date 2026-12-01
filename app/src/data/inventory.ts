import { startOfDay } from "date-fns";
import { SITES, getSite, type SiteId } from "@/config/sites";
import type { FuelData } from "./fuel";
import { chance, float, int, pick, rng, type Rng } from "./random";
import { DAY, HOUR, MINUTE, atHour, dayKey, historyDayStarts } from "./time";
import type { Person, Signal, Trip, Vehicle, VehicleCategory } from "./types";

/*
 * Inventory sample data: diesel in the hubs' fuel storage, and maintenance spares at
 * the hubs, over the same 90 days as everything else.
 *
 * Fuel: what a bunk issues is what vehicles take in. For the 20 vehicles with
 * a fuel sensor these are their own refuels at "Unit N fuel storage" (so the
 * Fuel & Energy page and this ledger agree); the other GPS vehicles refuel at
 * the bunk as their trips burn diesel. Tankers top a bunk up when it runs low.
 * Each issue keeps what the bunk's meter dispensed and, where there is a
 * sensor, what the vehicle saw go in, so the two can be reconciled.
 *
 * Parts: a catalogue of common spares. Issues follow the kilometres each
 * vehicle drove (oil change every 10,000 km, filters, brakes, tyres) plus
 * small consumables; purchase receipts arrive a few days after stock falls
 * below its minimum. Unit 7 has no bunk (it uses an outside pump).
 *
 * Everything here is seeded, so the same day always gives the same data.
 */

// ------------------------------------------------------------------- types --

export type FuelStorage = "tank" | "barrels";

/** A site's diesel store: a tank (the bunk) or a barrel store of drums. */
export interface Bunk {
  id: string;
  siteId: SiteId;
  name: string;
  storage: FuelStorage;
  /** Litres per barrel (barrel stores only). */
  barrelL?: number;
  capacityL: number;
  /** Reorder when stock falls below this share of capacity. */
  reorderPct: number;
}

export const BARREL_L = 200;

/**
 * "Unit 2 fuel storage": the same name the fuel module gives a refuel there, so one place has one
 * name on every screen. Whether it is a tank or barrels is shown beside it (storageLabel).
 */
export function storeName(siteName: string): string {
  return `${siteName} fuel storage`;
}

/** Barrels in a barrel store (to the nearest barrel, matching the litres shown), or undefined for a tank. */
export function barrelsOf(b: Pick<Bunk, "storage" | "barrelL">, litres: number): number | undefined {
  return b.storage === "barrels" ? Math.round(litres / (b.barrelL ?? BARREL_L)) : undefined;
}

export interface FuelMove {
  id: string;
  bunkId: string;
  kind: "receipt" | "issue";
  time: number;
  /** Receipt: litres delivered. Issue: litres the bunk's meter dispensed. */
  litres: number;
  vehicleId?: string;
  /** Issue: litres the vehicle's fuel sensor saw go in (no sensor: undefined). */
  sensorL?: number;
  supplier?: string;
  invoice?: string;
  ratePerL?: number;
}

export interface PartCategory {
  id: string;
  name: string;
}

export type PartUnit = "pcs" | "L" | "set";

export interface Part {
  id: string;
  partNo: string;
  name: string;
  categoryId: string;
  unit: PartUnit;
  /** Rupees per unit. */
  unitCost: number;
  fits: VehicleCategory[];
  /** Minimum stock at each hub. */
  minStock: number;
  reorderQty: number;
}

export type PartMoveKind = "receipt" | "issue" | "adjust";

export interface PartMove {
  id: string;
  partId: string;
  siteId: SiteId;
  kind: PartMoveKind;
  time: number;
  /** Receipt / issue: a positive quantity. Adjust: + or −. */
  qty: number;
  vehicleId?: string;
  jobCard?: string;
  mechanic?: string;
  poNo?: string;
  vendor?: string;
  note?: string;
  /** Operations items: issued to a department, and to a person in it if known. */
  department?: string;
  personId?: string;
  /** Added during the demo. */
  live?: boolean;
}

export interface InventoryData {
  generatedAt: number;
  bunks: Bunk[];
  /** Stock in each bunk at the start of the 90 days. */
  openingFuel: Record<string, number>;
  fuelMoves: FuelMove[];
  categories: PartCategory[];
  parts: Part[];
  /** Stock of each part at each hub at the start of the 90 days, keyed `${partId}|${siteId}`. */
  openingParts: Record<string, number>;
  partMoves: PartMove[];
  /** Operations inventory (plant and site supplies), same shapes; `fits` is empty. */
  opsCategories: PartCategory[];
  opsItems: Part[];
  openingOps: Record<string, number>;
  opsMoves: PartMove[];
}

export const stockKey = (partId: string, siteId: SiteId) => `${partId}|${siteId}`;

// ------------------------------------------------------------- reference --

/** Units with a diesel store; Unit 7 refuels at an outside pump. Sized for two to three weeks of use. */
const BUNK_CAPACITY: Partial<Record<SiteId, number>> = {
  "unit-1": 3_000,
  "unit-2": 5_000,
  "unit-3": 3_000,
  "unit-4": 1_600,
  "unit-5": 3_000,
  "unit-6": 2_000,
};
/** The two smallest hubs keep diesel in 200 L barrels rather than a tank. */
const BARREL_SITES: ReadonlySet<SiteId> = new Set<SiteId>(["unit-4", "unit-6"]);

/** Made-up bulk diesel suppliers (sample data). */
export const FUEL_SUPPLIERS = ["Sri Venkateshwara Fuels (bulk)", "Deccan Petro Distributors", "Coastal Diesel Supply Co."] as const;
/** Made-up spares vendors (sample data). */
const PART_VENDORS = ["Sri Sai Auto Spares", "Deccan Motor Parts", "Vizag Auto Agencies", "Konkan Spares & Lubes"] as const;
const MECHANICS = ["R. Naik", "S. Yadav", "K. Reddy", "M. Shaikh", "P. Rao", "A. Patil"] as const;

/** Litres per km for vehicles without a fuel sensor (the fuel module uses its own for sensor vehicles). */
const L_PER_KM: Record<VehicleCategory, number> = { Trailer: 0.42, Truck: 0.3, Tipper: 0.36, DCM: 0.14, Bolero: 0.09, Pickup: 0.11, Crane: 0.25 };
const TANK_L: Record<VehicleCategory, number> = { Trailer: 400, Truck: 300, Tipper: 300, DCM: 120, Bolero: 60, Pickup: 70, Crane: 150 };

const HEAVY: VehicleCategory[] = ["Truck", "Trailer", "Tipper"];
const ALL: VehicleCategory[] = ["Truck", "Trailer", "Tipper", "DCM", "Bolero", "Pickup", "Crane"];

export const DEFAULT_CATEGORIES: PartCategory[] = [
  { id: "cat-tyres", name: "Tyres" },
  { id: "cat-batteries", name: "Batteries" },
  { id: "cat-filters", name: "Filters" },
  { id: "cat-brakes", name: "Brakes" },
  { id: "cat-lubes", name: "Lubricants & fluids" },
  { id: "cat-clutch", name: "Clutch & transmission" },
  { id: "cat-electrical", name: "Electrical" },
  { id: "cat-telematics", name: "Telematics spares" },
];

export const DEFAULT_PARTS: Part[] = [
  { id: "p-tyre-heavy", partNo: "TYR-1020", name: "Tyre 10.00-20 (heavy)", categoryId: "cat-tyres", unit: "pcs", unitCost: 18_500, fits: HEAVY, minStock: 4, reorderQty: 8 },
  { id: "p-tyre-lcv", partNo: "TYR-0716", name: "Tyre 7.00-16 (LCV)", categoryId: "cat-tyres", unit: "pcs", unitCost: 7_800, fits: ["DCM", "Pickup"], minStock: 2, reorderQty: 4 },
  { id: "p-tyre-suv", partNo: "TYR-2156", name: "Tyre 215/75 R15 (Bolero)", categoryId: "cat-tyres", unit: "pcs", unitCost: 6_200, fits: ["Bolero"], minStock: 2, reorderQty: 4 },
  { id: "p-tube", partNo: "TYR-T100", name: "Tube and flap set", categoryId: "cat-tyres", unit: "set", unitCost: 1_350, fits: HEAVY, minStock: 4, reorderQty: 10 },
  { id: "p-batt-150", partNo: "BAT-150", name: "Battery 12V 150Ah", categoryId: "cat-batteries", unit: "pcs", unitCost: 11_200, fits: [...HEAVY, "Crane"], minStock: 1, reorderQty: 3 },
  { id: "p-batt-80", partNo: "BAT-080", name: "Battery 12V 80Ah", categoryId: "cat-batteries", unit: "pcs", unitCost: 6_400, fits: ["DCM", "Bolero", "Pickup"], minStock: 1, reorderQty: 2 },
  { id: "p-oil-filter", partNo: "FLT-OIL-1", name: "Oil filter", categoryId: "cat-filters", unit: "pcs", unitCost: 650, fits: ALL, minStock: 4, reorderQty: 12 },
  { id: "p-air-filter", partNo: "FLT-AIR-1", name: "Air filter element", categoryId: "cat-filters", unit: "pcs", unitCost: 1_450, fits: ALL, minStock: 3, reorderQty: 8 },
  { id: "p-fuel-filter", partNo: "FLT-FUE-1", name: "Fuel filter", categoryId: "cat-filters", unit: "pcs", unitCost: 900, fits: ALL, minStock: 3, reorderQty: 8 },
  { id: "p-brake-liner", partNo: "BRK-LNR-H", name: "Brake liner set (heavy)", categoryId: "cat-brakes", unit: "set", unitCost: 4_200, fits: HEAVY, minStock: 2, reorderQty: 6 },
  { id: "p-brake-pad", partNo: "BRK-PAD-L", name: "Brake pad set (LCV / SUV)", categoryId: "cat-brakes", unit: "set", unitCost: 1_900, fits: ["DCM", "Bolero", "Pickup"], minStock: 2, reorderQty: 4 },
  { id: "p-brake-fluid", partNo: "BRK-FLD-4", name: "Brake fluid DOT 4", categoryId: "cat-brakes", unit: "L", unitCost: 420, fits: ALL, minStock: 4, reorderQty: 10 },
  { id: "p-engine-oil", partNo: "LUB-15W40", name: "Engine oil 15W-40", categoryId: "cat-lubes", unit: "L", unitCost: 310, fits: ALL, minStock: 60, reorderQty: 210 },
  { id: "p-grease", partNo: "LUB-GRS-3", name: "Chassis grease", categoryId: "cat-lubes", unit: "L", unitCost: 260, fits: ALL, minStock: 5, reorderQty: 15 },
  { id: "p-coolant", partNo: "LUB-CLT-1", name: "Coolant (ready mix)", categoryId: "cat-lubes", unit: "L", unitCost: 180, fits: ALL, minStock: 10, reorderQty: 30 },
  { id: "p-gear-oil", partNo: "LUB-EP90", name: "Gear oil EP-90", categoryId: "cat-lubes", unit: "L", unitCost: 290, fits: ALL, minStock: 10, reorderQty: 30 },
  { id: "p-clutch-plate", partNo: "CLT-PLT-H", name: "Clutch plate (heavy)", categoryId: "cat-clutch", unit: "pcs", unitCost: 9_800, fits: HEAVY, minStock: 1, reorderQty: 2 },
  { id: "p-clutch-cable", partNo: "CLT-CBL-L", name: "Clutch cable (LCV)", categoryId: "cat-clutch", unit: "pcs", unitCost: 650, fits: ["DCM", "Bolero", "Pickup"], minStock: 1, reorderQty: 3 },
  { id: "p-headlamp", partNo: "ELC-H4-24", name: "Headlamp bulb H4 24V", categoryId: "cat-electrical", unit: "pcs", unitCost: 240, fits: ALL, minStock: 6, reorderQty: 20 },
  { id: "p-wiper", partNo: "ELC-WPR-1", name: "Wiper blade", categoryId: "cat-electrical", unit: "pcs", unitCost: 380, fits: ALL, minStock: 4, reorderQty: 12 },
  { id: "p-fuse-kit", partNo: "ELC-FUS-K", name: "Fuse and relay kit", categoryId: "cat-electrical", unit: "set", unitCost: 520, fits: ALL, minStock: 2, reorderQty: 6 },
  { id: "p-gps-sim", partNo: "TEL-SIM-4G", name: "GPS tracker 4G SIM (1-year data)", categoryId: "cat-telematics", unit: "pcs", unitCost: 1_100, fits: ALL, minStock: 2, reorderQty: 6 },
  { id: "p-gps-harness", partNo: "TEL-HRN-1", name: "GPS tracker power harness", categoryId: "cat-telematics", unit: "pcs", unitCost: 850, fits: ALL, minStock: 1, reorderQty: 4 },
  { id: "p-fuel-probe", partNo: "TEL-FSP-1", name: "Fuel sensor probe", categoryId: "cat-telematics", unit: "pcs", unitCost: 7_500, fits: ALL, minStock: 1, reorderQty: 2 },
];

const OIL_L: Record<VehicleCategory, number> = { Trailer: 24, Truck: 18, Tipper: 20, DCM: 10, Bolero: 6, Pickup: 7, Crane: 14 };

/** km-based service items: [interval km, part for heavy, part for light, qty]. */
const SERVICE: { everyKm: number; parts: (c: VehicleCategory) => [string, number][] }[] = [
  { everyKm: 10_000, parts: (c) => [["p-engine-oil", OIL_L[c]], ["p-oil-filter", 1]] },
  { everyKm: 20_000, parts: () => [["p-air-filter", 1], ["p-fuel-filter", 1]] },
  { everyKm: 25_000, parts: (c) => [[HEAVY.includes(c) ? "p-brake-liner" : "p-brake-pad", 1], ["p-brake-fluid", 1]] },
  { everyKm: 40_000, parts: (c) => [[HEAVY.includes(c) ? "p-tyre-heavy" : c === "Bolero" ? "p-tyre-suv" : "p-tyre-lcv", 2]] },
];

// ------------------------------------------------------------------- build --

export function buildInventory(vehicles: readonly Vehicle[], trips: readonly Trip[], fuel: FuelData, now: Date, people: readonly Person[] = []): InventoryData {
  const nowMs = now.getTime();
  const days = historyDayStarts(now);
  const start = days[0];

  const bunks: Bunk[] = SITES.filter((s) => BUNK_CAPACITY[s.id]).map((s) => {
    const storage: FuelStorage = BARREL_SITES.has(s.id) ? "barrels" : "tank";
    return {
      id: `${storage === "barrels" ? "BRL" : "BNK"}-${s.name.replace(/\D/g, "")}`,
      siteId: s.id,
      name: storeName(s.name),
      storage,
      barrelL: storage === "barrels" ? BARREL_L : undefined,
      capacityL: BUNK_CAPACITY[s.id]!,
      reorderPct: 25,
    };
  });
  const bunkBySite = new Map(bunks.map((b) => [b.siteId, b]));
  const fuelMoves = buildFuelMoves(bunkBySite, vehicles, trips, fuel, start, nowMs);
  const openingFuel = Object.fromEntries(bunks.map((b) => [b.id, Math.round(b.capacityL * 0.7)]));
  const withReceipts = addTankers(bunks, openingFuel, fuelMoves, days, nowMs);

  const { openingParts, partMoves } = buildPartMoves(DEFAULT_PARTS, vehicles, trips, days, nowMs);
  const { openingOps, opsMoves } = buildOpsMoves(DEFAULT_OPS_ITEMS, people, days, nowMs);

  return {
    generatedAt: nowMs,
    bunks,
    openingFuel,
    fuelMoves: withReceipts,
    categories: DEFAULT_CATEGORIES,
    parts: DEFAULT_PARTS,
    openingParts,
    partMoves,
    opsCategories: DEFAULT_OPS_CATEGORIES,
    opsItems: DEFAULT_OPS_ITEMS,
    openingOps,
    opsMoves,
  };
}

function buildFuelMoves(
  bunkBySite: Map<SiteId, Bunk>,
  vehicles: readonly Vehicle[],
  trips: readonly Trip[],
  fuel: FuelData,
  start: number,
  nowMs: number,
): FuelMove[] {
  const moves: FuelMove[] = [];
  // Sensor vehicles: their own refuels at the hub's fuel storage.
  for (const f of fuel.byVehicle.values()) {
    const v = vehicles.find((x) => x.id === f.vehicleId);
    const bunk = v ? bunkBySite.get(v.homeSiteId) : undefined;
    if (!v || !bunk) continue;
    for (const rf of f.refuels) {
      if (rf.t < start || rf.t > nowMs || rf.location !== `${getSite(v.homeSiteId).name} fuel storage`) continue;
      const r = rng(`ardee:inv:meter:${v.id}:${rf.t}`);
      const sensorL = Math.round((rf.afterL - rf.beforeL) * 10) / 10;
      // The meter reads a hair off; now and then noticeably more than went in (to review).
      const over = chance(r, 0.05) ? float(r, 0.04, 0.08) : float(r, -0.008, 0.008);
      moves.push({ id: `FI-${v.id}-${rf.t}`, bunkId: bunk.id, kind: "issue", time: rf.t, litres: Math.round(sensorL * (1 + over) * 10) / 10, vehicleId: v.id, sensorL });
    }
  }
  // GPS vehicles without a sensor: refuel at the bunk when their (estimated) tank runs low after a trip home.
  const withSensor = new Set(fuel.byVehicle.keys());
  const byVehicle = new Map<string, Trip[]>();
  for (const t of trips) {
    if (t.status === "cancelled") continue;
    const list = byVehicle.get(t.vehicleId);
    if (list) list.push(t);
    else byVehicle.set(t.vehicleId, [t]);
  }
  for (const v of vehicles) {
    if (v.ownership !== "ardee" || v.fitment !== "fitted" || withSensor.has(v.id)) continue;
    const bunk = bunkBySite.get(v.homeSiteId);
    if (!bunk) continue;
    const r = rng(`ardee:inv:nosensor:${v.id}`);
    const tank = TANK_L[v.category];
    let level = tank * float(r, 0.5, 0.9);
    const hub = getSite(v.homeSiteId).name;
    for (const t of (byVehicle.get(v.id) ?? []).sort((a, b) => a.start - b.start)) {
      level -= t.km * L_PER_KM[v.category];
      const back = t.end + int(r, 10, 40) * MINUTE;
      if (level < tank * 0.3 && t.to.label.startsWith(hub) && back >= start && back <= nowMs) {
        const litres = Math.round((tank * float(r, 0.9, 0.98) - Math.max(0, level)) * 10) / 10;
        moves.push({ id: `FI-${v.id}-${back}`, bunkId: bunk.id, kind: "issue", time: back, litres, vehicleId: v.id });
        level += litres;
      }
      level = Math.max(level, tank * 0.05);
    }
  }
  return moves.sort((a, b) => a.time - b.time);
}

/** Tankers: a morning delivery when a bunk is near its reorder level, and an urgent one if it would run dry. */
function addTankers(bunks: readonly Bunk[], opening: Record<string, number>, issues: FuelMove[], days: readonly number[], nowMs: number): FuelMove[] {
  const out: FuelMove[] = [...issues];
  for (const b of bunks) {
    const r = rng(`ardee:inv:tanker:${b.id}`);
    const mine = issues.filter((m) => m.bunkId === b.id);
    let stock = opening[b.id];
    let i = 0;
    let seq = 0;
    const deliver = (t: number) => {
      // Barrel stores take whole barrels; tanks take round 500 L.
      const step = b.storage === "barrels" ? (b.barrelL ?? BARREL_L) : 500;
      const litres = Math.max(step, Math.floor((b.capacityL * float(r, 0.88, 0.95) - stock) / step) * step);
      out.push({
        id: `FR-${b.id}-${t}`,
        bunkId: b.id,
        kind: "receipt",
        time: t,
        litres,
        supplier: pick(r, FUEL_SUPPLIERS),
        invoice: `INV-${b.id.slice(4)}-${dayKey(t).replaceAll("-", "").slice(2)}-${String(++seq).padStart(2, "0")}`,
        ratePerL: Math.round(float(r, 89.4, 92.6) * 100) / 100,
      });
      stock += litres;
    };
    for (const day of days) {
      const morning = atHour(day, 7.5) + int(r, 0, 60) * MINUTE;
      // Morning check, before the day's first refuel.
      while (i < mine.length && mine[i].time < morning) stock -= mine[i++].litres;
      if (morning <= nowMs && stock < b.capacityL * (b.reorderPct / 100 + 0.1)) deliver(morning);
      const dayEnd = day + DAY;
      while (i < mine.length && mine[i].time < dayEnd) {
        const m = mine[i++];
        if (stock - m.litres < b.capacityL * 0.05) deliver(Math.max(m.time - int(r, 30, 90) * MINUTE, day + 6 * HOUR));
        stock -= m.litres;
      }
    }
  }
  return out.sort((a, b) => a.time - b.time);
}

function buildPartMoves(parts: readonly Part[], vehicles: readonly Vehicle[], trips: readonly Trip[], days: readonly number[], nowMs: number) {
  const r0 = rng("ardee:inv:parts:opening");
  const partsById = new Map(parts.map((p) => [p.id, p]));
  const ardee = vehicles.filter((v) => v.ownership === "ardee");
  const fitsHub = (p: Part, site: SiteId) => ardee.some((v) => v.homeSiteId === site && p.fits.includes(v.category));
  const openingParts: Record<string, number> = {};
  for (const p of parts) for (const s of SITES) openingParts[stockKey(p.id, s.id)] = fitsHub(p, s.id) ? Math.round(p.minStock * float(r0, 1.6, 3.2)) : 0;

  const issues: PartMove[] = [];
  let job = 0;
  const issue = (v: Vehicle, partId: string, qty: number, t: number, r: Rng, note?: string) =>
    issues.push({
      id: `PI-${v.id}-${partId}-${t}`,
      partId,
      siteId: v.homeSiteId,
      kind: "issue",
      time: t,
      qty,
      vehicleId: v.id,
      jobCard: `JC-${getSite(v.homeSiteId).name.replace(/\D/g, "")}-${String(++job).padStart(4, "0")}`,
      mechanic: pick(r, MECHANICS),
      note,
    });

  // km-based services for vehicles with trips.
  const kmBy = new Map<string, Trip[]>();
  for (const t of trips) {
    if (t.status === "cancelled") continue;
    const list = kmBy.get(t.vehicleId);
    if (list) list.push(t);
    else kmBy.set(t.vehicleId, [t]);
  }
  for (const v of ardee) {
    const r = rng(`ardee:inv:service:${v.id}`);
    // Each vehicle is somewhere in its service cycle when the 90 days start.
    const offset = SERVICE.map((s) => float(r, 0, s.everyKm));
    let km = 0;
    for (const t of (kmBy.get(v.id) ?? []).sort((a, b) => a.start - b.start)) {
      const before = km;
      km += t.km;
      SERVICE.forEach((s, k) => {
        if (Math.floor((before + offset[k]) / s.everyKm) !== Math.floor((km + offset[k]) / s.everyKm)) {
          const at = t.end + int(r, 30, 180) * MINUTE;
          if (at > nowMs) return;
          for (const [partId, qty] of s.parts(v.category)) if (partsById.get(partId)?.fits.includes(v.category)) issue(v, partId, qty, at, r, `${(s.everyKm / 1000).toFixed(0)},000 km service`);
        }
      });
    }
  }
  // Small consumables and the odd repair, any vehicle.
  for (const v of ardee) {
    const r = rng(`ardee:inv:misc:${v.id}`);
    for (const day of days) {
      const at = atHour(day, float(r, 9, 17));
      if (at > nowMs) break;
      const roll = r();
      if (roll < 0.012) issue(v, "p-headlamp", int(r, 1, 2), at, r, "Bulb replaced");
      else if (roll < 0.02) issue(v, "p-wiper", 2, at, r, "Wipers replaced");
      else if (roll < 0.03) issue(v, "p-grease", int(r, 1, 3), at, r, "Greasing");
      else if (roll < 0.037) issue(v, "p-coolant", int(r, 4, 10), at, r, "Coolant top-up");
      else if (roll < 0.04) issue(v, HEAVY.includes(v.category) || v.category === "Crane" ? "p-batt-150" : "p-batt-80", 1, at, r, "Battery failed");
      else if (roll < 0.043) issue(v, "p-fuse-kit", 1, at, r, "Electrical fault");
      else if (roll < 0.045 && v.gpsDeviceId) issue(v, "p-gps-sim", 1, at, r, "GPS tracker SIM fault");
      else if (roll < 0.0465 && v.fuelSensorId) issue(v, "p-fuel-probe", 1, at, r, "Fuel sensor probe replaced");
      else if (roll < 0.048 && HEAVY.includes(v.category)) issue(v, "p-clutch-plate", 1, at, r, "Clutch overhaul");
    }
  }

  return { openingParts, partMoves: replayReceipts(parts, issues, openingParts, days, nowMs, "ardee:inv:parts:receipts", PART_VENDORS, "PO") };
}

/**
 * Replays issues per item and hub, adding purchase receipts: an order when
 * stock falls below the minimum (arriving 2–5 days later), and an urgent one
 * if an issue would take stock below zero. Returns every move in the 90 days.
 */
function replayReceipts(
  items: readonly Part[],
  issues: readonly PartMove[],
  opening: Record<string, number>,
  days: readonly number[],
  nowMs: number,
  seed: string,
  vendors: readonly string[],
  poPrefix: string,
): PartMove[] {
  const start = days[0];
  const moves: PartMove[] = [];
  const r = rng(seed);
  let po = 0;
  for (const p of items) {
    for (const s of SITES) {
      const key = stockKey(p.id, s.id);
      let stock = opening[key];
      let pendingAt: number | undefined;
      let pendingQty = 0;
      const mine = issues.filter((m) => m.partId === p.id && m.siteId === s.id).sort((a, b) => a.time - b.time);
      const receive = (t: number, qty: number, urgent: boolean) => {
        moves.push({
          id: `${poPrefix}R-${p.id}-${s.id}-${t}`,
          partId: p.id,
          siteId: s.id,
          kind: "receipt",
          time: t,
          qty,
          poNo: `${poPrefix}-${String(++po).padStart(5, "0")}`,
          vendor: pick(r, vendors),
          note: urgent ? "Urgent purchase" : undefined,
        });
        stock += qty;
      };
      for (const m of mine) {
        if (pendingAt !== undefined && pendingAt <= m.time) {
          receive(pendingAt, pendingQty, false);
          pendingAt = undefined;
        }
        if (stock < m.qty) receive(m.time - int(r, 60, 240) * MINUTE, Math.max(p.reorderQty, m.qty), true);
        stock -= m.qty;
        moves.push(m);
        if (stock < p.minStock && pendingAt === undefined) {
          pendingAt = m.time + int(r, 2, 5) * DAY;
          pendingQty = p.reorderQty;
        }
      }
      if (pendingAt !== undefined && pendingAt <= nowMs) receive(pendingAt, pendingQty, false);
    }
  }
  return moves.filter((m) => m.time >= start).sort((a, b) => a.time - b.time);
}

// -------------------------------------------------------------- operations --

export const DEFAULT_OPS_CATEGORIES: PartCategory[] = [
  { id: "ops-ppe", name: "Safety / PPE" },
  { id: "ops-weld", name: "Welding consumables" },
  { id: "ops-dispatch", name: "Loading & dispatch" },
  { id: "ops-house", name: "Housekeeping & site" },
  { id: "ops-office", name: "Office & stationery" },
];

const op = (id: string, partNo: string, name: string, categoryId: string, unit: PartUnit, unitCost: number, minStock: number, reorderQty: number): Part => ({
  id,
  partNo,
  name,
  categoryId,
  unit,
  unitCost,
  fits: [],
  minStock,
  reorderQty,
});

export const DEFAULT_OPS_ITEMS: Part[] = [
  op("o-helmet", "PPE-HLM-1", "Safety helmet", "ops-ppe", "pcs", 320, 5, 20),
  op("o-gloves", "PPE-GLV-L", "Leather gloves (pair)", "ops-ppe", "set", 140, 20, 60),
  op("o-shoes", "PPE-SHO-1", "Safety shoes (pair)", "ops-ppe", "set", 1_450, 4, 12),
  op("o-vest", "PPE-VST-1", "Reflective vest", "ops-ppe", "pcs", 180, 6, 20),
  op("o-goggles", "PPE-GGL-W", "Welding goggles", "ops-ppe", "pcs", 260, 4, 12),
  op("o-earplugs", "PPE-EAR-B", "Ear plugs (box of 50)", "ops-ppe", "pcs", 450, 2, 6),
  op("o-electrode", "WLD-E6013", "Welding electrodes E6013 (5 kg pack)", "ops-weld", "pcs", 1_150, 10, 40),
  op("o-wire", "WLD-MIG-08", "MIG wire 0.8 mm (15 kg spool)", "ops-weld", "pcs", 2_600, 3, 10),
  op("o-co2", "WLD-CO2-C", "CO₂ cylinder (refill)", "ops-weld", "pcs", 950, 2, 6),
  op("o-oxy", "WLD-O2-C", "Oxygen cylinder (refill)", "ops-weld", "pcs", 780, 2, 6),
  op("o-disc-grind", "WLD-DSC-G", "Grinding disc 4\"", "ops-weld", "pcs", 45, 40, 150),
  op("o-disc-cut", "WLD-DSC-C", "Cutting disc 14\"", "ops-weld", "pcs", 160, 15, 50),
  op("o-tarp", "DSP-TRP-1", "Tarpaulin 24 × 18 ft", "ops-dispatch", "pcs", 2_200, 3, 8),
  op("o-lashing", "DSP-LSH-5", "Lashing belt 5 t", "ops-dispatch", "pcs", 850, 6, 20),
  op("o-strap", "DSP-STR-R", "Packing strap roll", "ops-dispatch", "pcs", 620, 4, 12),
  op("o-blocks", "DSP-BLK-W", "Wooden dunnage blocks (set)", "ops-dispatch", "set", 900, 2, 6),
  op("o-cleaning", "HSK-CLN-5", "Floor cleaner (5 L)", "ops-house", "pcs", 380, 4, 12),
  op("o-firstaid", "HSK-FAK-1", "First-aid kit refill", "ops-house", "pcs", 1_200, 1, 4),
  op("o-extinguisher", "HSK-FEX-R", "Fire extinguisher refill", "ops-house", "pcs", 650, 1, 4),
  op("o-paper", "OFF-A4-RM", "A4 paper (ream)", "ops-office", "pcs", 290, 10, 30),
  op("o-gatepass", "OFF-GPB-1", "Gate-pass book", "ops-office", "pcs", 160, 5, 15),
  op("o-ticketroll", "OFF-WBR-1", "Weighbridge ticket roll", "ops-office", "pcs", 95, 10, 40),
];

/** Made-up suppliers for plant and site supplies (sample data). */
const OPS_VENDORS = ["Shree Industrial Supplies", "Raigad Safety Store", "Andhra Welding Gases", "Metro Office Mart"] as const;

/**
 * Issues follow who works at each hub: welding consumables to Fabrication,
 * PPE to anyone on the floor, dispatch items to Logistics, housekeeping to the
 * housekeeping contractor, stationery to Admin and security (ticket rolls only
 * where there is a weighbridge).
 */
function buildOpsMoves(items: readonly Part[], people: readonly Person[], days: readonly number[], nowMs: number) {
  const r0 = rng("ardee:inv:ops:opening");
  const openingOps: Record<string, number> = {};
  const hasStaff = (site: SiteId) => people.some((p) => p.hubId === site);
  for (const it of items) for (const s of SITES) openingOps[stockKey(it.id, s.id)] = hasStaff(s.id) && (it.id !== "o-ticketroll" || s.weighbridge) ? Math.round(it.minStock * float(r0, 1.5, 3)) : 0;

  const issues: PartMove[] = [];
  const add = (it: string, site: SiteId, qty: number, t: number, department: string, person?: Person, note?: string) =>
    issues.push({ id: `OI-${it}-${site}-${t}-${person?.id ?? department}`, partId: it, siteId: site, kind: "issue", time: t, qty, department, personId: person?.id, note });

  for (const site of SITES) {
    const here = people.filter((p) => p.hubId === site.id);
    if (here.length === 0) continue;
    const r = rng(`ardee:inv:ops:${site.id}`);
    const inDept = (d: string) => here.filter((p) => p.department === d);
    const fab = inDept("Fabrication");
    const floor = here.filter((p) => ["Production", "Fabrication", "Maintenance", "Stores"].includes(p.department) || p.role === "Helper");
    const logistics = here.filter((p) => p.department === "Logistics" || p.department === "Vendor transport");
    const house = inDept("Housekeeping");
    const office = here.filter((p) => p.department === "Admin & HR" || p.department === "Security");
    for (const day of days) {
      if (new Date(day).getDay() === 0) continue;
      const at = () => atHour(day, float(r, 8.5, 17));
      if (at() > nowMs) break;
      for (const p of fab) {
        if (chance(r, 0.35)) add("o-electrode", site.id, 1, at(), "Fabrication", p);
        if (chance(r, 0.25)) add("o-disc-grind", site.id, int(r, 2, 6), at(), "Fabrication", p);
        if (chance(r, 0.08)) add("o-disc-cut", site.id, int(r, 1, 3), at(), "Fabrication", p);
        if (chance(r, 0.04)) add("o-goggles", site.id, 1, at(), "Fabrication", p);
      }
      if (fab.length && chance(r, 0.12)) add(pick(r, ["o-co2", "o-oxy"]), site.id, 1, at(), "Fabrication", undefined, "Cylinder exchange");
      if (fab.length && chance(r, 0.05)) add("o-wire", site.id, 1, at(), "Fabrication");
      for (const p of floor) {
        if (chance(r, 0.06)) add("o-gloves", site.id, 1, at(), p.department, p);
        if (chance(r, 0.004)) add("o-helmet", site.id, 1, at(), p.department, p, "Damaged helmet replaced");
        if (chance(r, 0.003)) add("o-shoes", site.id, 1, at(), p.department, p);
        if (chance(r, 0.005)) add("o-vest", site.id, 1, at(), p.department, p);
      }
      if (floor.length && chance(r, 0.05)) add("o-earplugs", site.id, 1, at(), "Production");
      if (logistics.length) {
        if (chance(r, 0.04)) add("o-tarp", site.id, 1, at(), "Logistics", pick(r, logistics), "Torn tarpaulin replaced");
        if (chance(r, 0.08)) add("o-lashing", site.id, int(r, 1, 2), at(), "Logistics", pick(r, logistics));
        if (chance(r, 0.1)) add("o-strap", site.id, 1, at(), "Logistics");
        if (chance(r, 0.03)) add("o-blocks", site.id, 1, at(), "Logistics");
      }
      if (house.length && chance(r, 0.15)) add("o-cleaning", site.id, 1, at(), "Housekeeping", pick(r, house));
      if (chance(r, 0.02)) add("o-firstaid", site.id, 1, at(), "Admin & HR", undefined, "First-aid box refilled");
      if (chance(r, 0.006)) add("o-extinguisher", site.id, 1, at(), "Admin & HR", undefined, "Extinguisher refilled after inspection");
      if (office.length) {
        if (chance(r, 0.2)) add("o-paper", site.id, int(r, 1, 2), at(), "Admin & HR", pick(r, office));
        if (chance(r, 0.07)) add("o-gatepass", site.id, 1, at(), "Security", pick(r, office));
      }
      if (site.weighbridge && chance(r, 0.4)) add("o-ticketroll", site.id, int(r, 1, 2), at(), "Security", office.length ? pick(r, office) : undefined);
    }
  }
  const opsMoves = replayReceipts(items, issues.filter((m) => m.time <= nowMs), openingOps, days, nowMs, "ardee:inv:ops:receipts", OPS_VENDORS, "OP");
  return { openingOps, opsMoves };
}

// ------------------------------------------------------------ derivations --

export type StockStatus = "ok" | "low" | "out";

export interface BunkView extends Bunk {
  stockL: number;
  pct: number;
  /** Litres issued per day, over the last 7 days. */
  avgDailyIssueL: number;
  /** Days the stock lasts at that rate. */
  daysCover: number;
  lastReceipt?: FuelMove;
  status: "ok" | "reorder" | "critical";
}

/** Stock in a bunk at time `t`: opening + receipts − issues up to then. */
export function bunkStockAt(bunk: Bunk, opening: number, moves: readonly FuelMove[], t: number): number {
  let s = opening;
  for (const m of moves) if (m.bunkId === bunk.id && m.time <= t) s += m.kind === "receipt" ? m.litres : -m.litres;
  return Math.round(s * 10) / 10;
}

export function bunkViews(bunks: readonly Bunk[], opening: Record<string, number>, moves: readonly FuelMove[], now: number): BunkView[] {
  return bunks.map((b) => {
    const stockL = bunkStockAt(b, opening[b.id] ?? 0, moves, now);
    const week = moves.filter((m) => m.bunkId === b.id && m.kind === "issue" && m.time > now - 7 * DAY && m.time <= now);
    const avgDailyIssueL = Math.round((week.reduce((s, m) => s + m.litres, 0) / 7) * 10) / 10;
    const lastReceipt = [...moves].reverse().find((m) => m.bunkId === b.id && m.kind === "receipt" && m.time <= now);
    const pct = Math.round((stockL / b.capacityL) * 100);
    const status = pct < b.reorderPct / 2 ? "critical" : pct < b.reorderPct ? "reorder" : "ok";
    return { ...b, stockL, pct, avgDailyIssueL, daysCover: avgDailyIssueL > 0 ? Math.round((stockL / avgDailyIssueL) * 10) / 10 : Infinity, lastReceipt, status };
  });
}

/** Meter vs sensor gap on an issue, in litres (undefined when there is no sensor). */
export function issueVariance(m: FuelMove): number | undefined {
  return m.kind === "issue" && m.sensorL !== undefined ? Math.round((m.litres - m.sensorL) * 10) / 10 : undefined;
}

/** Flag when the meter dispensed noticeably more than the vehicle saw go in. */
export function isVarianceFlag(m: FuelMove, pct = 3, minL = 5): boolean {
  const v = issueVariance(m);
  return v !== undefined && v >= minL && v / Math.max(1, m.sensorL!) * 100 >= pct;
}

/** Stock of every part at every hub at time `t`. */
export function partStock(opening: Record<string, number>, moves: readonly PartMove[], t: number): Map<string, number> {
  const out = new Map(Object.entries(opening));
  for (const m of moves) {
    if (m.time > t) continue;
    const k = stockKey(m.partId, m.siteId);
    const delta = m.kind === "issue" ? -m.qty : m.qty;
    out.set(k, (out.get(k) ?? 0) + delta);
  }
  return out;
}

export function stockStatus(qty: number, minStock: number): StockStatus {
  return qty <= 0 ? "out" : qty < minStock ? "low" : "ok";
}


// ---------------------------------------------------------------- signals --

/**
 * Inventory signals: a fuel store below its reorder level, a part below its
 * minimum at a hub (both ongoing: shown until resolved), and each fuel issue
 * where the store's meter gave noticeably more than the vehicle's sensor saw
 * ("Variance — review needed"; not a confirmed loss). A variance is an alert
 * like the others in data/signals.ts: open if it happened today or yesterday,
 * otherwise closed in the daily review.
 */
export function deriveInventorySignals(
  bunks: readonly Bunk[],
  openingFuel: Record<string, number>,
  fuelMoves: readonly FuelMove[],
  parts: readonly Part[],
  openingParts: Record<string, number>,
  partMoves: readonly PartMove[],
  plateLabel: (vehicleId: string) => string,
  now: number,
): Signal[] {
  const out: Signal[] = [];
  const recentFrom = startOfDay(now).getTime() - DAY;
  for (const b of bunkViews(bunks, openingFuel, fuelMoves, now)) {
    if (b.status === "ok") continue;
    const last = [...fuelMoves].reverse().find((m) => m.bunkId === b.id && m.time <= now);
    out.push({
      id: `inv.bunk_reorder:${b.id}`,
      category: "inventory",
      type: "inv.bunk_reorder",
      title: b.status === "critical" ? "Fuel storage critically low" : "Fuel storage below reorder level",
      time: last?.time ?? now,
      siteId: b.siteId,
      severity: b.status === "critical" ? "critical" : "high",
      subject: { kind: "stock", id: b.id, label: b.name },
      detail: `${Math.round(b.stockL).toLocaleString("en-IN")} L left${barrelsOf(b, b.stockL) !== undefined ? ` (about ${barrelsOf(b, b.stockL)} barrels)` : ""} (${b.pct}% of ${b.capacityL.toLocaleString("en-IN")} L; reorder at ${b.reorderPct}%). About ${Number.isFinite(b.daysCover) ? b.daysCover : "–"} days at the current rate.`,
      link: "/fuel-energy?tab=bunks",
      baseStatus: "open",
    });
  }
  for (const m of fuelMoves) {
    if (m.time > now || !isVarianceFlag(m)) continue;
    const bunk = bunks.find((b) => b.id === m.bunkId)!;
    out.push({
      id: `inv.variance:${m.id}`,
      category: "inventory",
      type: "inv.variance",
      title: "Fuel variance — review needed",
      time: m.time,
      siteId: bunk.siteId,
      severity: "medium",
      subject: { kind: "vehicle", id: m.vehicleId!, label: plateLabel(m.vehicleId!) },
      detail: `${bunk.name} dispensed ${m.litres} L; the vehicle's fuel sensor saw ${m.sensorL} L go in (${issueVariance(m)} L more). Check the meter and the fuel register.`,
      link: "/fuel-energy?tab=bunks",
      baseStatus: m.time >= recentFrom ? "open" : "resolved",
    });
  }
  out.push(...lowStockSignals("inv.part_low", parts, openingParts, partMoves, "/workshop", now));
  return out;
}

/**
 * Operations inventory (plant and site supplies): an item below its minimum
 * at a hub, "Low stock: <item>" / "Out of stock: <item>" (ongoing).
 */
export function deriveOpsInventorySignals(items: readonly Part[], opening: Record<string, number>, moves: readonly PartMove[], now: number): Signal[] {
  return lowStockSignals("inv.ops_low", items, opening, moves, "/inventory", now);
}

function lowStockSignals(type: "inv.part_low" | "inv.ops_low", parts: readonly Part[], openingParts: Record<string, number>, partMoves: readonly PartMove[], link: string, now: number): Signal[] {
  const out: Signal[] = [];
  const stock = partStock(openingParts, partMoves, now);
  for (const p of parts) {
    for (const s of SITES) {
      const qty = stock.get(stockKey(p.id, s.id)) ?? 0;
      const st = stockStatus(qty, p.minStock);
      if (st === "ok" || p.minStock === 0) continue;
      // Only where the part is actually kept: it has stock or moves at this hub.
      const moves = partMoves.filter((m) => m.partId === p.id && m.siteId === s.id && m.time <= now);
      if (moves.length === 0 && (openingParts[stockKey(p.id, s.id)] ?? 0) === 0) continue;
      out.push({
        id: `${type}:${p.id}|${s.id}`,
        category: "inventory",
        type,
        title: st === "out" ? `Out of stock: ${p.name}` : `Low stock: ${p.name}`,
        time: moves.at(-1)?.time ?? now,
        siteId: s.id,
        severity: st === "out" ? "high" : "medium",
        subject: { kind: "stock", id: `${p.id}|${s.id}`, label: `${p.partNo} · ${s.name}` },
        detail: `${qty} ${p.unit} on hand at ${s.name}; minimum ${p.minStock}. Reorder ${p.reorderQty} ${p.unit}.`,
        link,
        baseStatus: "open",
      });
    }
  }
  return out;
}
