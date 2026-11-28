import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Site } from "@/config/sites";
import { CLASS_LABEL } from "@/data/weighbridge";
import { formatPlate } from "@/data/plates";
import type { LiveStatus } from "@/data/types";
import { fmtDateTime } from "@/lib/format";
import { boundsOf, type LngLat } from "@/map/geometry";
import { MAP_STYLE_URL, STATUS_HEX, STATUS_LABEL } from "@/map/status";
import type { FlyRequest, LiveVehicle, SiteVisitGroup } from "./types";

export const HUB_COLOR = "#3156c9";
export const PLAYBACK_COLOR = "#3156c9";
export const VISIT_COLOR = "#4b5563";

/** Small SVG glyph for a status: arrow (moving), square (stopped), bars (idle), hollow (offline). */
export function statusGlyph(status: LiveStatus, size: number, heading = 0, ring = false): string {
  const c = STATUS_HEX[status];
  const r = size / 2;
  const stroke = ring ? `<circle cx="${r}" cy="${r}" r="${r - 1}" fill="none" stroke="#111827" stroke-width="2"/>` : "";
  const rr = r - (ring ? 3 : 1.5);
  let inner = "";
  if (status === "moving") {
    inner = `<g transform="rotate(${heading.toFixed(0)} ${r} ${r})"><path d="M ${r} ${r * 0.42} L ${r * 1.4} ${r * 1.45} L ${r} ${r * 1.2} L ${r * 0.6} ${r * 1.45} Z" fill="#fff"/></g>`;
  } else if (status === "stopped") {
    const s = r * 0.62;
    inner = `<rect x="${r - s / 2}" y="${r - s / 2}" width="${s}" height="${s}" rx="1" fill="#fff"/>`;
  } else if (status === "idle") {
    const h = r * 0.8;
    inner = `<rect x="${r * 0.66}" y="${r - h / 2}" width="${r * 0.22}" height="${h}" fill="#fff"/><rect x="${r * 1.12}" y="${r - h / 2}" width="${r * 0.22}" height="${h}" fill="#fff"/>`;
  }
  // Offline: hollow, dashed outline, small dot. Others: filled, white outline.
  const body =
    status === "offline"
      ? `<circle cx="${r}" cy="${r}" r="${rr}" fill="#fff" stroke="${c}" stroke-width="2" stroke-dasharray="3 2"/><circle cx="${r}" cy="${r}" r="${r * 0.35}" fill="${c}"/>`
      : `<circle cx="${r}" cy="${r}" r="${rr}" fill="${c}" stroke="#fff" stroke-width="2"/>`;
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">${stroke}${body}${inner}</svg>`;
}

interface Props {
  vehicles: LiveVehicle[];
  selectedId?: string;
  onSelect: (id: string) => void;
  hubs: readonly Site[];
  visits?: SiteVisitGroup[];
  playbackLines: LngLat[][];
  playbackMarker?: { lngLat: LngLat; heading: number };
  /** Fit the view to the playback routes whenever this changes (0 = never). */
  routesFitKey: number;
  fly?: FlyRequest;
  /** Fit the view to these points whenever `fitKey` changes. */
  fitKey: string;
  fitPoints: LngLat[];
}

interface VehicleMarker {
  marker: maplibregl.Marker;
  el: HTMLDivElement;
  html: string;
}

function el(tag: string, text?: string, style?: string): HTMLElement {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (style) e.setAttribute("style", style);
  return e;
}

/**
 * The Live Map's map: hubs, live vehicle markers, the playback route and
 * marker, and the separate "Recent site visits" layer. All imperative
 * maplibre work lives here; the page passes plain data in.
 */
