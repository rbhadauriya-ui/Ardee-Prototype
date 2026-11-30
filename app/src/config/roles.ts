import { NAV_ITEMS, type PageId } from "./nav";
import type { SiteFilter, SiteId } from "./sites";

/**
 * Demo roles (requirements doc 4.1: "User/role selector for demonstration").
 * No login: picking a role changes the menu, the landing page and, for the
 * Plant Manager, locks the site filter to their unit (plan section 2).
 */
export type RoleId = "management" | "plant-manager" | "fleet-manager" | "security" | "hr-ops";

export type SignalCategory = "fuel" | "gps" | "anpr" | "attendance" | "inventory";

export interface Role {
  id: RoleId;
  label: string;
  landing: PageId;
  pages: readonly PageId[];
  /** Site the role is locked to; the site filter can't change it. */
  lockedSite?: SiteId;
  /** Signal categories the role sees in Signals. */
  signalCategories: readonly SignalCategory[];
}

const ALL_PAGES = NAV_ITEMS.map((n) => n.id);
const ALL_SIGNALS: readonly SignalCategory[] = ["fuel", "gps", "anpr", "attendance", "inventory"];

export const ROLES: readonly Role[] = [
  {
    id: "management",
    label: "Management",
    landing: "overview",
    pages: ALL_PAGES,
    signalCategories: ALL_SIGNALS,
  },
  {
    id: "plant-manager",
    label: "Plant Manager (Unit 2)",
    landing: "overview",
    pages: ALL_PAGES,
    lockedSite: "unit-2",
    signalCategories: ALL_SIGNALS,
  },
  {
    id: "fleet-manager",
    label: "Fleet Manager",
    landing: "live-map",
    pages: ["overview", "live-map", "vehicles", "drivers", "trips", "fuel-energy", "signals", "reports"],
    signalCategories: ["fuel", "gps", "inventory"],
  },
  {
    id: "security",
    label: "Security",
    landing: "weighbridge",
    pages: ["overview", "weighbridge", "attendance", "signals"],
    signalCategories: ["anpr", "attendance"],
  },
  {
    id: "hr-ops",
    label: "HR / Operations",
    landing: "attendance",
    pages: ["overview", "hubs", "attendance", "drivers", "inventory", "reports"],
    signalCategories: ["attendance", "inventory"],
  },
];

export const DEFAULT_ROLE: RoleId = "management";

export function getRole(id: RoleId): Role {
  const role = ROLES.find((r) => r.id === id);
  if (!role) throw new Error(`Unknown role ${id}`);
  return role;
}

export function canAccess(roleId: RoleId, page: PageId): boolean {
  return getRole(roleId).pages.includes(page);
}

/** The site filter actually in force for a role. */
export function effectiveSite(roleId: RoleId, selected: SiteFilter): SiteFilter {
  return getRole(roleId).lockedSite ?? selected;
}

/**
 * Site filter after switching roles: a locked role pins its site; leaving a
 * locked role goes back to All Sites, so the old lock doesn't linger.
 */
export function siteAfterRoleChange(current: SiteFilter, from: RoleId, to: RoleId): SiteFilter {
  const toLock = getRole(to).lockedSite;
  if (toLock) return toLock;
  if (getRole(from).lockedSite) return "all";
  return current;
}
