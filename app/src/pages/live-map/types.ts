import type { SiteId } from "@/config/sites";
import type { DetectionView } from "@/data/weighbridge";
import type { Vehicle } from "@/data/types";
import type { LngLat, VehiclePosition } from "@/map/geometry";

/** A GPS-fitted vehicle with its position for "now". */
export interface LiveVehicle {
  v: Vehicle;
  pos: VehiclePosition;
}

/** Outside vehicles last seen at one site's gate (ANPR), for the "Recent site visits" layer. */
export interface SiteVisitGroup {
  siteId: SiteId;
  lngLat: LngLat;
  /** Latest detection per plate, newest first. */
  detections: DetectionView[];
}

/** A one-off request to move the camera. `key` changes on every request. */
export interface FlyRequest {
  key: number;
  lngLat: LngLat;
  zoom?: number;
}
