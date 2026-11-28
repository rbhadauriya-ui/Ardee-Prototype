import { useEffect, useRef, useState } from "react";
import { startOfDay } from "date-fns";
import { toast } from "sonner";
import { anprCameraId } from "@/data/master";
import { formatPlate, misread, normalizePlate } from "@/data/plates";
import type { Vehicle, VehicleCategory } from "@/data/types";
import { MATERIALS, siteCode, ticketId, type WeighbridgeSite, type WeighbridgeView } from "@/data/weighbridge";
import { fmtKg } from "@/lib/format";
import { useDemo } from "@/store/demo";

/*
 * The simulated live feed (plan 5.3). A small state machine per vehicle:
 *   arriving → reading (the detection is saved) → weighing (weight climbs
 *   and wobbles) → stable (the ticket is saved: first weight, or the second
 *   if this plate has an open ticket here today) → leaving → idle.
 * Auto mode sends a vehicle about every 45 s (9 s at 5×); "Next vehicle"
 * sends one now. Everything saved goes into the shared store, so Overview,
 * Signals and Reports see it at once.
 */

export type Phase = "idle" | "arriving" | "reading" | "weighing" | "stable" | "leaving";

export type ReadMode = "normal" | "misread" | "unread";

export type NextChoice =
  | { kind: "auto" }
  | { kind: "plate"; plate: string; read?: ReadMode }
  | { kind: "unregistered"; read?: ReadMode }
  | { kind: "random"; read: ReadMode };

export interface Arrival {
  key: number;
  /** The plate on the vehicle. */
  plate: string;
  /** What the camera reads: "" when unreadable. */
  read: string;
  confidence: number;
  category: VehicleCategory;
  pass: 1 | 2;
  direction: "inward" | "outward";
  material: string;
  targetKg: number;
  ticketId?: string;
  detectionId?: string;
}

const DURATION: Record<Exclude<Phase, "idle">, number> = { arriving: 2500, reading: 1300, weighing: 5000, stable: 3500, leaving: 2500 };
const GAP_MS: Record<1 | 5, number> = { 1: 45_000, 5: 9_000 };
const WEIGHABLE: readonly VehicleCategory[] = ["Truck", "Trailer", "Tipper", "DCM", "Pickup"];
const GENERIC_TARE = 9_300;
const GENERIC_CAPACITY = 16_500;

const kg10 = (x: number) => Math.max(0, Math.round(x / 10) * 10);
const between = (a: number, b: number) => a + Math.random() * (b - a);
const pickOne = <T,>(xs: readonly T[]): T | undefined => (xs.length ? xs[Math.floor(Math.random() * xs.length)] : undefined);

export function phaseDuration(phase: Exclude<Phase, "idle">, speed: 1 | 5): number {
  return DURATION[phase] * (speed === 1 ? 1 : 0.6);
}

interface Inputs {
  vehicles: readonly Vehicle[];
  wb: WeighbridgeView;
  pool: readonly string[];
}

/** `clean`: no random tare mismatch or overload (a vehicle the presenter picked by plate). */
function firstWeight(v: Vehicle | undefined, direction: "inward" | "outward", clean: boolean): number {
  const tareBase = v?.tareKg ?? GENERIC_TARE * between(0.96, 1.04);
  const tare = tareBase * (!clean && Math.random() < 0.06 ? between(1.07, 1.09) : between(0.98, 1.02));
  const cap = v && v.capacityKg > 0 ? v.capacityKg : GENERIC_CAPACITY;
  return kg10(direction === "outward" ? tare : tare + cap * between(0.45, 0.95));
}

function secondWeight(v: Vehicle | undefined, direction: "inward" | "outward", firstKg: number, clean: boolean): number {
  if (direction === "outward") {
    const cap = v && v.capacityKg > 0 ? v.capacityKg : GENERIC_CAPACITY;
    const overload = !clean && v && v.capacityKg > 0 && Math.random() < 0.08;
    return kg10(firstKg + cap * (overload ? between(1.05, 1.15) : between(0.45, 0.95)));
  }
  return kg10((v?.tareKg ?? GENERIC_TARE) * between(0.98, 1.02));
}

