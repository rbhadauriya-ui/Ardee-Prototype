import { destinationsFor, hubPlace } from "./places";
import { chance, float, int, pick, rng, type Rng } from "./random";
import { DAY, MINUTE, atHour, dayKey, historyDayStarts } from "./time";
import type { Trip, Vehicle, VehicleCategory } from "./types";

/*
 * Trip schedule for the GPS-fitted Ardee vehicles over the 90 days: who drove
 * when, from where to where, how far. It is the single source for Trips,
 * utilisation, fuel consumption and the weighbridge (a fitted vehicle is only
 * weighed between its trips). GPS tracks and live positions are drawn along
 * these trips by the map code.
 */

interface Profile {
  /** Trips on a working day, [min, max]. */
  perDay: [number, number];
  durationMin: [number, number];
  speedKmh: [number, number];
}

const PROFILES: Record<VehicleCategory, Profile> = {
  Trailer: { perDay: [1, 3], durationMin: [70, 200], speedKmh: [30, 40] },
  Truck: { perDay: [2, 4], durationMin: [45, 140], speedKmh: [28, 38] },
  Tipper: { perDay: [3, 5], durationMin: [25, 80], speedKmh: [20, 30] },
  DCM: { perDay: [2, 4], durationMin: [40, 120], speedKmh: [26, 36] },
  Bolero: { perDay: [2, 5], durationMin: [20, 90], speedKmh: [30, 45] },
  Pickup: { perDay: [3, 6], durationMin: [25, 75], speedKmh: [26, 36] },
  Crane: { perDay: [0, 0], durationMin: [0, 0], speedKmh: [0, 0] },
};

const DAY_START_H = 6;
const DAY_END_H = 21.5;
const OVERSPEED_SHARE = 0.03;
const CANCELLED_SHARE = 0.02;

function makeTrip(v: Vehicle, r: Rng, day: number, index: number, start: number, durationMin: number, from: Trip["from"], to: Trip["to"]): Trip {
  const p = PROFILES[v.category];
  const speed = float(r, p.speedKmh[0], p.speedKmh[1]);
  const end = start + durationMin * MINUTE;
  const cancelled = chance(r, CANCELLED_SHARE);
  const overspeed = !cancelled && chance(r, OVERSPEED_SHARE);
  const maxSpeedKmh = overspeed ? int(r, 62, 78) : Math.min(58, Math.round(speed * float(r, 1.35, 1.7)));
  return {
    id: `T-${v.id}-${dayKey(day).replaceAll("-", "")}-${index}`,
    vehicleId: v.id,
    driverId: v.driverId,
    siteId: v.homeSiteId,
    start,
    end: cancelled ? start + 4 * MINUTE : end,
    from,
    to: cancelled ? from : to,
    km: cancelled ? 0 : Math.round(((durationMin / 60) * speed) * 10) / 10,
    maxSpeedKmh: cancelled ? 0 : maxSpeedKmh,
    status: cancelled ? "cancelled" : "completed",
  };
}

function dayTrips(v: Vehicle, day: number): Trip[] {
  const r = rng(`ardee:trips:${v.id}:${dayKey(day)}`);
  const p = PROFILES[v.category];
  const sunday = new Date(day).getDay() === 0;
  const n = sunday ? (chance(r, 0.35) ? 1 : 0) : int(r, p.perDay[0], p.perDay[1]);
  const home = hubPlace(v.homeSiteId);
  const places = destinationsFor(v.homeSiteId);
  const trips: Trip[] = [];
  let t = atHour(day, DAY_START_H) + int(r, 0, 90) * MINUTE;
  let at = home;
  for (let i = 0; i < n; i++) {
    const dur = int(r, p.durationMin[0], p.durationMin[1]);
    if (t + dur * MINUTE > atHour(day, DAY_END_H)) break;
    // Out to a destination, then back to the hub.
    const to = at === home ? pick(r, places) : home;
    const trip = makeTrip(v, r, day, i + 1, t, dur, at, to);
    trips.push(trip);
    if (trip.status !== "cancelled") at = to;
    t = trip.end + int(r, 20, 120) * MINUTE;
  }
  return trips;
}

