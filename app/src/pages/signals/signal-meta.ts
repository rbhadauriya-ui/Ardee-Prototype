import { CalendarCheck, Fuel, Navigation, Package, Scale, type LucideIcon } from "lucide-react";
import type { SignalCategory } from "@/config/roles";

export const CATEGORY_META: Record<SignalCategory, { label: string; icon: LucideIcon }> = {
  fuel: { label: "Fuel", icon: Fuel },
  gps: { label: "GPS / Vehicle", icon: Navigation },
  anpr: { label: "ANPR / Weighbridge", icon: Scale },
  attendance: { label: "Attendance", icon: CalendarCheck },
  inventory: { label: "Inventory", icon: Package },
};

/** Signals about a state that is still true now: shown whatever the date range, until resolved. */
export const ONGOING_TYPES: ReadonlySet<string> = new Set([
  "gps.device_offline",
  "fuel.sensor_offline",
  "att.device_offline",
  "wb.open_too_long",
  "inv.bunk_reorder",
  "inv.part_low",
  "inv.ops_low",
]);
