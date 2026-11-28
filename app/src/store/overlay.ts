import { attendanceDeviceId } from "@/data/master";
import { dayKey } from "@/data/time";
import type { AttendanceRecord, Device, Person, Trip, Vehicle } from "@/data/types";

/*
 * Pure helpers that apply the demo overlay (things added, edited or deleted
 * during the demo) to the generated data. Used by the selectors and the
 * store's actions, and unit-tested on their own.
 */

/** Generated + added vehicles, with edits applied and deleted ones left out. */
export function mergeVehicles(base: readonly Vehicle[], added: readonly Vehicle[], edits: Readonly<Record<string, Partial<Vehicle>>>, deleted: readonly string[]): Vehicle[] {
  const gone = new Set(deleted);
  return [...base, ...added].filter((v) => !gone.has(v.id)).map((v) => (edits[v.id] ? { ...v, ...edits[v.id] } : v));
}

/** Generated + added people, with edits applied and deleted ones left out. */
export function mergePeople(base: readonly Person[], added: readonly Person[], edits: Readonly<Record<string, Partial<Person>>>, deleted: readonly string[]): Person[] {
  const gone = new Set(deleted);
  return [...base, ...added].filter((p) => !gone.has(p.id)).map((p) => (edits[p.id] ? { ...p, ...edits[p.id] } : p));
}

/**
 * Trips without deleted ones: a deleted vehicle takes its trips with it, and
 * single trips can be deleted. Trip and distance totals stay consistent.
 */
export function tripsWithout(trips: readonly Trip[], deletedVehicles: readonly string[], deletedTrips: readonly string[] = []): Trip[] {
  if (deletedVehicles.length === 0 && deletedTrips.length === 0) return trips as Trip[];
  const goneV = new Set(deletedVehicles);
  const goneT = new Set(deletedTrips);
  return trips.filter((t) => !goneV.has(t.vehicleId) && !goneT.has(t.id));
}

/** Devices without those fitted to deleted vehicles (dash cameras, fuel sensors). */
export function devicesWithout(devices: readonly Device[], deletedVehicles: readonly string[]): Device[] {
  if (deletedVehicles.length === 0) return devices as Device[];
  const gone = new Set(deletedVehicles);
  return devices.filter((d) => !d.vehicleId || !gone.has(d.vehicleId));
}

/** Records (weighment tickets, signals) without the ids deleted during the demo. */
export function withoutIds<T extends { id: string }>(items: readonly T[], deleted: readonly string[]): T[] {
  if (deleted.length === 0) return items as T[];
  const gone = new Set(deleted);
  return items.filter((x) => !gone.has(x.id));
}

/**
 * Attendance with deleted people left out, plus one record for today for each
 * person added during the demo: they have no history, so they are "yet to
 * check in" (or on their weekly off).
 */
export function mergeAttendance(
  base: readonly AttendanceRecord[],
  added: readonly Person[],
  edits: Readonly<Record<string, Partial<Person>>>,
  deletedPeople: readonly string[],
  todayStart: number,
): AttendanceRecord[] {
  const gone = new Set(deletedPeople);
  const kept = gone.size ? base.filter((r) => !gone.has(r.personId)) : (base as AttendanceRecord[]);
  if (added.length === 0) return kept;
  const day = dayKey(todayStart);
  const extra = added
    .filter((p) => !gone.has(p.id))
    .map((p0): AttendanceRecord => {
      const p = edits[p0.id] ? { ...p0, ...edits[p0.id] } : p0;
      return {
        id: `A-${p.id}-${day}`,
        personId: p.id,
        day,
        dayStart: todayStart,
        hubId: p.hubId,
        shift: p.shift,
        status: new Date(todayStart).getDay() === p.weeklyOff ? "weekly_off" : "yet_to_check_in",
        deviceId: attendanceDeviceId(p.hubId),
      };
    });
  return [...kept, ...extra];
}
