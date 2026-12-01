import type { Thresholds } from "@/config/thresholds";
import { getSite } from "@/config/sites";
import { FAULTY_FUEL_SENSOR_MIN, FAULTY_FUEL_SENSOR_VEHICLE } from "./master";
import { chance, float, int, rng, shuffle, type Rng } from "./random";
import { DAY, HOUR, MINUTE, dayKey, historyDayStarts, spreadTimes, todayEventWindow } from "./time";
import type { FuelDay, FuelEvent, FuelPoint, Trip, Vehicle, VehicleCategory } from "./types";

/*
 * Fuel level for the 20 vehicles with a sensor, over the 90 days.
 *
 * The tank empties along the vehicle's own trips (litres per km by category),
 * so fuel and trips always agree. History follows a simple policy: refuel at
 * the hub when below ~30%, the odd night-time drain, the odd heavy day.
 * Today is scripted to the doc's count, "Fuel events today: 12": 6 refuels,
 * 3 drops (one of 40 L+ at night, for the demo story) and 3 low-fuel events,
 * and no other vehicle has an event today. To land those, the last refuel
 * before today is made a little smaller (or bigger) for a few vehicles; that
 * is the only nudge to the history.
 *
 * Events are not stored: refuels and drains are raw episodes, and drop /
 * low-fuel events are derived with the thresholds (see deriveFuelEvents).
 */

const L_PER_KM: Partial<Record<VehicleCategory, number>> = {
  Trailer: 0.42,
  Truck: 0.3,
  Tipper: 0.36,
  DCM: 0.14,
};

export interface Refuel {
  t: number;
  durationMin: number;
  beforeL: number;
  afterL: number;
  location: string;
}

export interface Drain {
  t: number;
  durationMin: number;
  amountL: number;
}

interface Burn {
  start: number;
  end: number;
  litres: number;
  km: number;
}

export interface FuelVehicle {
  vehicleId: string;
  tankL: number;
  /** Piecewise-linear level over time. */
  points: FuelPoint[];
  refuels: Refuel[];
  drains: Drain[];
  burns: Burn[];
  /** Day keys with unusually heavy consumption. */
  abnormalDays: Set<string>;
  /** Last reading: now, or when the sensor/vehicle went quiet. */
  reportingUntil: number;
}

export interface FuelData {
  byVehicle: Map<string, FuelVehicle>;
  generatedAt: number;
}

/** Defaults the today-script is built for; changing thresholds changes what counts as an event. */
const SCRIPT_LOW_PCT = 0.15;
const SAFE_PCT = 0.16;

export function levelAt(points: readonly FuelPoint[], t: number): number {
  if (points.length === 0) return 0;
  if (t <= points[0].t) return points[0].litres;
  for (let i = 1; i < points.length; i++) {
    const b = points[i];
    if (t <= b.t) {
      const a = points[i - 1];
      if (b.t === a.t) return b.litres;
      return a.litres + ((b.litres - a.litres) * (t - a.t)) / (b.t - a.t);
    }
  }
  return points[points.length - 1].litres;
}

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

function refuelLocation(v: Vehicle, at: Trip["from"] | undefined): string {
  const site = getSite(v.homeSiteId);
  if (v.homeSiteId === "unit-7") return "HPCL outlet, Pen (outside pump)";
  if (!at || at.label.startsWith(site.name)) return `${site.name} fuel storage`;
  return `Outside pump near ${at.label}`;
}

interface Sim {
  v: Vehicle;
  tank: number;
  rate: number;
  level: number;
  out: FuelVehicle;
}

function push(sim: Sim, t: number, litres: number) {
  const pts = sim.out.points;
  const last = pts[pts.length - 1];
  if (last && last.t > t) t = last.t;
  pts.push({ t, litres: round1(litres) });
}

function doRefuel(sim: Sim, t: number, target: number, location: string, r: Rng) {
  const durationMin = int(r, 6, 12);
  const before = sim.level;
  push(sim, t, before);
  push(sim, t + durationMin * MINUTE, target);
  sim.out.refuels.push({ t, durationMin, beforeL: round1(before), afterL: round1(target), location });
  sim.level = target;
}

