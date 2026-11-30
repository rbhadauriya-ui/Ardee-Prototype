import {
  Bell,
  Building2,
  CalendarCheck,
  Contact,
  FileText,
  Fuel,
  LayoutDashboard,
  Map as MapIcon,
  Package,
  Route,
  Scale,
  Settings,
  Truck,
  type LucideIcon,
} from "lucide-react";

/** The requirements doc's 12 navigation items, in its order (section 3), plus Inventory before Reports. */
export type PageId =
  | "overview"
  | "live-map"
  | "vehicles"
  | "drivers"
  | "trips"
  | "hubs"
  | "attendance"
  | "signals"
  | "fuel-energy"
  | "weighbridge"
  | "inventory"
  | "reports"
  | "configuration";

export interface NavItem {
  id: PageId;
  label: string;
  path: string;
  icon: LucideIcon;
  /** The doc's one-line purpose, shown under the page title. */
  purpose: string;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { id: "overview", label: "Overview", path: "/overview", icon: LayoutDashboard, purpose: "Management-level dashboard and action items." },
  { id: "live-map", label: "Live Map", path: "/live-map", icon: MapIcon, purpose: "Map view of GPS-enabled assets and their current status." },
  { id: "vehicles", label: "Vehicles", path: "/vehicles", icon: Truck, purpose: "Vehicle master, device fitment and operational status." },
  { id: "drivers", label: "Drivers", path: "/drivers", icon: Contact, purpose: "Driver records and driver-specific attendance/assignment information." },
  { id: "trips", label: "Trips", path: "/trips", icon: Route, purpose: "Trip count, distance travelled and trip details for selected date ranges." },
  { id: "hubs", label: "Hubs", path: "/hubs", icon: Building2, purpose: "Hub master and hub-wise operational/attendance summary." },
  { id: "attendance", label: "Attendance", path: "/attendance", icon: CalendarCheck, purpose: "Employee and third-party check-in/check-out monitoring." },
  { id: "signals", label: "Signals", path: "/signals", icon: Bell, purpose: "Alerts and events including fuel drains, refuelling and device alerts." },
  { id: "fuel-energy", label: "Fuel & Energy", path: "/fuel-energy", icon: Fuel, purpose: "Fuel levels, refuelling, fuel drops/drains and consumption analysis." },
  { id: "weighbridge", label: "Weighbridge", path: "/weighbridge", icon: Scale, purpose: "ANPR recognition and weighbridge transaction records." },
  { id: "inventory", label: "Inventory", path: "/inventory", icon: Package, purpose: "Plant and site supplies: PPE, welding consumables, dispatch, housekeeping and office stock." },
  { id: "reports", label: "Reports", path: "/reports", icon: FileText, purpose: "Downloadable/filterable operational reports." },
  { id: "configuration", label: "Configuration", path: "/configuration", icon: Settings, purpose: "Sites, hubs, vehicles, people, devices, thresholds and user settings." },
];

export function getNavItem(id: PageId): NavItem {
  const item = NAV_ITEMS.find((n) => n.id === id);
  if (!item) throw new Error(`Unknown page ${id}`);
  return item;
}

export function pageForPath(pathname: string): NavItem | undefined {
  return NAV_ITEMS.find((n) => pathname === n.path || pathname.startsWith(`${n.path}/`));
}