/** Make today match the vehicle's live status at `now`. */
function fitToday(v: Vehicle, trips: Trip[], now: number, day: number): Trip[] {
  const r = rng(`ardee:trips:today:${v.id}:${dayKey(day)}`);
  if (v.status === "offline") {
    const cutoff = now - (v.offlineForMin ?? 60) * MINUTE;
    return trips
      .filter((t) => t.start < cutoff)
      .map((t) => (t.end > cutoff ? { ...t, end: cutoff, km: Math.round(t.km * ((cutoff - t.start) / (t.end - t.start)) * 10) / 10 } : t));
  }
  if (v.status === "moving") {
    const start = now - int(r, 8, 70) * MINUTE;
    const end = now + int(r, 15, 80) * MINUTE;
    const kept = trips.filter((t) => t.end < start - 10 * MINUTE);
    const last = kept[kept.length - 1];
    const home = hubPlace(v.homeSiteId);
    const from = last && last.status !== "cancelled" ? last.to : home;
    const to = from.label === home.label ? pick(r, destinationsFor(v.homeSiteId)) : home;
    const p = PROFILES[v.category];
    const speed = float(r, p.speedKmh[0], p.speedKmh[1]);
    kept.push({
      id: `T-${v.id}-${dayKey(day).replaceAll("-", "")}-${kept.length + 1}`,
      vehicleId: v.id,
      driverId: v.driverId,
      siteId: v.homeSiteId,
      start,
      end,
      from,
      to,
      km: Math.round((((end - start) / 3_600_000) * speed) * 10) / 10,
      maxSpeedKmh: Math.min(58, Math.round(speed * float(r, 1.35, 1.7))),
      status: "in_progress",
    });
    return kept;
  }
  // Stopped or idle: not driving right now.
  const stopAt = now - int(r, 5, 40) * MINUTE;
  return trips
    .filter((t) => t.start < stopAt)
    .map((t) => (t.end > stopAt ? { ...t, end: stopAt, km: Math.round(t.km * ((stopAt - t.start) / (t.end - t.start)) * 10) / 10 } : t));
}

export function buildTrips(vehicles: readonly Vehicle[], now: Date): Trip[] {
  const nowMs = now.getTime();
  const days = historyDayStarts(now);
  const today = days[days.length - 1];
  const out: Trip[] = [];
  for (const v of vehicles) {
    if (v.ownership !== "ardee" || v.fitment !== "fitted") continue;
    const cutoff = v.status === "offline" ? nowMs - (v.offlineForMin ?? 60) * MINUTE : Infinity;
    for (const day of days) {
      let trips = dayTrips(v, day);
      if (day === today) trips = fitToday(v, trips, nowMs, day);
      else if (cutoff < day + DAY) trips = trips.filter((t) => t.start < cutoff).map((t) => (t.end > cutoff ? { ...t, end: cutoff } : t));
      for (const t of trips) if (t.start <= nowMs) out.push(t);
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/** Distance covered so far: the whole trip once done, a share of it while in progress. */
export function kmSoFar(t: Trip, now: number): number {
  if (t.status !== "in_progress") return t.km;
  const share = Math.min(1, Math.max(0, (now - t.start) / (t.end - t.start)));
  return Math.round(t.km * share * 10) / 10;
}

/** Driving minutes of a trip that fall inside [from, to]. */
export function minutesWithin(t: Trip, from: number, to: number, now: number): number {
  const end = t.status === "in_progress" ? Math.min(t.end, now) : t.end;
  return Math.max(0, Math.min(end, to) - Math.max(t.start, from)) / MINUTE;
}