function doDrain(sim: Sim, t: number, amount: number, r: Rng) {
  const durationMin = int(r, 12, 35);
  push(sim, t, sim.level);
  push(sim, t + durationMin * MINUTE, sim.level - amount);
  sim.out.drains.push({ t, durationMin, amountL: amount });
  sim.level -= amount;
}

function doTrip(sim: Sim, trip: Trip, factor: number, until: number) {
  if (trip.status === "cancelled") return;
  const end = Math.min(trip.end, until);
  if (end <= trip.start) return;
  const share = (end - trip.start) / (trip.end - trip.start);
  const km = trip.km * share;
  const litres = km * sim.rate * factor;
  push(sim, trip.start, sim.level);
  push(sim, end, sim.level - litres);
  sim.out.burns.push({ start: trip.start, end, litres: round1(litres), km: round1(km) });
  sim.level -= litres;
}

/** History (every day before today) under the normal policy. */
function simulateHistory(v: Vehicle, trips: readonly Trip[], days: readonly number[]): Sim {
  const tank = v.tankL ?? 0;
  const r = rng(`ardee:fuel:${v.id}`);
  const sim: Sim = {
    v,
    tank,
    rate: L_PER_KM[v.category] ?? 0.3,
    level: tank * float(r, 0.55, 0.9),
    out: { vehicleId: v.id, tankL: tank, points: [], refuels: [], drains: [], burns: [], abnormalDays: new Set(), reportingUntil: 0 },
  };
  push(sim, days[0], sim.level);
  const refuelBelow = tank * float(r, 0.28, 0.38);
  const home = getSite(v.homeSiteId).name;
  let ti = 0;
  for (const day of days.slice(0, -1)) {
    const dr = rng(`ardee:fuel:${v.id}:${dayKey(day)}`);
    const abnormal = chance(dr, 1 / 30);
    const factor = abnormal ? float(dr, 1.4, 1.7) : float(dr, 0.92, 1.08);
    if (abnormal) sim.out.abnormalDays.add(dayKey(day));
    // Night drains, while parked (trips start after 06:00).
    if (chance(dr, 1 / 55) && sim.level > tank * 0.4) {
      doDrain(sim, day + float(dr, 0.4, 4.5) * HOUR, int(dr, 25, 55), dr);
    } else if (chance(dr, 1 / 90) && sim.level > tank * 0.3) {
      doDrain(sim, day + float(dr, 0.4, 4.5) * HOUR, int(dr, 8, 14), dr);
    }
    while (ti < trips.length && trips[ti].start < day + DAY) {
      const trip = trips[ti++];
      const atHome = trip.from.label.startsWith(home);
      if ((atHome && sim.level < refuelBelow) || sim.level < tank * 0.12) {
        const last = sim.out.points[sim.out.points.length - 1];
        const t = Math.max(last.t + 5 * MINUTE, trip.start - int(dr, 15, 40) * MINUTE);
        doRefuel(sim, t, tank * float(dr, 0.9, 0.97), refuelLocation(v, trip.from), dr);
      }
      doTrip(sim, trip, factor, Infinity);
    }
  }
  return sim;
}

/** Consumption today from midnight to `until`, at a normal rate. */
function todayBurn(sim: Sim, today: readonly Trip[], until: number): number {
  let litres = 0;
  for (const t of today) {
    if (t.status === "cancelled") continue;
    const end = Math.min(t.end, until);
    if (end > t.start) litres += t.km * ((end - t.start) / (t.end - t.start)) * sim.rate;
  }
  return litres;
}

/** Move every level from the last refuel onwards by `delta` litres (that refuel was smaller or bigger). */
function shiftAfterLastRefuel(sim: Sim, delta: number): boolean {
  const ref = sim.out.refuels[sim.out.refuels.length - 1];
  if (!ref) return false;
  const after = ref.afterL + delta;
  if (after < ref.beforeL + 20 || after > sim.tank * 0.98) return false;
  const from = ref.t + ref.durationMin * MINUTE;
  for (const p of sim.out.points) if (p.t >= from) p.litres = round1(p.litres + delta);
  ref.afterL = round1(after);
  sim.level += delta;
  return true;
}