export function FleetMap({ vehicles, selectedId, onSelect, hubs, visits, playbackLines, playbackMarker, routesFitKey, fly, fitKey, fitPoints }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const vMarkers = useRef(new Map<string, VehicleMarker>());
  const hubMarkers = useRef<maplibregl.Marker[]>([]);
  const visitMarkers = useRef<maplibregl.Marker[]>([]);
  const pbMarker = useRef<{ marker: maplibregl.Marker; el: HTMLDivElement } | null>(null);

  useEffect(() => {
    if (!container.current) return;
    const map = new maplibregl.Map({ container: container.current, style: MAP_STYLE_URL, center: [78.3, 17.5], zoom: 9, attributionControl: { compact: true } });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.on("load", () => setReady(true));
    map.on("error", (e) => {
      console.warn("[map]", e.error?.message ?? e);
      if (!map.isStyleLoaded()) setLoadError(true);
    });
    mapRef.current = map;
    const markers = vMarkers.current;
    return () => {
      markers.clear();
      hubMarkers.current = [];
      visitMarkers.current = [];
      pbMarker.current = null;
      map.remove();
      mapRef.current = null;
      setReady(false);
    };
  }, []);

  // Hubs.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    for (const m of hubMarkers.current) m.remove();
    hubMarkers.current = hubs.map((s) => {
      const box = el("div");
      box.append(el("strong", s.name), el("div", s.location));
      if (s.weighbridge) box.append(el("div", "Weighbridge + ANPR gate"));
      return new maplibregl.Marker({ color: HUB_COLOR, scale: 0.8 })
        .setLngLat([s.lng, s.lat])
        .setPopup(new maplibregl.Popup({ offset: 24 }).setDOMContent(box))
        .addTo(map);
    });
  }, [hubs]);

  // Live vehicles: reuse markers, move them on each tick.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const seen = new Set<string>();
    for (const { v, pos } of vehicles) {
      seen.add(v.id);
      const selected = v.id === selectedId;
      const size = selected ? 30 : 22;
      const html = statusGlyph(v.status, size, pos.heading, selected);
      let m = vMarkers.current.get(v.id);
      if (!m) {
        const div = document.createElement("div");
        div.style.cursor = "pointer";
        div.style.lineHeight = "0";
        div.addEventListener("click", (e) => {
          e.stopPropagation();
          onSelectRef.current(v.id);
        });
        m = { marker: new maplibregl.Marker({ element: div }).setLngLat(pos.lngLat).addTo(map), el: div, html: "" };
        vMarkers.current.set(v.id, m);
      }
      if (m.html !== html) {
        m.el.innerHTML = html;
        m.html = html;
      }
      m.el.title = `${formatPlate(v.id)} · ${STATUS_LABEL[v.status]}`;
      m.el.style.zIndex = selected ? "3" : v.status === "moving" ? "2" : "1";
      m.marker.setLngLat(pos.lngLat);
    }
    for (const [id, m] of vMarkers.current) {
      if (!seen.has(id)) {
        m.marker.remove();
        vMarkers.current.delete(id);
      }
    }
  }, [vehicles, selectedId]);

  // Recent site visits: one grey square per gate, separate from live vehicles.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    for (const m of visitMarkers.current) m.remove();
    visitMarkers.current = (visits ?? []).map((g) => {
      const div = el(
        "div",
        String(g.detections.length),
        `min-width:22px;height:22px;padding:0 4px;background:${VISIT_COLOR};color:#fff;border:2px solid #fff;border-radius:3px;font:600 11px/18px system-ui,sans-serif;text-align:center;box-shadow:0 1px 3px rgba(0,0,0,.35);cursor:pointer`,
      );
      div.title = "Recent site visits: last detected at gate";
      const box = el("div", undefined, "max-height:220px;overflow:auto;font-size:12px;min-width:200px");
      box.append(el("strong", "Last detected at gate"), el("div", "Gate / ANPR record, not live GPS", "color:#6b7280;margin-bottom:4px"));
      for (const d of g.detections) {
        const row = el("div", undefined, "display:flex;justify-content:space-between;gap:8px;padding:2px 0;border-top:1px solid #e5e7eb");
        row.append(el("span", `${formatPlate(d.plate)} · ${CLASS_LABEL[d.cls]}`, "font-family:monospace"), el("span", fmtDateTime(d.time), "color:#6b7280;white-space:nowrap"));
        box.append(row);
      }
      // Offset to the side of the hub pin so both stay clickable.
      return new maplibregl.Marker({ element: div, offset: [26, -10] })
        .setLngLat(g.lngLat)
        .setPopup(new maplibregl.Popup({ offset: 16, maxWidth: "300px" }).setDOMContent(box))
        .addTo(map);
    });
  }, [visits]);

  // Playback routes.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const data = {
      type: "FeatureCollection" as const,
      features: playbackLines.map((points) => ({ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: points } })),
    };
    const src = map.getSource("playback") as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(data);
    else {
      map.addSource("playback", { type: "geojson", data });
      map.addLayer({
        id: "playback-routes",
        type: "line",
        source: "playback",
        paint: { "line-color": PLAYBACK_COLOR, "line-width": 3, "line-opacity": 0.55 },
        layout: { "line-cap": "round", "line-join": "round" },
      });
    }
  }, [playbackLines, ready]);

  // Camera: show the whole playback route when asked (Play from the start).
  const linesRef = useRef(playbackLines);
  linesRef.current = playbackLines;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !routesFitKey) return;
    const b = boundsOf(linesRef.current.flat());
    if (b) map.fitBounds(b, { padding: 80, maxZoom: 13, duration: 600 });
  }, [routesFitKey, ready]);

  // Playback marker.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!playbackMarker) {
      pbMarker.current?.marker.remove();
      pbMarker.current = null;
      return;
    }
    if (!pbMarker.current) {
      const div = document.createElement("div");
      div.style.lineHeight = "0";
      div.style.zIndex = "4";
      div.title = "Route playback";
      pbMarker.current = { el: div, marker: new maplibregl.Marker({ element: div }).setLngLat(playbackMarker.lngLat).addTo(map) };
    }
    const r = 13;
    pbMarker.current.el.innerHTML = `<svg width="26" height="26" viewBox="0 0 26 26"><circle cx="${r}" cy="${r}" r="11" fill="${PLAYBACK_COLOR}" stroke="#fff" stroke-width="2.5"/><g transform="rotate(${playbackMarker.heading.toFixed(0)} ${r} ${r})"><path d="M 13 6 L 17.5 18 L 13 15.5 L 8.5 18 Z" fill="#fff"/></g></svg>`;
    pbMarker.current.marker.setLngLat(playbackMarker.lngLat);
  }, [playbackMarker]);

  // Camera: fly to a picked vehicle.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !fly) return;
    map.flyTo({ center: fly.lngLat, zoom: Math.max(map.getZoom(), fly.zoom ?? 12), duration: 800 });
  }, [fly]);

  // Camera: fit the site scope (on load and when the site changes).
  const fitPointsRef = useRef(fitPoints);
  fitPointsRef.current = fitPoints;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const pts = fitPointsRef.current;
    if (pts.length === 1) {
      map.jumpTo({ center: pts[0], zoom: 12 });
      return;
    }
    const b = boundsOf(pts);
    if (b) map.fitBounds(b, { padding: 60, maxZoom: 13, duration: 0 });
  }, [fitKey, ready]);

  return (
    <div className="relative h-full w-full">
      {/* maplibre's own (unlayered) CSS sets `.maplibregl-map { position: relative }`,
          which beats Tailwind's layered `absolute`, so the map div itself can't be the
          absolutely-positioned box: it would collapse to 0 height. Size it from a wrapper. */}
      <div className="absolute inset-0">
        <div ref={container} className="h-full w-full" />
      </div>
      {loadError && (
        <div className="bg-background/90 absolute inset-0 z-10 flex items-center justify-center p-6 text-center text-sm">
          The map could not load. Check the internet connection and refresh.
        </div>
      )}
    </div>
  );
}
