import { useShallow } from "zustand/react/shallow";
import type { SiteFilter, SiteId } from "@/config/sites";
import type { DateRange } from "@/lib/date-range";
import { deriveFuelEvents, fuelDays, type FuelData } from "@/data/fuel";
import { deriveSignals, signalStatus } from "@/data/signals";
import { historyDayStarts } from "@/data/time";
import type {
  AnprDetection,
  AttendanceRecord,
  FuelDay,
  Person,
  Signal,
  SignalHistoryEntry,
  SignalStatus,
  Trip,
  Vehicle,
  Weighment,
  WeightReading,
} from "@/data/types";
import { deriveWeighbridge } from "@/data/weighbridge";
import { useMinute } from "./clock";
import { useDemo } from "./demo";
import { useInventory, useOpsInventory } from "./inventory";
import { deriveInventorySignals, deriveOpsInventorySignals } from "@/data/inventory";
import { formatPlate } from "@/data/plates";
import { devicesWithout, mergeAttendance as applyAttendance, mergePeople as applyPeople, mergeVehicles as applyVehicles, tripsWithout, withoutIds } from "./overlay";

/*
 * Read hooks for pages. Each derivation is memoised on its inputs (by
 * reference), so many components can call the same hook cheaply, and an
 * overlay change (a correction, a tag, a threshold) recomputes only what
 * depends on it.
 */

function memoLast<A extends readonly unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  let lastArgs: A | undefined;
  let last: R;
  return (...args: A) => {
    if (lastArgs && lastArgs.length === args.length && lastArgs.every((x, i) => x === args[i])) return last;
    lastArgs = args;
    last = fn(...args);
    return last;
  };
}

// ------------------------------------------------------------- filters --

export function inRange(t: number, r: DateRange): boolean {
  return t >= r.from.getTime() && t <= r.to.getTime();
}

export function inSite(siteId: SiteId, filter: SiteFilter): boolean {
  return filter === "all" || filter === siteId;
}

// -------------------------------------------------------------- master --

/*
 * Master data, trips and attendance with the demo overlay applied: added and
 * edited vehicles and people, and deleted ones left out (see overlay.ts).
 */

const mergeVehicles = memoLast(applyVehicles);
const mergePeople = memoLast(applyPeople);
const keptTrips = memoLast(tripsWithout);
const mergeAttendance = memoLast(applyAttendance);

export function useVehicles(): Vehicle[] {
  const [base, added, edits, deleted] = useDemo(useShallow((s) => [s.dataset.master.vehicles, s.addedVehicles, s.vehicleEdits, s.deletedVehicles] as const));
  return mergeVehicles(base, added, edits, deleted);
}

export function usePeople(): Person[] {
  const [base, added, edits, deleted] = useDemo(useShallow((s) => [s.dataset.master.people, s.addedPeople, s.personEdits, s.deletedPeople] as const));
  return mergePeople(base, added, edits, deleted);
}

const keptDevices = memoLast(devicesWithout);

/** Without the devices of deleted vehicles. */
export function useDevices() {
  const [devices, deleted] = useDemo(useShallow((s) => [s.dataset.master.devices, s.deletedVehicles] as const));
  return keptDevices(devices, deleted);
}

export function useVendors() {
  return useDemo((s) => s.dataset.master.vendors);
}

export function useContractors() {
  return useDemo((s) => s.dataset.master.contractors);
}

/** Without deleted trips; a deleted vehicle's trips go with it. */
export function useTrips(): Trip[] {
  const [trips, deletedVehicles, deletedTrips] = useDemo(useShallow((s) => [s.dataset.trips, s.deletedVehicles, s.deletedTrips] as const));
  return keptTrips(trips, deletedVehicles, deletedTrips);
}

/** Deleted people's records are left out; people added during the demo get one record for today. */
export function useAttendance(): AttendanceRecord[] {
  const [base, added, edits, deleted, todayStart] = useDemo(
    useShallow((s) => [s.dataset.attendance, s.addedPeople, s.personEdits, s.deletedPeople, s.dataset.todayStart] as const),
  );
  return mergeAttendance(base, added, edits, deleted, todayStart);
}

export function useThresholds() {
  return useDemo((s) => s.thresholds);
}

export function useGeneratedAt() {
  return useDemo((s) => s.dataset.generatedAt);
}

// ---------------------------------------------------------------- fuel --

const fuelEventsMemo = memoLast(deriveFuelEvents);

export function useFuelData(): FuelData {
  return useDemo((s) => s.dataset.fuel);
}

export function useFuelEvents() {
  const vehicles = useVehicles();
  const trips = useTrips();
  const [fuel, th] = useDemo(useShallow((s) => [s.dataset.fuel, s.thresholds] as const));
  return fuelEventsMemo(fuel, vehicles, trips, th);
}

const allFuelDays = memoLast((fuel: FuelData): FuelDay[] => {
  const days = historyDayStarts(new Date(fuel.generatedAt));
  return [...fuel.byVehicle.values()].flatMap((f) => fuelDays(f, days, fuel.generatedAt));
});

export function useFuelDays(): FuelDay[] {
  return allFuelDays(useFuelData());
}

// --------------------------------------------------------- weighbridge --

const allDetections = memoLast((base: AnprDetection[], live: AnprDetection[], corrections: Record<string, string>): AnprDetection[] => [
  ...live,
  ...base.map((d) => (corrections[d.id] ? { ...d, correctedPlate: corrections[d.id] } : d)),
]);

