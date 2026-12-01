import type { Tone } from "@/components/common/stat-card";
import type { Device, Fitment, Ownership, Person, Vehicle, VehicleCategory, Vendor } from "@/data/types";

/** Doc 5.2 columns, worked out once per vehicle from the master data and devices. */

export const CATEGORIES: readonly VehicleCategory[] = ["Truck", "Trailer", "Tipper", "DCM", "Bolero", "Pickup", "Crane"];

/** Typical unladen weight and payload per category, used as defaults in Add Vehicle. */
export const CATEGORY_DEFAULTS: Record<VehicleCategory, { tareKg: number; capacityKg: number }> = {
  Truck: { tareKg: 9_400, capacityKg: 16_500 },
  Trailer: { tareKg: 14_500, capacityKg: 30_000 },
  Tipper: { tareKg: 11_600, capacityKg: 16_000 },
  DCM: { tareKg: 4_300, capacityKg: 4_500 },
  Bolero: { tareKg: 1_650, capacityKg: 600 },
  Pickup: { tareKg: 1_900, capacityKg: 1_700 },
  Crane: { tareKg: 14_200, capacityKg: 0 },
};

export const OWNERSHIP_LABEL: Record<Ownership, string> = { ardee: "Ardee-owned", vendor: "Vendor" };

/** Doc 5.2 "Device fitment: Installed / Not installed". */
export const FITMENT_LABEL: Record<Fitment, string> = { fitted: "Installed", not_fitted: "Not installed", not_applicable: "Not installed" };

export type GpsState = "online" | "offline" | "awaiting" | "not_fitted" | "not_applicable";
export const GPS_LABEL: Record<GpsState, string> = {
  online: "Online",
  offline: "Offline",
  awaiting: "Not reporting yet",
  not_fitted: "Not fitted",
  not_applicable: "Not applicable",
};
export const GPS_TONE: Record<GpsState, Tone> = { online: "success", offline: "danger", awaiting: "warning", not_fitted: "neutral", not_applicable: "neutral" };

export type FuelSensorState = "online" | "offline" | "not_installed";
export const FUEL_LABEL: Record<FuelSensorState, string> = { online: "Installed · online", offline: "Installed · offline", not_installed: "Not installed" };
export const FUEL_TONE: Record<FuelSensorState, Tone> = { online: "success", offline: "danger", not_installed: "neutral" };

/** The list segments: GPS-fitted, Ardee without GPS, vendor. */
export type Segment = "all" | "fitted" | "not_fitted" | "vendor";

export function segmentOf(v: Vehicle): Exclude<Segment, "all"> {
  if (v.ownership === "vendor") return "vendor";
  return v.fitment === "fitted" ? "fitted" : "not_fitted";
}

export interface VehicleRow {
  v: Vehicle;
  vendor?: Vendor;
  driver?: Person;
  gpsDevice?: Device;
  fuelSensor?: Device;
  gps: GpsState;
  fuel: FuelSensorState;
  segment: Exclude<Segment, "all">;
}

export function gpsState(v: Vehicle, gpsDevice: Device | undefined): GpsState {
  if (v.fitment === "not_applicable") return "not_applicable";
  if (v.fitment === "not_fitted") return "not_fitted";
  if (!gpsDevice) return "awaiting";
  return gpsDevice.status;
}

export function buildRows(vehicles: readonly Vehicle[], devices: readonly Device[], vendors: readonly Vendor[], people: readonly Person[]): VehicleRow[] {
  const byId = new Map(devices.map((d) => [d.id, d]));
  const vendorById = new Map(vendors.map((v) => [v.id, v]));
  const personById = new Map(people.map((p) => [p.id, p]));
  return vehicles.map((v) => {
    const gpsDevice = v.gpsDeviceId ? byId.get(v.gpsDeviceId) : undefined;
    const fuelSensor = v.fuelSensorId ? byId.get(v.fuelSensorId) : undefined;
    return {
      v,
      vendor: v.vendorId ? vendorById.get(v.vendorId) : undefined,
      driver: v.driverId ? personById.get(v.driverId) : undefined,
      gpsDevice,
      fuelSensor,
      gps: gpsState(v, gpsDevice),
      fuel: fuelSensor ? fuelSensor.status : "not_installed",
      segment: segmentOf(v),
    };
  });
}

export function ownershipText(r: Pick<VehicleRow, "v" | "vendor">): string {
  if (r.v.ownership === "ardee") return "Ardee-owned";
  const rental = r.v.rental ? ` · ${r.v.rental === "monthly" ? "monthly" : "per trip"}` : "";
  return `Vendor${r.vendor ? ` · ${r.vendor.name}` : ""}${rental}`;
}
