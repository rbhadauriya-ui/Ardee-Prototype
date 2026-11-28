import { describe, expect, it } from "vitest";
import { buildDataset } from "@/data/dataset";
import { hubPlace } from "@/data/places";
import { MINUTE } from "@/data/time";
import { pointAlong, positionOnTrip, routePoints, tripRoute, tripsByVehicle, vehiclePosition } from "./geometry";

const NOW = new Date(2026, 10, 28, 11, 30);
const data = buildDataset(NOW);
const now = NOW.getTime();
const byVehicle = tripsByVehicle(data.trips);

describe("routes", () => {
  it("start and end at the trip's places, and are the same every time", () => {
    const from = { label: "A", lat: 17.5, lng: 78.2 };
    const to = { label: "B", lat: 17.6, lng: 78.4 };
    const pts = routePoints(from, to, "seed");
    expect(pts[0]).toEqual([78.2, 17.5]);
    expect(pts[pts.length - 1]).toEqual([78.4, 17.6]);
    expect(routePoints(from, to, "seed")).toEqual(pts);
  });

  it("pointAlong goes from the first point to the last", () => {
    const line: [number, number][] = [
      [0, 0],
      [10, 0],
    ];
    expect(pointAlong(line, 0)).toEqual([0, 0]);
    expect(pointAlong(line, 0.5)).toEqual([5, 0]);
    expect(pointAlong(line, 1)).toEqual([10, 0]);
  });
});

describe("vehicle positions (DATA-CONTRACT map table)", () => {
  it("never places a vehicle without GPS", () => {
    for (const v of data.master.vehicles.filter((x) => x.fitment !== "fitted")) {
      expect(vehiclePosition(v, byVehicle.get(v.id) ?? [], now)).toBeUndefined();
    }
  });

  it("places every GPS-fitted vehicle", () => {
    const fitted = data.master.vehicles.filter((x) => x.fitment === "fitted");
    expect(fitted).toHaveLength(35);
    for (const v of fitted) expect(vehiclePosition(v, byVehicle.get(v.id) ?? [], now)).toBeDefined();
  });

  it("puts a moving vehicle on its in-progress trip, with speed and ignition on", () => {
    const moving = data.master.vehicles.filter((v) => v.status === "moving");
    expect(moving).toHaveLength(18);
    for (const v of moving) {
      const pos = vehiclePosition(v, byVehicle.get(v.id) ?? [], now)!;
      expect(pos.trip?.status).toBe("in_progress");
      expect(pos.lngLat).toEqual(positionOnTrip(pos.trip!, now));
      expect(pos.speedKmh).toBeGreaterThan(0);
      expect(pos.ignition).toBe("on");
    }
  });

  it("puts a stopped vehicle at the end of its last trip, or its hub", () => {
    for (const v of data.master.vehicles.filter((x) => x.status === "stopped")) {
      const trips = byVehicle.get(v.id) ?? [];
      const pos = vehiclePosition(v, trips, now)!;
      expect(pos.speedKmh).toBe(0);
      const last = [...trips].reverse().find((t) => t.start <= now);
      if (!last) {
        const hub = hubPlace(v.homeSiteId);
        expect(pos.lngLat).toEqual([hub.lng, hub.lat]);
      } else if (last.status !== "cancelled" && last.end <= now) {
        expect(pos.lngLat).toEqual([last.to.lng, last.to.lat]);
      }
    }
  });

  it("reports an offline vehicle where it was when it last reported", () => {
    for (const v of data.master.vehicles.filter((x) => x.status === "offline")) {
      const pos = vehiclePosition(v, byVehicle.get(v.id) ?? [], now)!;
      expect(pos.at).toBe(now - (v.offlineForMin ?? 60) * MINUTE);
      expect(pos.speedKmh).toBe(0);
    }
  });

  it("draws a route for every trip", () => {
    for (const t of data.trips.slice(0, 200)) expect(tripRoute(t).length).toBeGreaterThanOrEqual(2);
  });
});
