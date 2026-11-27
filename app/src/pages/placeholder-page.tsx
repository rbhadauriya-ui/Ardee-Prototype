import { Hammer } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { PageId } from "@/config/nav";

/**
 * What each page will show (requirements doc section 5), until the page is
 * built. `step` is the build phase in the plan.
 */
const PLANNED: Record<Exclude<PageId, "live-map">, { step: number; items: string[] }> = {
  overview: {
    step: 2,
    items: [
      "11 KPI cards: online, offline, moving, stopped, total fleet, trips, distance, hubs, attendance, fuel alerts, weighbridge",
      "Vehicle status, attendance, trip, fuel and site/hub summaries",
      "Needs your action table with View / Review / Assign / Open",
      "Recent activity feed",
    ],
  },
  vehicles: {
    step: 2,
    items: [
      "Fleet inventory with device-fitted and non-fitted vehicles kept apart",
      "Registration, category, ownership, site, fitment, GPS/dash camera, fuel sensor, status, driver",
      "Vehicle detail: summary, device, location, trips, fuel, signals, weighbridge history",
      "Add, edit, search, filters and export",
    ],
  },
  drivers: {
    step: 3,
    items: [
      "Registered, checked in, checked out and yet to check in",
      "Driver list: name, ID, mobile, licence, vehicle, hub, attendance status",
      "Driver profile: attendance history, assigned vehicle, trip history",
    ],
  },
  trips: {
    step: 3,
    items: [
      "Total, completed, in-progress and cancelled trips, and total distance",
      "Vehicle-wise trip count, kilometres, average distance and duration",
      "Trip detail with timeline and route map",
    ],
  },
  hubs: {
    step: 3,
    items: [
      "7 hub cards: vehicles, people rostered, attendance device status",
      "Hub detail: attendance, vehicles, recent check-ins/check-outs, site activity",
    ],
  },
  attendance: {
    step: 3,
    items: [
      "Employees and third-party personnel: checked in, checked out, yet to check in",
      "Filters: employee / third party, hub, shift, status",
      "Exceptions: missed check-in, missed check-out, device offline",
      "Hub attendance devices: connectivity and last sync",
    ],
  },
  signals: {
    step: 4,
    items: [
      "One inbox for fuel, GPS/vehicle, ANPR/weighbridge and attendance events",
      "Severity: Critical, High, Medium, Low",
      "Open → Acknowledge → Resolve, with notes and status history",
    ],
  },
  "fuel-energy": {
    step: 4,
    items: [
      "Sensors fitted, online and offline; vehicles without a sensor",
      "Latest level in litres and percent per vehicle",
      "Refuelling and drop/drain events, consumption by vehicle",
    ],
  },
  weighbridge: {
    step: 5,
    items: [
      "Live feed (simulated): vehicles arrive, plates are read and classified, weight settles",
      "Weighments with tare, gross, net, direction and status",
      "ANPR detections linked to weighments; exceptions; manual plate correction",
    ],
  },
  reports: {
    step: 5,
    items: ["9 reports with date range and filters", "Export CSV"],
  },
  configuration: {
    step: 5,
    items: [
      "Sites, hubs, vehicles, people, devices, thresholds and user settings",
      "Reset demo data",
    ],
  },
};

export function PlaceholderPage({ page }: { page: Exclude<PageId, "live-map"> }) {
  const plan = PLANNED[page];
  return (
    <>
      <PageHeader page={page} />
      <div className="p-6">
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Hammer className="text-muted-foreground size-4" aria-hidden />
              Being built (step {plan.step})
            </CardTitle>
            <CardDescription>This page will show:</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {plan.items.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
