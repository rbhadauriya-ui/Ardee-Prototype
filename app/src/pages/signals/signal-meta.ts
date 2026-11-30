import { CalendarCheck, Fuel, Navigation, Package, Scale, type LucideIcon } from "lucide-react";
import { pageForPath } from "@/config/nav";
import { canAccess, type Role, type SignalCategory } from "@/config/roles";
import type { Signal } from "@/data/types";
import { canOpenWorkshop } from "@/pages/workshop/access";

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

/**
 * Whether a role sees a signal: its category is one the role follows, and for
 * inventory signals, the role can open the page the signal links to (Bunk
 * stock, Workshop Stores or Inventory), so "View" never lands on a page it
 * can't open.
 */
export function canSeeSignal(role: Role, s: Pick<Signal, "category" | "link">): boolean {
  if (!role.signalCategories.includes(s.category)) return false;
  if (s.category !== "inventory" || !s.link) return true;
  const path = s.link.split("?")[0];
  if (path === "/workshop") return canOpenWorkshop(role.id);
  const page = pageForPath(path);
  return !page || canAccess(role.id, page.id);
}