/** Times the vehicle is parked today within [from, to]: gaps between trips. */
function parkedTimes(today: readonly Trip[], from: number, to: number): [number, number][] {
  const gaps: [number, number][] = [];
  let t = from;
  for (const trip of today) {
    if (trip.end <= t) continue;
    if (trip.start > t) gaps.push([t, Math.min(trip.start - 5 * MINUTE, to)]);
    t = Math.max(t, trip.end + 5 * MINUTE);
    if (t >= to) break;
  }
  if (t < to) gaps.push([t, to]);
  return gaps.filter(([a, b]) => b - a >= 10 * MINUTE);
}

function nearestParked(gaps: [number, number][], desired: number, before: number): number | undefined {
  let best: number | undefined;
  for (const [a, b0] of gaps) {
    const b = Math.min(b0 - 8 * MINUTE, before);
    if (b <= a) continue;
    const t = Math.min(Math.max(desired, a), b);
    if (best === undefined || Math.abs(t - desired) < Math.abs(best - desired)) best = t;
  }
  return best;
}

function firstTimeBelow(sim: Sim, today: readonly Trip[], limit: number, until: number): number | undefined {
  let level = sim.level;
  for (const t of today) {
    if (t.status === "cancelled") continue;
    const end = Math.min(t.end, until);
    if (end <= t.start) continue;
    const litres = t.km * ((end - t.start) / (t.end - t.start)) * sim.rate;
    if (level - litres < limit) return t.start + ((level - limit) / litres) * (end - t.start);
    level -= litres;
  }
  return undefined;
}

