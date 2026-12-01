import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { FilterBar, FilterSelect, SearchInput } from "@/components/common/filters";
import { PageHeader } from "@/components/layout/page-header";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { SITES, type SiteFilter } from "@/config/sites";
import { levelAt } from "@/data/fuel";
import { normalizePlate } from "@/data/plates";
import type { LiveStatus, VehicleCategory } from "@/data/types";
import { cn } from "@/lib/utils";
import { tripRoute, tripsByVehicle, vehiclePosition, type LngLat } from "@/map/geometry";
import { STATUS_LABEL } from "@/map/status";
import { useFilters } from "@/store/filters";
import { inRange, inSite, useDevices, useFuelData, usePeople, useTrips, useVehicles, useWeighbridge } from "@/store/selectors";
import { FleetMap, HUB_COLOR, PLAYBACK_COLOR, statusGlyph, VISIT_COLOR } from "./fleet-map";
import { buildTimeline, usePlayback } from "./playback";
import type { FlyRequest, LiveVehicle, SiteVisitGroup } from "./types";
import { VehiclePanel, type FuelInfo } from "./vehicle-panel";
import { SiteVisitList, VehicleList } from "./vehicle-list";

type MapStatus = Exclude<LiveStatus, "no_gps">;
type FitmentFilter = "all" | "fuel_sensor" | "no_fuel_sensor";

const STATUSES: readonly MapStatus[] = ["moving", "stopped", "idle", "offline"];
const STATUS_ORDER: Record<MapStatus, number> = { moving: 0, idle: 1, stopped: 2, offline: 3 };
/** Gate classes shown as recent site visits: registered vendor vehicles only. */
const OUTSIDE_CLASSES = new Set(["vendor"]);

