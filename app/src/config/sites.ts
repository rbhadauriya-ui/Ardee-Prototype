/**
 * Ardee's sites / hubs (requirements doc section 6). Names are the doc's
 * sample master data; coordinates are approximate, placed from the map.
 */
export type SiteId =
  | "unit-1"
  | "unit-2"
  | "unit-3"
  | "unit-4"
  | "unit-5"
  | "unit-6"
  | "unit-7";

export type SiteFilter = SiteId | "all";

export interface Site {
  id: SiteId;
  name: string;
  location: string;
  region: "Hyderabad" | "Visakhapatnam" | "Raigad";
  lat: number;
  lng: number;
  /** Has a weighbridge with an ANPR camera (plan 3.3). */
  weighbridge: boolean;
}

export const SITES: readonly Site[] = [
  { id: "unit-1", name: "Unit 1", location: "Gagillapur", region: "Hyderabad", lat: 17.5555, lng: 78.4185, weighbridge: true },
  { id: "unit-2", name: "Unit 2", location: "Pashamylaram / Patancheru", region: "Hyderabad", lat: 17.5372, lng: 78.1873, weighbridge: true },
  { id: "unit-3", name: "Unit 3", location: "Patancheru", region: "Hyderabad", lat: 17.5305, lng: 78.2652, weighbridge: false },
  { id: "unit-4", name: "Unit 4", location: "Sitharampur", region: "Hyderabad", lat: 17.5605, lng: 78.1702, weighbridge: false },
  { id: "unit-5", name: "Unit 5", location: "Vizag", region: "Visakhapatnam", lat: 17.6905, lng: 83.2105, weighbridge: true },
  { id: "unit-6", name: "Unit 6", location: "Vizag", region: "Visakhapatnam", lat: 17.6102, lng: 83.0805, weighbridge: false },
  { id: "unit-7", name: "Unit 7", location: "JSW Dolvi", region: "Raigad", lat: 18.6862, lng: 73.0352, weighbridge: false },
];

export function getSite(id: SiteId): Site {
  const site = SITES.find((s) => s.id === id);
  if (!site) throw new Error(`Unknown site ${id}`);
  return site;
}

export function siteLabel(filter: SiteFilter): string {
  if (filter === "all") return "All Sites";
  const s = getSite(filter);
  return `${s.name} · ${s.location}`;
}