/** Who comes next, and what the camera will make of their plate. */
function planArrival(choice: NextChoice, siteId: WeighbridgeSite, inp: Inputs, key: number): Arrival | undefined {
  const now = Date.now();
  const todayStart = startOfDay(now).getTime();
  const byId = new Map(inp.vehicles.map((v) => [v.id, v]));
  const openHere = inp.wb.weighments.filter((w) => w.siteId === siteId && w.status === "in_progress" && w.first.time >= todayStart && w.plate);
  const openPlates = new Set(openHere.map((w) => w.plate));

  let plate: string | undefined;
  let read: ReadMode = "normal";

  if (choice.kind === "plate") {
    plate = normalizePlate(choice.plate);
    read = choice.read ?? "normal";
  } else if (choice.kind === "unregistered") {
    plate = pickOne(inp.pool.filter((p) => !openPlates.has(p) && !byId.has(p)));
    read = choice.read ?? "normal";
  } else {
    // A vehicle already weighed in comes back for its second weight now and then.
    const ready = openHere.filter((w) => now - w.first.time > 2 * 60_000);
    if (choice.kind === "auto" && ready.length && Math.random() < 0.4) {
      plate = pickOne(ready)!.plate;
    } else {
      const roll = Math.random();
      const own = inp.vehicles.filter((v) => v.ownership === "ardee" && v.homeSiteId === siteId && WEIGHABLE.includes(v.category) && !openPlates.has(v.id));
      const vendorHere = inp.vehicles.filter((v) => v.ownership === "vendor" && WEIGHABLE.includes(v.category) && !openPlates.has(v.id));
      const pool = inp.pool.filter((p) => !openPlates.has(p) && !byId.has(p));
      if (choice.kind === "random") {
        read = choice.read;
        plate = pickOne([...own, ...vendorHere].map((v) => v.id));
      } else if (roll < 0.4) plate = pickOne(own.map((v) => v.id));
      else if (roll < 0.75) plate = pickOne(vendorHere.map((v) => v.id));
      else if (roll < 0.9) plate = pickOne(pool);
      else if (roll < 0.95) {
        plate = pickOne([...own, ...vendorHere].map((v) => v.id));
        read = "unread";
      } else {
        plate = pickOne([...own, ...vendorHere].map((v) => v.id));
        read = "misread";
      }
      plate ??= pickOne(pool);
    }
  }
  if (!plate) return undefined;

  const v = byId.get(plate);
  const open = openHere.find((w) => w.plate === plate);
  const readPlate = read === "unread" ? "" : read === "misread" ? misread(plate, (n) => Math.floor(Math.random() * n)) : plate;
  const confidence = Math.round((read === "unread" ? between(0.22, 0.42) : read === "misread" ? between(0.64, 0.78) : between(0.9, 0.99)) * 100) / 100;
  const category: VehicleCategory = v?.category ?? "Truck";
  const clean = choice.kind === "plate";
  if (open) {
    return { key, plate, read: readPlate, confidence, category, pass: 2, direction: open.direction, material: open.material, ticketId: open.id, targetKg: secondWeight(v, open.direction, open.first.kg, clean) };
  }
  // Picked by plate: outward (loading), the usual Ardee story: tare first, then gross.
  const direction = clean || Math.random() < 0.7 ? "outward" : "inward";
  return {
    key,
    plate,
    read: readPlate,
    confidence,
    category,
    pass: 1,
    direction,
    material: pickOne(direction === "outward" ? MATERIALS.outward : MATERIALS.inward)!,
    targetKg: firstWeight(v, direction, clean),
  };
}

/** Weight on the indicator while the vehicle settles: climbs, wobbles, settles at the target. */
function settling(q: number, target: number): number {
  const x = Math.min(1, Math.max(0, q));
  return kg10(target * (1 - Math.exp(-4.5 * x)) + target * 0.025 * Math.sin(14 * x) * (1 - x));
}

export interface LiveFeed {
  running: boolean;
  setRunning: (r: boolean) => void;
  speed: 1 | 5;
  setSpeed: (s: 1 | 5) => void;
  phase: Phase;
  /** The vehicle on the bridge, or the last one after it left. */
  arrival?: Arrival;
  weightKg: number;
  /** Next vehicle now (or right after the current one). */
  next: (choice: NextChoice) => void;
  queued: number;
}

