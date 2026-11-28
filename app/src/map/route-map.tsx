import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { cn } from "@/lib/utils";
import { boundsOf, type LngLat } from "./geometry";
import { MAP_STYLE_URL } from "./status";

export interface RouteLine {
  id: string;
  points: LngLat[];
  color?: string;
  /** Draw dashed (e.g. a planned, not-yet-driven part). */
  dashed?: boolean;
}

export interface RoutePin {
  id: string;
  lngLat: LngLat;
  color: string;
  label?: string;
}

/**
 * A small static map with route lines and pins: used by trip detail, vehicle
 * detail and playback. Re-fits to its content when the content changes.
 */
export function RouteMap({ lines, pins = [], className, fit = true }: { lines: RouteLine[]; pins?: RoutePin[]; className?: string; fit?: boolean }) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!container.current) return;
    const map = new maplibregl.Map({ container: container.current, style: MAP_STYLE_URL, center: [78.3, 17.5], zoom: 9, attributionControl: { compact: true } });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.on("load", () => setReady(true));
    map.on("error", () => {
      if (!map.isStyleLoaded()) setFailed(true);
    });
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      setReady(false);
    };
  }, []);

  // Lines.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const data = {
      type: "FeatureCollection" as const,
      features: lines.map((l) => ({
        type: "Feature" as const,
        properties: { color: l.color ?? "#3156c9", dashed: l.dashed ? 1 : 0 },
        geometry: { type: "LineString" as const, coordinates: l.points },
      })),
    };
    const src = map.getSource("routes") as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(data);
    else {
      map.addSource("routes", { type: "geojson", data });
      map.addLayer({ id: "routes-solid", type: "line", source: "routes", filter: ["==", ["get", "dashed"], 0], paint: { "line-color": ["get", "color"], "line-width": 4, "line-opacity": 0.85 }, layout: { "line-cap": "round", "line-join": "round" } });
      map.addLayer({ id: "routes-dashed", type: "line", source: "routes", filter: ["==", ["get", "dashed"], 1], paint: { "line-color": ["get", "color"], "line-width": 3, "line-opacity": 0.6, "line-dasharray": [2, 2] } });
    }
  }, [lines, ready]);

  // Pins.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    for (const m of markers.current) m.remove();
    markers.current = pins.map((p) => {
      const m = new maplibregl.Marker({ color: p.color, scale: 0.7 }).setLngLat(p.lngLat);
      if (p.label) m.setPopup(new maplibregl.Popup({ offset: 18 }).setText(p.label));
      return m.addTo(map);
    });
  }, [pins, ready]);

  // Fit.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !fit) return;
    const b = boundsOf([...lines.flatMap((l) => l.points), ...pins.map((p) => p.lngLat)]);
    if (!b) return;
    map.fitBounds(b, { padding: 40, maxZoom: 14, duration: 0 });
    // Fit only on content change, not on every pin move during playback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, ready, fit]);

  return (
    <div className={cn("relative min-h-[240px] overflow-hidden rounded-md border", className)}>
      <div className="absolute inset-0">
        <div ref={container} className="h-full w-full" />
      </div>
      {failed && <div className="bg-background/90 absolute inset-0 flex items-center justify-center p-4 text-center text-xs">The map could not load. Check the internet connection.</div>}
      <div className="bg-card/90 text-muted-foreground absolute bottom-1 left-1 rounded px-1.5 py-0.5 text-[10px]">Sample route, drawn between trip points</div>
    </div>
  );
}
