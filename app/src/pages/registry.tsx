import type { ComponentType } from "react";
import type { PageId } from "@/config/nav";
import { AttendancePage } from "./attendance/attendance-page";
import { ConfigurationPage } from "./configuration/configuration-page";
import { DriversPage } from "./drivers/drivers-page";
import { FuelPage } from "./fuel/fuel-page";
import { HubsPage } from "./hubs/hubs-page";
import { InventoryPage } from "./inventory/inventory-page";
import { LiveMapPage } from "./live-map/live-map-page";
import { OverviewPage } from "./overview/overview-page";
import { ReportsPage } from "./reports/reports-page";
import { SignalsPage } from "./signals/signals-page";
import { TripsPage } from "./trips/trips-page";
import { VehiclesPage } from "./vehicles/vehicles-page";
import { WeighbridgePage } from "./weighbridge/weighbridge-page";

/*
 * One line per page. To build a page, swap its placeholder for the real
 * component. Keep to your own lines (see docs/DATA-CONTRACT.md), so merges
 * stay clean. Each page also gets the sub-paths below it (e.g. /vehicles/:id).
 */
export const PAGES: Record<PageId, ComponentType> = {
  overview: OverviewPage,
  "live-map": LiveMapPage,
  vehicles: VehiclesPage,
  drivers: DriversPage,
  trips: TripsPage,
  hubs: HubsPage,
  attendance: AttendancePage,
  signals: SignalsPage,
  "fuel-energy": FuelPage,
  weighbridge: WeighbridgePage,
  inventory: InventoryPage,
  reports: ReportsPage,
  configuration: ConfigurationPage,
};