export function useLiveFeed(siteId: WeighbridgeSite, inputs: Inputs): LiveFeed {
  const [running, setRunning] = useState(true);
  const [speed, setSpeed] = useState<1 | 5>(1);
  const [, setFrame] = useState(0);
  const st = useRef<{ phase: Phase; since: number; arrival?: Arrival; weight: number; lastStart: number; key: number }>({
    phase: "idle",
    since: Date.now(),
    weight: 0,
    // The first vehicle arrives a few seconds after the tab opens.
    lastStart: Date.now() - GAP_MS[1] + 3_000,
    key: 0,
  });
  const queue = useRef<NextChoice[]>([]);
  const inputsRef = useRef(inputs);
  inputsRef.current = inputs;

  // A new site starts clean.
  useEffect(() => {
    st.current = { phase: "idle", since: Date.now(), weight: 0, lastStart: Date.now() - GAP_MS[speed] + 3_000, key: st.current.key };
    queue.current = [];
    setFrame((f) => f + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteId]);

  useEffect(() => {
    const go = (phase: Phase) => {
      st.current.phase = phase;
      st.current.since = Date.now();
    };
    const tick = () => {
      const s = st.current;
      const now = Date.now();
      const el = now - s.since;
      const store = useDemo.getState();
      switch (s.phase) {
        case "idle": {
          const choice = queue.current.shift() ?? (running && now - s.lastStart >= GAP_MS[speed] ? ({ kind: "auto" } as const) : undefined);
          if (!choice) return;
          const a = planArrival(choice, siteId, inputsRef.current, ++s.key);
          if (!a) {
            if (choice.kind !== "auto") toast.error("No vehicle matches that choice right now.");
            s.lastStart = now;
            return;
          }
          s.arrival = a;
          s.lastStart = now;
          s.weight = 0;
          go("arriving");
          break;
        }
        case "arriving":
          if (el >= phaseDuration("arriving", speed)) go("reading");
          break;
        case "reading":
          if (el >= phaseDuration("reading", speed) && s.arrival) {
            const id = `LD-${siteCode(siteId)}-${now}`;
            store.addLiveDetection({ id, siteId, cameraId: anprCameraId(siteId), time: now, plateRead: s.arrival.read, confidence: s.arrival.confidence, live: true });
            s.arrival = { ...s.arrival, detectionId: id };
            go("weighing");
          }
          break;
        case "weighing": {
          const a = s.arrival!;
          const q = el / phaseDuration("weighing", speed);
          s.weight = settling(q, a.targetKg);
          if (q >= 1) {
            s.weight = a.targetKg;
            const reading = { time: now, kg: a.targetKg };
            if (a.pass === 2 && a.ticketId) {
              store.setSecondWeight(a.ticketId, reading, false);
              toast.success(`Ticket ${a.ticketId} closed`, { description: `${formatPlate(a.plate)} · second weight ${fmtKg(a.targetKg)}` });
            } else {
              const todayStart = startOfDay(now).getTime();
              const ids = new Set(inputsRef.current.wb.weighments.map((w) => w.id));
              let seq = inputsRef.current.wb.weighments.filter((w) => w.siteId === siteId && w.first.time >= todayStart).length + 1;
              while (ids.has(ticketId(siteId, now, seq))) seq++;
              const id = ticketId(siteId, now, seq);
              // The ticket carries what the camera read; a misread or unread plate is fixed from the card.
              store.addLiveWeighment({ id, siteId, plate: a.read, direction: a.direction, first: reading, material: a.material, detectionIds: [], live: true });
              s.arrival = { ...a, ticketId: id };
              toast.success(`Ticket ${id} opened`, { description: `${a.read ? formatPlate(a.read) : "Plate not read"} · first weight ${fmtKg(a.targetKg)}` });
            }
            go("stable");
          }
          break;
        }
        case "stable":
          if (el >= phaseDuration("stable", speed)) go("leaving");
          break;
        case "leaving": {
          const q = el / phaseDuration("leaving", speed);
          s.weight = kg10((s.arrival?.targetKg ?? 0) * Math.max(0, 1 - q) ** 2);
          if (q >= 1) {
            s.weight = 0;
            go("idle");
          }
          break;
        }
      }
      setFrame((f) => (f + 1) % 1_000_000);
    };
    const id = window.setInterval(tick, 100);
    return () => window.clearInterval(id);
  }, [siteId, running, speed]);

  return {
    running,
    setRunning,
    speed,
    setSpeed,
    phase: st.current.phase,
    arrival: st.current.arrival,
    weightKg: st.current.weight,
    next: (choice) => {
      queue.current.push(choice);
      setFrame((f) => f + 1);
    },
    queued: queue.current.length,
  };
}
