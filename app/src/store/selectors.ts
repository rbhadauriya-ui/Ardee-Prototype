import { useShallow } from "zustand/react/shallow";
import type { SiteFilter, SiteId } from "@/config/sites";
import type { DateRange } from "@/lib/date-range";
import { deriveFuelEvents, fuelDays, type FuelData } from "@/data/fuel";
import { deriveSignals, signalStatus } from "@/data/signals";
import { historyDayStarts } from "@/data/time";
import type {
  AnprDetection,
  FuelDay,
  Signal,
  SignalHistoryEntry,
  SignalStatus,
  Vehicle,
  Weighment,
  WeightReading,
} from "@/data/types";
import { deriveWeighbridge } from "@/data/weighbridge";
import { useMinute } from "./clock";
import { useDemo } from "./demo";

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

const mergeVehicles = memoLast((base: Vehicle[], added: Vehicle[], edits: Record<string, Partial<Vehicle>>): Vehicle[] =>
  [...base, ...added].map((v) => (edits[v.id] ? { ...v, ...edits[v.id] } : v)),
);

export function useVehicles(): Vehicle[] {
  const [base, added, edits] = useDemo(useShallow((s) => [s.dataset.master.vehicles, s.addedVehicles, s.vehicleEdits] as const));
  return mergeVehicles(base, added, edits);
}

export function usePeople() {
  return useDemo((s) => s.dataset.master.people);
}

export function useDevices() {
  return useDemo((s) => s.dataset.master.devices);
}

export function useVendors() {
  return useDemo((s) => s.dataset.master.vendors);
}

export function useContractors() {
  return useDemo((s) => s.dataset.master.contractors);
}

export function useTrips() {
  return useDemo((s) => s.dataset.trips);
}

export function useAttendance() {
  return useDemo((s) => s.dataset.attendance);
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
  const [fuel, trips, th] = useDemo(useShallow((s) => [s.dataset.fuel, s.dataset.trips, s.thresholds] as const));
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
      th: x.thresholds,
    })),
  );
  return wbMemo(
    allDetections(s.baseD, s.liveD, s.corrections),
    allWeighments(s.baseW, s.liveW, s.plates, s.seconds),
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
  const s = useDemo(
    useShallow((x) => ({
      generatedAt: x.dataset.generatedAt,
      todayStart: x.dataset.todayStart,
      people: x.dataset.master.people,
      devices: x.dataset.master.devices,
      trips: x.dataset.trips,
      attendance: x.dataset.attendance,
      th: x.thresholds,
      actions: x.signalActions,
    })),
  );
  // deriveSignals takes one object, so memoise on its parts.
  const signals = signalsInput(s.generatedAt, s.todayStart, vehicles, s.people, s.devices, s.trips, s.attendance, fuelEvents, fuelDaysList, wb, s.th);
  return withStatus(signals, s.actions);
}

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