export function buildFuel(vehicles: readonly Vehicle[], trips: readonly Trip[], now: Date): FuelData {
  const nowMs = now.getTime();
  const days = historyDayStarts(now);
  const today = days[days.length - 1];
  const window = todayEventWindow(now);
  const withSensor = vehicles.filter((v) => v.fuelSensorId && v.tankL);
  const tripsBy = new Map<string, Trip[]>();
  for (const t of trips) {
    const list = tripsBy.get(t.vehicleId);
    if (list) list.push(t);
    else tripsBy.set(t.vehicleId, [t]);
  }

  const sims = new Map<string, Sim>();
  const todays = new Map<string, Trip[]>();
  const until = new Map<string, number>();
  for (const v of withSensor) {
    const all = tripsBy.get(v.id) ?? [];
    sims.set(v.id, simulateHistory(v, all.filter((t) => t.start < today), days));
    todays.set(v.id, all.filter((t) => t.start >= today));
    const quietFor = v.id === FAULTY_FUEL_SENSOR_VEHICLE ? FAULTY_FUEL_SENSOR_MIN : v.status === "offline" ? (v.offlineForMin ?? 60) : 0;
    until.set(v.id, nowMs - quietFor * MINUTE);
  }

  // ---- today's script: who refuels, who has a drop, who runs low.
  const r = rng(`ardee:fuel:today:${dayKey(today)}`);
  const eligible = withSensor.filter((v) => v.status !== "offline" && v.id !== FAULTY_FUEL_SENSOR_VEHICLE);
  const risk = (v: Vehicle) => {
    const s = sims.get(v.id)!;
    return (s.level - todayBurn(s, todays.get(v.id)!, nowMs)) / s.tank;
  };
  const byRisk = [...eligible].sort((a, b) => risk(a) - risk(b));

  const low: Vehicle[] = [];
  for (const v of byRisk) {
    if (low.length === 3) break;
    const s = sims.get(v.id)!;
    const t = todays.get(v.id)!;
    const c30 = todayBurn(s, t, nowMs - 30 * MINUTE);
    const c = todayBurn(s, t, nowMs);
    if (c30 < 4) continue;
    const target = s.tank * SCRIPT_LOW_PCT + Math.max(0.5 * c30, c - 0.1 * s.tank);
    if (target >= s.level) continue;
    if (shiftAfterLastRefuel(s, target - s.level)) low.push(v);
  }
  const lowIds = new Set(low.map((v) => v.id));
  const refuel = byRisk.filter((v) => !lowIds.has(v.id)).slice(0, 6);
  const refuelIds = new Set(refuel.map((v) => v.id));
  const dropAmounts = [int(r, 42, 52), int(r, 26, 34), int(r, 30, 38)];
  const drop = shuffle(
    r,
    eligible.filter((v) => !lowIds.has(v.id) && !refuelIds.has(v.id)),
  )
    .filter((v) => risk(v) * sims.get(v.id)!.tank - 55 >= SAFE_PCT * sims.get(v.id)!.tank)
    .slice(0, 3);

  // Refuels: spread over the morning-to-now window, each at a parked moment, before it would run low.
  const refuelAt = new Map<string, number>();
  const desired = spreadTimes(refuel.length, window.from, window.to - 15 * MINUTE, r);
  refuel.forEach((v, i) => {
    const s = sims.get(v.id)!;
    const t = todays.get(v.id)!;
    const limit = firstTimeBelow(s, t, s.tank * SAFE_PCT, nowMs) ?? window.to;
    const gaps = parkedTimes(t, Math.min(window.from, today + 5 * HOUR), window.to - 15 * MINUTE);
    // No parked moment before it runs low: refuel at the first parked moment of the day.
    const at = nearestParked(gaps, desired[i], limit - 20 * MINUTE) ?? (gaps[0] ? gaps[0][0] + 5 * MINUTE : undefined);
    if (at !== undefined) refuelAt.set(v.id, at);
  });

  // Drops: at night, while parked.
  const nightEnd = Math.min(today + 4.7 * HOUR, nowMs - 20 * MINUTE);
  const dropAt = new Map<string, { t: number; amount: number }>();
  const nightTimes = spreadTimes(drop.length, today + 20 * MINUTE, Math.max(nightEnd, today + 40 * MINUTE), r);
  drop.forEach((v, i) => dropAt.set(v.id, { t: nightTimes[i], amount: dropAmounts[i] }));

  // Everyone else must not run low today: give their last refuel a little more if needed.
  for (const v of withSensor) {
    if (lowIds.has(v.id) || refuelAt.has(v.id)) continue;
    const s = sims.get(v.id)!;
    const end = until.get(v.id)!;
    const lowest = s.level - (dropAt.get(v.id)?.amount ?? 0) - todayBurn(s, todays.get(v.id)!, end);
    if (lowest < s.tank * SAFE_PCT) shiftAfterLastRefuel(s, s.tank * (SAFE_PCT + 0.04) - lowest);
  }

  // ---- play today.
  const out = new Map<string, FuelVehicle>();
  for (const v of withSensor) {
    const s = sims.get(v.id)!;
    const end = until.get(v.id)!;
    const tr = rng(`ardee:fuel:${v.id}:${dayKey(today)}`);
    const d = dropAt.get(v.id);
    if (d && d.t < end) doDrain(s, d.t, d.amount, tr);
    const rf = refuelAt.get(v.id);
    let refuelled = rf === undefined || rf >= end;
    let prevPlace: Trip["from"] | undefined;
    for (const trip of todays.get(v.id)!) {
      if (!refuelled && rf! < trip.start) {
        doRefuel(s, rf!, s.tank * float(tr, 0.9, 0.97), refuelLocation(v, prevPlace ?? trip.from), tr);
        refuelled = true;
      }
      doTrip(s, trip, 1, end);
      prevPlace = trip.to;
    }
    if (!refuelled) doRefuel(s, rf!, s.tank * float(tr, 0.9, 0.97), refuelLocation(v, prevPlace), tr);
    push(s, end, s.level);
    s.out.reportingUntil = end;
    // Drop anything after the last reading (a drain or refuel can't outlive a quiet sensor).
    s.out.points = s.out.points.filter((p) => p.t <= end);
    out.set(v.id, s.out);
  }
  return { byVehicle: out, generatedAt: nowMs };
}

// ------------------------------------------------------------- derived --

