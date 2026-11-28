import { SITES, type Site, type SiteId } from "@/config/sites";
import type { Place } from "./types";

/** Trip destinations around each region. Coordinates are approximate. */
const DESTINATIONS: Record<Site["region"], readonly Place[]> = {
  Hyderabad: [
    { label: "Bollaram IDA", lat: 17.544, lng: 78.357 },
    { label: "Jeedimetla IDA", lat: 17.513, lng: 78.456 },
    { label: "Isnapur", lat: 17.545, lng: 78.215 },
    { label: "Patancheru IDA", lat: 17.528, lng: 78.264 },
    { label: "Sangareddy", lat: 17.614, lng: 78.082 },
    { label: "Medchal", lat: 17.629, lng: 78.481 },
    { label: "Kandi", lat: 17.6, lng: 78.09 },
    { label: "Gachibowli project site", lat: 17.44, lng: 78.348 },
  ],
  Visakhapatnam: [
    { label: "Vizag Steel Plant", lat: 17.615, lng: 83.195 },
    { label: "Visakhapatnam Port", lat: 17.695, lng: 83.285 },
    { label: "Atchutapuram SEZ", lat: 17.559, lng: 83.009 },
    { label: "Parawada Pharma City", lat: 17.625, lng: 83.07 },
    { label: "Anakapalli", lat: 17.691, lng: 83.004 },
  ],
  Raigad: [
    { label: "JSW Dolvi Gate 3", lat: 18.693, lng: 73.044 },
    { label: "Pen", lat: 18.737, lng: 73.096 },
    { label: "Nagothane", lat: 18.541, lng: 73.134 },
    { label: "JNPT Nhava Sheva", lat: 18.95, lng: 72.95 },
    { label: "Taloja MIDC", lat: 19.07, lng: 73.12 },
  ],
};

export function hubPlace(siteId: SiteId): Place {
  const s = SITES.find((x) => x.id === siteId);
  if (!s) throw new Error(`Unknown site ${siteId}`);
  return { label: `${s.name} · ${s.location}`, lat: s.lat, lng: s.lng };
}

/** Destinations a vehicle from this hub drives to: the region's places plus the other hubs in the region. */
export function destinationsFor(siteId: SiteId): Place[] {
  const site = SITES.find((x) => x.id === siteId);
  if (!site) throw new Error(`Unknown site ${siteId}`);
  const otherHubs = SITES.filter((s) => s.region === site.region && s.id !== siteId).map((s) => hubPlace(s.id));
  return [...DESTINATIONS[site.region], ...otherHubs];
}
