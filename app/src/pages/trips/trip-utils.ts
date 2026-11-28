import type { Tone } from "@/components/common/stat-card";
import { minutesWithin } from "@/data/trips";
import type { Trip } from "@/data/types";
import type { LngLat } from "@/map/geometry";

export type TripStatus = Trip["status"];

export const TRIP_STATUS_LABEL: Record<TripStatus, string> = {
  completed: "Completed",
  in_progress: "In progress",
  cancelled: "Cancelled",
};

export const TRIP_STATUS_TONE: Record<TripStatus, Tone> = {
  completed: "success",
  in_progress: "info",
  cancelled: "neutral",
};

/** Driving minutes of a trip so far (to now for a trip in progress). Cancelled trips count 0. */
export function tripMinutes(t: Trip, now: number): number {
  if (t.status === "cancelled") return 0;
  return minutesWithin(t, t.start, Number.POSITIVE_INFINITY, now);
}

/** Splits a polyline at `share` (0–1) of its length: the driven part and the part still to drive. */
export function splitRoute(points: readonly LngLat[], share: number): { done: LngLat[]; rest: LngLat[] } {
  if (points.length < 2) return { done: [...points], rest: [] };
  if (share <= 0) return { done: [points[0]], rest: [...points] };
  if (share >= 1) return { done: [...points], rest: [] };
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
      const p: LngLat = [points[i][0] + (points[i + 1][0] - points[i][0]) * f, points[i][1] + (points[i + 1][1] - points[i][1]) * f];
      return { done: [...points.slice(0, i + 1), p], rest: [p, ...points.slice(i + 1)] };
    }
    target -= seg[i];
  }
  return { done: [...points], rest: [] };
}