/** Doc 5.1. */
export function LiveMapPage() {
  const { now, range, site: globalSite, rangeText, datePreset } = useFilters();
  const nowMs = now.getTime();
  const vehicles = useVehicles();
  const trips = useTrips();
  const people = usePeople();
  const devices = useDevices();
  const fuel = useFuelData();
  const wb = useWeighbridge();
  const [params, setParams] = useSearchParams();

  const [localSite, setLocalSite] = useState<SiteFilter>("all");
  const [category, setCategory] = useState<"all" | VehicleCategory>("all");
  const [status, setStatus] = useState<"all" | MapStatus>("all");
  const [fitment, setFitment] = useState<FitmentFilter>("all");
  const [query, setQuery] = useState("");
  const [showVisits, setShowVisits] = useState(false);
  const [fly, setFly] = useState<FlyRequest>();
  const [routesFitKey, setRoutesFitKey] = useState(0);

  // The top-bar site wins; the local one narrows "All Sites".
  const site: SiteFilter = globalSite !== "all" ? globalSite : localSite;
  const selectedId = params.get("vehicle") ?? undefined;
  const setSelected = (id: string | null) =>
    setParams(
      (p) => {
        if (id) p.set("vehicle", id);
        else p.delete("vehicle");
        return p;
      },
      { replace: true },
    );

  const tripsBy = useMemo(() => tripsByVehicle(trips), [trips]);

  // Every vehicle in the site scope, for the "not on the map" note.
  const inScope = useMemo(() => vehicles.filter((v) => inSite(v.homeSiteId, site)), [vehicles, site]);

  // GPS-fitted vehicles in scope, placed for "now". Status is never changed.
  const live: LiveVehicle[] = useMemo(() => {
    const out: LiveVehicle[] = [];
    for (const v of inScope) {
      const pos = vehiclePosition(v, tripsBy.get(v.id) ?? [], nowMs);
      if (pos) out.push({ v, pos });
    }
    return out.sort((a, b) => STATUS_ORDER[a.v.status as MapStatus] - STATUS_ORDER[b.v.status as MapStatus] || a.v.id.localeCompare(b.v.id));
  }, [inScope, tripsBy, nowMs]);

  const counts = useMemo(() => {
    const c: Record<MapStatus, number> = { moving: 0, stopped: 0, idle: 0, offline: 0 };
    for (const { v } of live) if (v.status in c) c[v.status as MapStatus]++;
    return c;
  }, [live]);
  const notShown = {
    noGps: inScope.filter((v) => v.ownership === "ardee" && v.fitment !== "fitted").length,
    vendor: inScope.filter((v) => v.ownership === "vendor").length,
  };

  const categories = useMemo(() => [...new Set(live.map((x) => x.v.category))].sort(), [live]);

  const q = normalizePlate(query);
  const shown = useMemo(
    () =>
      live.filter(
        ({ v }) =>
          (category === "all" || v.category === category) &&
          (status === "all" || v.status === status) &&
          (fitment === "all" || (fitment === "fuel_sensor") === Boolean(v.fuelSensorId)) &&
          (!q || v.id.includes(q)),
      ),
    [live, category, status, fitment, q],
  );

  const selected = live.find((x) => x.v.id === selectedId);
  const onMap = useMemo(() => (selected && !shown.includes(selected) ? [...shown, selected] : shown), [shown, selected]);

  // ---------------------------------------------------------- playback --
  // Freeze "now" for playback while the vehicle and range stay the same, so the
  // 30-second clock tick doesn't restart it.
  const pbKey = `${selectedId}|${datePreset}|${range.from.getTime()}`;
  const [snap, setSnap] = useState({ key: pbKey, now: nowMs });
  if (snap.key !== pbKey) setSnap({ key: pbKey, now: nowMs });
  const pbNow = snap.key === pbKey ? snap.now : nowMs;
  const pbTo = Math.min(range.to.getTime(), pbNow);
  const pbFrom = range.from.getTime();

  const selTrips = useMemo(
    () => (selectedId ? (tripsBy.get(selectedId) ?? []).filter((t) => inRange(t.start, { from: new Date(pbFrom), to: new Date(pbTo) })) : []),
    [tripsBy, selectedId, pbFrom, pbTo],
  );
  const timeline = useMemo(() => buildTimeline(selTrips, pbTo), [selTrips, pbTo]);
  const playback = usePlayback(timeline);
  const hasSelected = Boolean(selected);
  const playbackLines = useMemo(() => (hasSelected ? timeline.segments.map((s) => tripRoute(s.trip)) : []), [timeline, hasSelected]);
  const showPbMarker = Boolean(selected && playback.frame && (playback.playing || playback.at > 0));
  const pbMarker = showPbMarker && playback.frame ? { lngLat: playback.frame.lngLat, heading: playback.frame.heading } : undefined;
  const panelPlayback = {
    ...playback,
    toggle: () => {
      if (!playback.playing && (playback.at === 0 || playback.at >= timeline.total)) setRoutesFitKey((k) => k + 1);
      playback.toggle();
    },
  };

  // ------------------------------------------------------ details data --
  const driver = selected?.v.driverId ? people.find((p) => p.id === selected.v.driverId) : undefined;
  const gpsDevice = selected ? devices.find((d) => d.type === "gps_tracker" && (d.id === selected.v.gpsDeviceId || d.vehicleId === selected.v.id)) : undefined;
  const fuelSensor = selected?.v.fuelSensorId ? devices.find((d) => d.type === "fuel_sensor" && d.vehicleId === selected.v.id) : undefined;
  let fuelInfo: FuelInfo | undefined;
  if (selected?.v.fuelSensorId) {
    const f = fuel.byVehicle.get(selected.v.id);
    if (f) {
      const at = Math.min(selected.pos.at, f.reportingUntil);
      fuelInfo = { litres: levelAt(f.points, at), tankL: f.tankL, at };
    }
  }

  // -------------------------------------------------- recent site visits --
  const visits: SiteVisitGroup[] = useMemo(() => {
    const bySite = new Map<string, Map<string, (typeof wb.detections)[number]>>();
    for (const d of wb.detections) {
      if (!d.plate || !OUTSIDE_CLASSES.has(d.cls) || !inSite(d.siteId, site) || !inRange(d.time, range)) continue;
      let plates = bySite.get(d.siteId);
      if (!plates) bySite.set(d.siteId, (plates = new Map()));
      const prev = plates.get(d.plate);
      if (!prev || d.time > prev.time) plates.set(d.plate, d);
    }
    return SITES.filter((s) => bySite.has(s.id)).map((s) => ({
      siteId: s.id,
      lngLat: [s.lng, s.lat] as LngLat,
      detections: [...bySite.get(s.id)!.values()].sort((a, b) => b.time - a.time),
    }));
  }, [wb, site, range]);
  const visitCount = visits.reduce((s, g) => s + g.detections.length, 0);

  // ------------------------------------------------------------- camera --
  const hubs = useMemo(() => SITES.filter((s) => inSite(s.id, site)), [site]);
  const fitPoints: LngLat[] = useMemo(() => hubs.map((s) => [s.lng, s.lat] as LngLat), [hubs]);
  const pick = (id: string) => {
    setSelected(id);
    const item = live.find((x) => x.v.id === id);
    if (item) setFly({ key: Date.now(), lngLat: item.pos.lngLat, zoom: 13 });
  };

  const siteOptions = [{ value: "all" as SiteFilter, label: "All sites" }, ...SITES.map((s) => ({ value: s.id as SiteFilter, label: `${s.name} · ${s.location}` }))];

  return (
    <div className="flex h-full flex-col">
      <PageHeader page="live-map" />
      <div className="border-b px-6 py-3">
        <FilterBar>
          {globalSite === "all" ? (
            <FilterSelect label="Site" value={localSite} onChange={setLocalSite} options={siteOptions} />
          ) : (
            <span className="bg-muted text-muted-foreground rounded-md px-2.5 py-1.5 text-xs">Site: set in the top bar</span>
          )}
          <FilterSelect label="Type" value={category} onChange={setCategory} options={[{ value: "all", label: "All types" }, ...categories.map((c) => ({ value: c, label: c }))]} />
          <FilterSelect label="Status" value={status} onChange={setStatus} options={[{ value: "all", label: "All statuses" }, ...STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))]} />
          <FilterSelect
            label="Devices"
            value={fitment}
            onChange={setFitment}
            options={[
              { value: "all", label: "All GPS vehicles" },
              { value: "fuel_sensor", label: "GPS + fuel sensor" },
              { value: "no_fuel_sensor", label: "GPS, no fuel sensor" },
            ]}
          />
          <SearchInput value={query} onChange={setQuery} placeholder="Search registration no." />
          <div className="ml-auto flex items-center gap-2">
            <Switch id="lm-visits" checked={showVisits} onCheckedChange={setShowVisits} />
            <Label htmlFor="lm-visits" className="text-sm">
              Recent site visits
            </Label>
          </div>
        </FilterBar>
      </div>

      <div className="flex min-h-[520px] flex-1">
        <aside className="flex w-[300px] shrink-0 flex-col border-r">
          <div className="text-muted-foreground border-b px-3 py-2 text-xs">
            <span className="text-foreground font-semibold">{shown.length}</span> of {live.length} GPS vehicles
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <VehicleList items={shown} selectedId={selectedId} now={nowMs} onPick={pick} />
            {showVisits && (
              <div className="border-t-4">
                <div className="bg-muted/60 border-b px-3 py-2">
                  <div className="text-xs font-semibold">Recent site visits ({visitCount})</div>
                  <div className="text-muted-foreground text-[11px]">Vendor vehicles, last detected at gate (ANPR). Not live GPS.</div>
                </div>
                <SiteVisitList groups={visits} now={nowMs} onPick={(g) => setFly({ key: Date.now(), lngLat: g.lngLat, zoom: 13 })} />
              </div>
            )}
          </div>
        </aside>

        <div className="relative min-w-0 flex-1">
          <FleetMap
            vehicles={onMap}
            selectedId={selectedId}
            onSelect={pick}
            hubs={hubs}
            visits={showVisits ? visits : undefined}
            playbackLines={playbackLines}
            playbackMarker={pbMarker}
            routesFitKey={routesFitKey}
            fly={fly}
            fitKey={site}
            fitPoints={fitPoints}
          />

          {/* Legend: click a status to filter by it. */}
          <div className="bg-card/95 absolute bottom-3 left-3 z-[1] max-w-[340px] rounded-md border px-3 py-2 text-xs shadow-sm">
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {STATUSES.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatus(status === s ? "all" : s)}
                  className={cn("flex items-center gap-1.5 rounded px-1 py-0.5 hover:bg-accent", status === s && "bg-accent ring-ring/40 ring-1")}
                  aria-pressed={status === s}
                >
                  <span className="leading-none" aria-hidden dangerouslySetInnerHTML={{ __html: statusGlyph(s, 16, 45) }} />
                  {STATUS_LABEL[s]} <span className="font-bold tabular-nums">{counts[s]}</span>
                </button>
              ))}
            </div>
            <div className="text-muted-foreground mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t pt-1.5">
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full" style={{ background: HUB_COLOR }} aria-hidden /> Hub
              </span>
              {showVisits && (
                <span className="flex items-center gap-1.5">
                  <span className="size-3 rounded-[2px]" style={{ background: VISIT_COLOR }} aria-hidden /> Last detected at gate (not GPS)
                </span>
              )}
              {playbackLines.length > 0 && (
                <span className="flex items-center gap-1.5">
                  <span className="h-0.5 w-4" style={{ background: PLAYBACK_COLOR }} aria-hidden /> Playback route
                </span>
              )}
            </div>
            <div className="text-muted-foreground mt-1 text-[11px]">
              Not on the map: {notShown.noGps} Ardee vehicles without GPS, {notShown.vendor} vendor vehicles (gate records only).
            </div>
          </div>

          {selected && (
            <div className="absolute top-3 right-12 bottom-3 z-[2] flex items-start">
              <VehiclePanel
                item={selected}
                now={nowMs}
                driver={driver}
                gpsDevice={gpsDevice}
                fuelSensor={fuelSensor}
                fuel={fuelInfo}
                timeline={timeline}
                playback={panelPlayback}
                rangeText={rangeText}
                onClose={() => setSelected(null)}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
