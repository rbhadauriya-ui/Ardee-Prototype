import { hubPlace } from "@/data/places";
import { hashSeed } from "@/data/random";
import { MINUTE } from "@/data/time";
import type { Place, Trip, Vehicle } from "@/data/types";

/*
 * Map geometry for the sample data (docs/DATA-CONTRACT.md, "Map geometry").
 * There is no routing API, so a route is a gently curved line between a
 * trip's `from` and `to`, bent the same way every time for the same trip.
 * Positions are derived from trips; vehicle `status` is never changed here.
 */

export type LngLat = [number, number];

const ROUTE_STEPS = 40;

/** A curved route between two places: a quadratic Bézier, bent by a seed-fixed amount. */
export function routePoints(from: Place, to: Place, seed: string): LngLat[] {
  const a: LngLat = [from.lng, from.lat];
  const b: LngLat = [to.lng, to.lat];
  if (a[0] === b[0] && a[1] === b[1]) return [a, b];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  // Bend 8–18 % of the distance, to one side or the other.
  const h = hashSeed(seed);
  const bend = (0.08 + ((h % 1000) / 1000) * 0.1) * (h % 2 === 0 ? 1 : -1);
  const ctrl: LngLat = [(a[0] + b[0]) / 2 - dy * bend, (a[1] + b[1]) / 2 + dx * bend];
  const pts: LngLat[] = [];
  for (let i = 0; i <= ROUTE_STEPS; i++) {
    const t = i / ROUTE_STEPS;
    const u = 1 - t;
    pts.push([u * u * a[0] + 2 * u * t * ctrl[0] + t * t * b[0], u * u * a[1] + 2 * u * t * ctrl[1] + t * t * b[1]]);
  }
  return pts;
}

export function tripRoute(t: Trip): LngLat[] {
  return routePoints(t.from, t.to, t.id);
}

/** The point at `share` (0–1) of the way along a polyline, by length. */
export function pointAlong(points: readonly LngLat[], share: number): LngLat {
  if (points.length === 0) return [0, 0];
  if (points.length === 1 || share <= 0) return points[0];
  if (share >= 1) return points[points.length - 1];
  const seg: number[] = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const d = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    seg.push(d);
    total += d;
  }
  let target = share * total;
  for (let i = 0; i < seg.length; i++) {
    if (target <= seg[i]) {
      const f = seg[i] > 0 ? target / seg[i] : 0;
      return [points[i][0] + (points[i + 1][0] - points[i][0]) * f, points[i][1] + (points[i + 1][1] - points[i][1]) * f];
    }
    target -= seg[i];
  }
  return points[points.length - 1];
}

/** Share of the trip done at time `t` (0–1). */
export function tripShare(trip: Trip, t: number): number {
  if (trip.end <= trip.start) return 1;
  return Math.min(1, Math.max(0, (t - trip.start) / (trip.end - trip.start)));
}

/** Where a vehicle was at time `t` on this trip. */
export function positionOnTrip(trip: Trip, t: number): LngLat {
  return pointAlong(tripRoute(trip), tripShare(trip, t));
}

/** Compass bearing (degrees) of travel at share `s` of a trip, for arrow markers. */
export function headingOnTrip(trip: Trip, t: number): number {
  const pts = tripRoute(trip);
  const s = tripShare(trip, t);
  const a = pointAlong(pts, Math.max(0, s - 0.02));
  const b = pointAlong(pts, Math.min(1, s + 0.02));
  return ((Math.atan2(b[0] - a[0], b[1] - a[1]) * 180) / Math.PI + 360) % 360;
}

export interface VehiclePosition {
  lngLat: LngLat;
  /** Time the position is for: now, or the last report for an offline vehicle. */
  at: number;
  /** The trip the vehicle is on (moving), or its last trip. */
  trip?: Trip;
  /** km/h; 0 unless moving. */
  speedKmh: number;
  ignition: "on" | "off";
  heading: number;
}

/**
 * Where a GPS-fitted vehicle is now, following the contract's table:
 * moving → along its in-progress trip; stopped / idle → at the end of its last
 * trip (or home hub); offline → where it was at `now − offlineForMin`.
 * Returns undefined for vehicles without GPS: they never go on the live map.
 *
 * `trips` must be this vehicle's trips, sorted by start (as useTrips() gives them).
 */
export function vehiclePosition(v: Vehicle, trips: readonly Trip[], now: number): VehiclePosition | undefined {
  if (v.fitment !== "fitted") return undefined;
  const home = hubPlace(v.homeSiteId);
  const homeLL: LngLat = [home.lng, home.lat];
  const at = v.status === "offline" ? now - (v.offlineForMin ?? 60) * MINUTE : now;
  const seedSpeed = (hashSeed(`${v.id}:${Math.floor(now / MINUTE)}`) % 9) - 4;

  if (v.status === "moving") {
    const trip = trips.find((t) => t.status === "in_progress");
    if (trip) {
      const avg = trip.km / Math.max(1 / 60, (trip.end - trip.start) / 3_600_000);
      return {
        lngLat: positionOnTrip(trip, at),
        at,
        trip,
        speedKmh: Math.max(8, Math.min(trip.maxSpeedKmh || 55, Math.round(avg + seedSpeed))),
        ignition: "on",
        heading: headingOnTrip(trip, at),
      };
    }
  }
  // The last trip that started before `at`.
  let last: Trip | undefined;
  for (const t of trips) {
    if (t.start > at) break;
    last = t;
  }
  if (last && last.end > at && last.status !== "cancelled") {
    // Offline while driving: frozen part-way along the trip.
    return { lngLat: positionOnTrip(last, at), at, trip: last, speedKmh: 0, ignition: v.status === "idle" ? "on" : "off", heading: headingOnTrip(last, at) };
  }
  const where: LngLat = last && last.status !== "cancelled" ? [last.to.lng, last.to.lat] : last ? [last.from.lng, last.from.lat] : homeLL;
  return { lngLat: where, at, trip: last, speedKmh: 0, ignition: v.status === "idle" ? "on" : "off", heading: 0 };
}

/** Group trips by vehicle id, keeping each list sorted by start. */
export function tripsByVehicle(trips: readonly Trip[]): Map<string, Trip[]> {
  const by = new Map<string, Trip[]>();
  for (const t of trips) {
    const list = by.get(t.vehicleId);
    if (list) list.push(t);
    else by.set(t.vehicleId, [t]);
  }
  for (const list of by.values()) list.sort((a, b) => a.start - b.start);
  return by;
}

/** Bounding box of some points, as [[west, south], [east, north]]. */
export function boundsOf(points: readonly LngLat[]): [LngLat, LngLat] | undefined {
  if (points.length === 0) return undefined;
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [x, y] of points) {
    w = Math.min(w, x);
    e = Math.max(e, x);
    s = Math.min(s, y);
    n = Math.max(n, y);
  }
  return [[w, s], [e, n]];
}