const allWeighments = memoLast(
  (base: Weighment[], live: Weighment[], plates: Record<string, string>, seconds: Record<string, WeightReading & { manual?: boolean }>): Weighment[] => [
    ...live,
    ...base.map((w) => {
      const sw = seconds[w.id];
      if (!plates[w.id] && !sw) return w;
      return {
        ...w,
        plate: plates[w.id] ?? w.plate,
        second: w.second ?? (sw ? { time: sw.time, kg: sw.kg } : undefined),
        manualWeight: sw?.manual ? true : w.manualWeight,
      };
    }),
  ],
);

const keptWeighments = memoLast(withoutIds<Weighment>);
const keptSignals = memoLast(withoutIds<SignalRow>);

const visitorSet = memoLast((v: string[]) => new Set(v));
const wbMemo = memoLast(deriveWeighbridge);

export function useWeighbridge() {
  const vehicles = useVehicles();
  const now = useMinute();
  const s = useDemo(
    useShallow((x) => ({
      baseD: x.dataset.weighbridge.detections,
      baseW: x.dataset.weighbridge.weighments,
      liveD: x.liveDetections,
      liveW: x.liveWeighments,
      corrections: x.plateCorrections,
      plates: x.ticketPlates,
      seconds: x.secondWeights,
      visitors: x.visitors,
      deleted: x.deletedWeighments,
      th: x.thresholds,
    })),
  );
  return wbMemo(
    allDetections(s.baseD, s.liveD, s.corrections),
    keptWeighments(allWeighments(s.baseW, s.liveW, s.plates, s.seconds), s.deleted),
    vehicles,
    visitorSet(s.visitors),
    s.th,
    now,
  );
}

export function useUnregisteredPool() {
  return useDemo((s) => s.dataset.weighbridge.unregisteredPool);
}

// ------------------------------------------------------------- signals --

export type SignalRow = Signal & { status: SignalStatus };

const withStatus = memoLast((signals: Signal[], actions: Record<string, SignalHistoryEntry[]>): SignalRow[] =>
  signals.map((s) => ({ ...s, status: signalStatus(s, actions[s.id]) })),
);

export function useSignals(): SignalRow[] {
  const vehicles = useVehicles();
  const fuelEvents = useFuelEvents();
  const fuelDaysList = useFuelDays();
  const wb = useWeighbridge();
  const people = usePeople();
  const trips = useTrips();
  const attendance = useAttendance();
  const devices = useDevices();
  const s = useDemo(
    useShallow((x) => ({
      generatedAt: x.dataset.generatedAt,
      todayStart: x.dataset.todayStart,
      th: x.thresholds,
      actions: x.signalActions,
      deleted: x.deletedSignals,
    })),
  );
  const inv = useInventory();
  const ops = useOpsInventory();
  // deriveSignals takes one object, so memoise on its parts.
  const base = signalsInput(s.generatedAt, s.todayStart, vehicles, people, devices, trips, attendance, fuelEvents, fuelDaysList, wb, s.th);
  const signals = withInventory(base, inv.bunks, inv.openingFuel, inv.fuelMoves, inv.parts, inv.openingParts, inv.partMoves, ops.parts, ops.openingParts, ops.partMoves, s.generatedAt);
  return keptSignals(withStatus(signals, s.actions), s.deleted);
}

const withInventory = memoLast(
  (
    base: Signal[],
    bunks: Parameters<typeof deriveInventorySignals>[0],
    openingFuel: Parameters<typeof deriveInventorySignals>[1],
    fuelMoves: Parameters<typeof deriveInventorySignals>[2],
    parts: Parameters<typeof deriveInventorySignals>[3],
    openingParts: Parameters<typeof deriveInventorySignals>[4],
    partMoves: Parameters<typeof deriveInventorySignals>[5],
    opsItems: Parameters<typeof deriveOpsInventorySignals>[0],
    openingOps: Parameters<typeof deriveOpsInventorySignals>[1],
    opsMoves: Parameters<typeof deriveOpsInventorySignals>[2],
    now: number,
  ): Signal[] => {
    const t = Math.max(now, Date.now());
    return [...base, ...deriveInventorySignals(bunks, openingFuel, fuelMoves, parts, openingParts, partMoves, formatPlate, t), ...deriveOpsInventorySignals(opsItems, openingOps, opsMoves, t)];
  },
);

const signalsInput = memoLast(
  (
    generatedAt: number,
    todayStart: number,
    vehicles: Parameters<typeof deriveSignals>[0]["vehicles"],
    people: Parameters<typeof deriveSignals>[0]["people"],
    devices: Parameters<typeof deriveSignals>[0]["devices"],
    trips: Parameters<typeof deriveSignals>[0]["trips"],
    attendance: Parameters<typeof deriveSignals>[0]["attendance"],
    fuelEvents: Parameters<typeof deriveSignals>[0]["fuelEvents"],
    fuelDays: Parameters<typeof deriveSignals>[0]["fuelDays"],
    wb: Parameters<typeof deriveSignals>[0]["wb"],
    th: Parameters<typeof deriveSignals>[0]["th"],
  ) => deriveSignals({ generatedAt, todayStart, vehicles, people, devices, trips, attendance, fuelEvents, fuelDays, wb, th }),
);

export function useSignalActions(id: string): SignalHistoryEntry[] | undefined {
  return useDemo((s) => s.signalActions[id]);
}
