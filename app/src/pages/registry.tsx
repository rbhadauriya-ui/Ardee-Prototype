import type { ComponentType } from "react";
import type { PageId } from "@/config/nav";
import { LiveMapPage } from "./live-map-page";
import { PlaceholderPage } from "./placeholder-page";

/*
 * One line per page. To build a page, swap its placeholder for the real
 * component. Keep to your own lines (see docs/DATA-CONTRACT.md), so merges
 * stay clean. Each page also gets the sub-paths below it (e.g. /vehicles/:id).
 */
export const PAGES: Record<PageId, ComponentType> = {
  overview: () => <PlaceholderPage page="overview" />,
  "live-map": LiveMapPage,
  vehicles: () => <PlaceholderPage page="vehicles" />,
  drivers: () => <PlaceholderPage page="drivers" />,
  trips: () => <PlaceholderPage page="trips" />,
  hubs: () => <PlaceholderPage page="hubs" />,
  attendance: () => <PlaceholderPage page="attendance" />,
  signals: () => <PlaceholderPage page="signals" />,
  "fuel-energy": () => <PlaceholderPage page="fuel-energy" />,
  weighbridge: () => <PlaceholderPage page="weighbridge" />,
  reports: () => <PlaceholderPage page="reports" />,
  configuration: () => <PlaceholderPage page="configuration" />,
};