/** Refuels, drops and low-fuel events, with the current thresholds. */
export function deriveFuelEvents(data: FuelData, vehicles: readonly Vehicle[], trips: readonly Trip[], th: Thresholds): FuelEvent[] {
  const events: FuelEvent[] = [];
  const tripsBy = new Map<string, Trip[]>();
  for (const t of trips) {
    const list = tripsBy.get(t.vehicleId);
    if (list) list.push(t);
    else tripsBy.set(t.vehicleId, [t]);
  }
  for (const v of vehicles) {
    const f = data.byVehicle.get(v.id);
    if (!f) continue;
    const site = getSite(v.homeSiteId);
    const vt = tripsBy.get(v.id) ?? [];
    const onTrip = (t: number) => vt.find((x) => x.status !== "cancelled" && x.start <= t && t <= x.end);
    for (const rf of f.refuels) {
      events.push({
        id: `F-R-${v.id}-${rf.t}`,
        vehicleId: v.id,
        siteId: v.homeSiteId,
        type: "refuel",
        time: rf.t,
        beforeL: rf.beforeL,
        afterL: rf.afterL,
        amountL: round1(rf.afterL - rf.beforeL),
        durationMin: rf.durationMin,
        ignition: "off",
        vehicleState: "parked",
        location: rf.location,
      });
    }
    for (const d of f.drains) {
      if (d.amountL < th.fuelDropL) continue;
      const before = levelAt(f.points, d.t);
      events.push({
        id: `F-D-${v.id}-${d.t}`,
        vehicleId: v.id,
        siteId: v.homeSiteId,
        type: "drop",
        time: d.t,
        beforeL: round1(before),
        afterL: round1(before - d.amountL),
        amountL: d.amountL,
        durationMin: d.durationMin,
        ignition: "off",
        vehicleState: "parked",
        location: `${site.name} yard`,
      });
    }
    // Low fuel: crossing below the threshold; re-armed once the level is 10 points above it.
    const limit = (f.tankL * th.lowFuelPct) / 100;
    const rearm = limit + f.tankL * 0.1;
    let armed = (f.points[0]?.litres ?? 0) >= limit;
    for (let i = 1; i < f.points.length; i++) {
      const a = f.points[i - 1];
      const b = f.points[i];
      if (b.litres > rearm) armed = true;
      if (armed && a.litres >= limit && b.litres < limit) {
        const t = Math.round(a.t + ((a.litres - limit) / (a.litres - b.litres)) * (b.t - a.t));
        const trip = onTrip(t);
        events.push({
          id: `F-L-${v.id}-${t}`,
          vehicleId: v.id,
          siteId: v.homeSiteId,
          type: "low_fuel",
          time: t,
          beforeL: round1(limit),
          afterL: round1(limit),
          amountL: 0,
          durationMin: 0,
          ignition: trip ? "on" : "off",
          vehicleState: trip ? "moving" : "parked",
          location: trip ? `On trip to ${trip.to.label}` : `${site.name} yard`,
        });
        armed = false;
      }
    }
  }
  return events.sort((a, b) => b.time - a.time);
}

/** Daily balance per vehicle: opening + refuelled − consumed − dropped = closing. */
export function fuelDays(f: FuelVehicle, days: readonly number[], now: number): FuelDay[] {
  const out: FuelDay[] = [];
  for (const day of days) {
    const end = Math.min(day + DAY, f.reportingUntil, now);
    if (end <= day) continue;
    const key = dayKey(day);
    let refuelled = 0;
    for (const rf of f.refuels) if (rf.t >= day && rf.t < end) refuelled += rf.afterL - rf.beforeL;
    let dropped = 0;
    for (const d of f.drains) if (d.t >= day && d.t < end) dropped += d.amountL;
    let consumed = 0;
    let km = 0;
    for (const b of f.burns) {
      if (b.start >= day && b.start < end) {
        consumed += b.litres;
        km += b.km;
      }
    }
    out.push({
      vehicleId: f.vehicleId,
      day: key,
      dayStart: day,
      openingL: round1(levelAt(f.points, day)),
      refuelledL: round1(refuelled),
      consumedL: round1(consumed),
      droppedL: round1(dropped),
      closingL: round1(levelAt(f.points, end)),
      km: round1(km),
      abnormal: f.abnormalDays.has(key),
    });
  }
  return out;
}
