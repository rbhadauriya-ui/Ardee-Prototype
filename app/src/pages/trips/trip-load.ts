import type { Tone } from "@/components/common/stat-card";
import type { Trip } from "@/data/types";
import type { WeighmentView } from "@/data/weighbridge";

/*
 * Loaded / empty tag for a trip, derived from weighbridge tickets (trips
 * themselves carry no load). An Ardee GPS truck is weighed while it is parked
 * between two trips, so each ticket sits between the trip that brought the
 * truck in and the trip that took it out:
 *
 *   outward ticket (loading: tare first, then gross)
 *     trip before → arrived Empty      trip after → left Loaded (net, material)
 *   inward ticket (delivery: gross first, then tare)
 *     trip before → arrived Loaded     trip after → left Empty
 *
 * The trip must also start (for what it left with) or end (for what it
 * arrived with) at that weighbridge's hub, close in time (weighed within an
 * hour of arriving; left within four hours of the second weight). A truck
 * weighed while parked elsewhere, or days earlier, tells us nothing.
 *
 * A trip with no such ticket is "Not weighed" (hubs without a weighbridge, or
 * no weighing either side). When a trip has evidence at both ends, what it
 * left with wins: that is what it carried on the road.
 */

export type LoadState = "loaded" | "empty" | "unknown";

export interface TripLoad {
  state: LoadState;
  /** The ticket the tag comes from. */
  ticketId?: string;
  netKg?: number;
  material?: string;
  /** "Left Unit 2 after loading (ticket …)" etc. */
  basis: string;
}

export const LOAD_LABEL: Record<LoadState, string> = { loaded: "Loaded", empty: "Empty", unknown: "Not weighed" };
export const LOAD_TONE: Record<LoadState, Tone> = { loaded: "success", empty: "warning", unknown: "neutral" };

/** A ticket tags the trip before it only if the first weight came within this of arriving… */
const ARRIVE_WITHIN_MS = 60 * 60_000;
/** …and the trip after it only if the truck left within this of the second weight. */
const LEAVE_WITHIN_MS = 4 * 60 * 60_000;

const UNKNOWN: TripLoad = { state: "unknown", basis: "No weighbridge ticket before or after this trip." };

/**
 * Tags every trip. `siteName` turns a site id into "Unit 2" for the basis text.
 * Cancelled trips never moved, so they are left as "Not weighed".
 */
export function tripLoads(
  trips: readonly Trip[],
  weighments: readonly WeighmentView[],
  site: (id: WeighmentView["siteId"]) => { name: string; hubLabel: string },
): Map<string, TripLoad> {
  const out = new Map<string, TripLoad>();
  const departure = new Set<string>(); // trips whose tag comes from what they left with
  const byVehicle = new Map<string, Trip[]>();
  for (const t of trips) {
    if (t.status === "cancelled") continue;
    const list = byVehicle.get(t.vehicleId);
    if (list) list.push(t);
    else byVehicle.set(t.vehicleId, [t]);
  }
  for (const list of byVehicle.values()) list.sort((a, b) => a.start - b.start);

  for (const w of weighments) {
    const list = w.vehicleId ? byVehicle.get(w.vehicleId) : undefined;
    if (!list?.length) continue;
    const firstAt = w.first.time;
    const lastAt = w.second?.time ?? w.first.time;
    // The trip that brought it in: the last one ending before the first weight, with nothing in between.
    let before: Trip | undefined;
    let after: Trip | undefined;
    for (const t of list) {
      if (t.end <= firstAt) before = t;
      else if (t.start >= lastAt) {
        after = t;
        break;
      } else {
        // A trip overlaps the weighing: the ticket doesn't sit between trips.
        before = undefined;
        after = undefined;
        break;
      }
    }
    const { name: siteLabel, hubLabel } = site(w.siteId);
    // At that hub, and close in time: weighed soon after arriving, leaving soon after weighing (not the next day).
    if (before && (before.to.label !== hubLabel || firstAt - before.end > ARRIVE_WITHIN_MS)) before = undefined;
    if (after && (after.from.label !== hubLabel || after.start - lastAt > LEAVE_WITHIN_MS)) after = undefined;
    const ticket = { ticketId: w.id };
    const outward = w.direction === "outward";

    if (before && !departure.has(before.id)) {
      out.set(
        before.id,
        outward
          ? { state: "empty", ...ticket, basis: `Arrived empty at ${siteLabel} to load (tare ${w.first.kg.toLocaleString("en-IN")} kg, ticket ${w.id}).` }
          : { state: "loaded", ...ticket, netKg: w.netKg, material: w.material, basis: `Arrived loaded at ${siteLabel} with ${w.material}${w.netKg !== undefined ? `, net ${w.netKg.toLocaleString("en-IN")} kg` : ""} (ticket ${w.id}).` },
      );
    }
    // What it left with: only once the second weight is in.
    if (after && w.second) {
      departure.add(after.id);
      out.set(
        after.id,
        outward
          ? { state: "loaded", ...ticket, netKg: w.netKg, material: w.material, basis: `Left ${siteLabel} loaded with ${w.material}${w.netKg !== undefined ? `, net ${w.netKg.toLocaleString("en-IN")} kg` : ""} (ticket ${w.id}).` }
          : { state: "empty", ...ticket, basis: `Left ${siteLabel} empty after unloading (tare ${w.second.kg.toLocaleString("en-IN")} kg, ticket ${w.id}).` },
      );
    }
  }
  for (const t of trips) if (!out.has(t.id)) out.set(t.id, t.status === "cancelled" ? { state: "unknown", basis: "Cancelled: the truck didn't move." } : UNKNOWN);
  return out;
}
