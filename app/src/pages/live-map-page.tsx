import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { PageHeader } from "@/components/layout/page-header";
import { SITES } from "@/config/sites";
import { useFilters } from "@/store/filters";

/** Free light basemap, no key. Needs internet (plan section 3.1). */
const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";
const HUB_COLOR = "#3156c9";

/**
 * Build step 0: the basemap and the 7 hubs, following the site filter.
 * Vehicle markers, filters, playback and the "Recent site visits" layer
 * come in build step 2.
 */
export function LiveMapPage() {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [loadError, setLoadError] = useState(false);
  const { site } = useFilters();

  useEffect(() => {
    if (!container.current) return;
    const map = new maplibregl.Map({
      container: container.current,
      style: STYLE_URL,
      center: [78.3, 17.5],
      zoom: 9,
      attributionControl: { compact: true },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.on("error", (e) => {
      console.warn("[map]", e.error?.message ?? e);
      if (!map.isStyleLoaded()) setLoadError(true);
    });
    for (const s of SITES) {
      const popup = new maplibregl.Popup({ offset: 24 }).setHTML(
        `<strong>${s.name}</strong><br/>${s.location}${s.weighbridge ? "<br/>Weighbridge + ANPR" : ""}`,
      );
      new maplibregl.Marker({ color: HUB_COLOR }).setLngLat([s.lng, s.lat]).setPopup(popup).addTo(map);
    }
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const shown = site === "all" ? SITES : SITES.filter((s) => s.id === site);
    if (shown.length === 1) {
      map.flyTo({ center: [shown[0].lng, shown[0].lat], zoom: 13 });
      return;
    }
    const bounds = new maplibregl.LngLatBounds();
    for (const s of shown) bounds.extend([s.lng, s.lat]);
    map.fitBounds(bounds, { padding: 60, duration: 0 });
  }, [site]);

  return (
    <div className="flex h-full flex-col">
      <PageHeader page="live-map" />
      <div className="relative min-h-[480px] flex-1">
        {/* maplibre's own (unlayered) CSS sets `.maplibregl-map { position: relative }`,
            which beats Tailwind's layered `absolute`, so the map div itself can't be the
            absolutely-positioned box: it would collapse to 0 height. Size it from a wrapper. */}
        <div className="absolute inset-0">
          <div ref={container} className="h-full w-full" />
        </div>
        {loadError && (
          <div className="bg-background/90 absolute inset-0 flex items-center justify-center p-6 text-center text-sm">
            The map could not load. Check the internet connection and refresh.
          </div>
        )}
        <div className="bg-card/95 absolute bottom-3 left-3 rounded-md border px-3 py-2 text-xs shadow-sm">
          <span className="font-bold">7 hubs</span> shown. Vehicle markers, filters, playback and recent
          site visits are being built (step 2).
        </div>
      </div>
    </div>
  );
}
