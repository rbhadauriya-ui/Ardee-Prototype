import { useMemo, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { ArrowRight, Building2, CalendarCheck, Fuel, Gauge, Navigation, Pause, Route, Scale, Truck, Wifi, WifiOff } from "lucide-react";
import { Pill, SEVERITY_LABEL, SEVERITY_TONE, SeverityBadge } from "@/components/common/badges";
import { SimpleTable, type Column } from "@/components/common/simple-table";
import { StatCard, type Tone } from "@/components/common/stat-card";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import type { PageId } from "@/config/nav";
import { SITES, getSite, type Site } from "@/config/sites";
import { isRostered } from "@/data/attendance";
import { SEVERITY_ORDER } from "@/data/signals";
import { kmSoFar } from "@/data/trips";
import { fmtKm, fmtL, fmtNum, fmtWhen, pct } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useFilters } from "@/store/filters";
import { inRange, inSite, useAttendance, useFuelEvents, usePeople, useSignals, useTrips, useVehicles, useWeighbridge, type SignalRow } from "@/store/selectors";
import { CATEGORY_META, ONGOING_TYPES } from "../signals/signal-meta";

interface HubRow {
  site: Site;
  vehicles: number;
  fitted: number;
  online: number;
  moving: number;
  people: number;
  scheduled: number;
  checkedIn: number;
  checkedOut: number;
  yetToCheckIn: number;
  pendingSync: boolean;
}

const ASSIGN_TYPES = new Set(["wb.unmatched", "anpr.unregistered"]);
/** The Fuel Alerts card: refuels, drops and low fuel (sensor health is shown on its own line). */
const FUEL_ALERT_TYPES = new Set(["fuel.refuel", "fuel.drop", "fuel.low"]);
const REVIEW_TYPES = new Set(["fuel.drop", "gps.overspeed", "wb.overload", "wb.tare_mismatch", "anpr.check", "anpr.failed"]);

function actionLabel(s: SignalRow): string {
  if (ASSIGN_TYPES.has(s.type)) return "Assign";
  if (REVIEW_TYPES.has(s.type)) return "Review";
  if (s.type === "wb.open_too_long") return "Open";
  return "View";
}

/** Doc section 4: KPI cards, summaries, "Needs your action" and recent activity. */
export function OverviewPage() {
  const { range, site, now, role } = useFilters();
  const nowMs = now.getTime();
  const navigate = useNavigate();
  const vehicles = useVehicles();
  const people = usePeople();
  const trips = useTrips();
  const attendance = useAttendance();
  const fuelEvents = useFuelEvents();
  const wb = useWeighbridge();
  const signals = useSignals();

  const go = (page: PageId, path: string) => (role.pages.includes(page) ? () => navigate(path) : undefined);

  const sites = useMemo(() => SITES.filter((s) => inSite(s.id, site)), [site]);
  const fleet = useMemo(() => vehicles.filter((v) => inSite(v.homeSiteId, site)), [vehicles, site]);
  const fitted = fleet.filter((v) => v.fitment === "fitted");
  const offline = fitted.filter((v) => v.status === "offline");
  const online = fitted.filter((v) => v.status !== "offline");
  const moving = fitted.filter((v) => v.status === "moving");
  const stopped = fitted.filter((v) => v.status === "stopped");
  const idle = fitted.filter((v) => v.status === "idle");
  const noGps = fleet.length - fitted.length;

  const rangeTrips = useMemo(() => trips.filter((t) => inSite(t.siteId, site) && inRange(t.start, range)), [trips, site, range]);
  const tripsCompleted = rangeTrips.filter((t) => t.status === "completed").length;
  const tripsInProgress = rangeTrips.filter((t) => t.status === "in_progress").length;
  const tripsCancelled = rangeTrips.filter((t) => t.status === "cancelled").length;
  const distance = rangeTrips.reduce((s, t) => s + kmSoFar(t, nowMs), 0);

  const todayStart = useMemo(() => attendance.reduce((m, a) => Math.max(m, a.dayStart), 0), [attendance]);
  const today = useMemo(() => attendance.filter((a) => a.dayStart === todayStart && inSite(a.hubId, site)), [attendance, todayStart, site]);
  const countStatus = (s: string) => today.filter((a) => a.status === s).length;
  const registered = people.filter((p) => inSite(p.hubId, site)).length;
  const scheduled = today.filter(isRostered).length;
  const checkedIn = countStatus("checked_in");
  const checkedOut = countStatus("checked_out");
  const yetToCheckIn = countStatus("yet_to_check_in");
  const absent = countStatus("absent");
  const pendingSync = today.filter((a) => a.pendingSync).length;

  const fuelInRange = useMemo(() => fuelEvents.filter((e) => inSite(e.siteId, site) && inRange(e.time, range)), [fuelEvents, site, range]);
  const refuels = fuelInRange.filter((e) => e.type === "refuel");
  const drops = fuelInRange.filter((e) => e.type === "drop");
  const lowFuel = fuelInRange.filter((e) => e.type === "low_fuel");
  // Doc 4.2 "Fuel Alerts": open fuel drain/drop, refuelling and low-fuel alerts (not sensor health).
  const openFuel = useMemo(
    () => signals.filter((s) => s.category === "fuel" && s.status === "open" && inSite(s.siteId, site) && inRange(s.time, range)),
    [signals, site, range],
  );
  const fuelAlerts = openFuel.filter((s) => FUEL_ALERT_TYPES.has(s.type));
  const sensorsOffline = openFuel.filter((s) => s.type === "fuel.sensor_offline").length;
  const openDrops = fuelAlerts.filter((s) => s.type === "fuel.drop").length;
  const openLow = fuelAlerts.filter((s) => s.type === "fuel.low").length;

  const weighments = useMemo(() => wb.weighments.filter((w) => inSite(w.siteId, site) && inRange(w.first.time, range)), [wb, site, range]);
  const wbCompleted = weighments.filter((w) => w.status === "completed").length;
  const wbSites = sites.filter((s) => s.weighbridge);

  const visibleSignals = useMemo(() => signals.filter((s) => role.signalCategories.includes(s.category) && inSite(s.siteId, site)), [signals, role, site]);
  const needsAction = useMemo(
    () =>
      visibleSignals
        .filter(
          (s) =>
            s.status === "open" &&
            (s.severity === "critical" || s.severity === "high") &&
            (inRange(s.time, range) || ONGOING_TYPES.has(s.type)),
        )
        .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || b.time - a.time),
    [visibleSignals, range],
  );
  const activity = useMemo(
    () =>
      visibleSignals
        .filter((s) => s.time <= nowMs && inRange(s.time, range))
        .sort((a, b) => b.time - a.time)
        .slice(0, 15),
    [visibleSignals, nowMs, range],
  );

  const hubRows: HubRow[] = useMemo(
    () =>
      sites.map((s) => {
        const vs = vehicles.filter((v) => v.homeSiteId === s.id);
        const fit = vs.filter((v) => v.fitment === "fitted");
        const recs = attendance.filter((a) => a.dayStart === todayStart && a.hubId === s.id);
        return {
          site: s,
          vehicles: vs.length,
          fitted: fit.length,
          online: fit.filter((v) => v.status !== "offline").length,
          moving: fit.filter((v) => v.status === "moving").length,
          people: people.filter((p) => p.hubId === s.id).length,
          scheduled: recs.filter(isRostered).length,
          checkedIn: recs.filter((a) => a.status === "checked_in").length,
          checkedOut: recs.filter((a) => a.status === "checked_out").length,
          yetToCheckIn: recs.filter((a) => a.status === "yet_to_check_in").length,
          pendingSync: recs.some((a) => a.pendingSync),
        };
      }),
    [sites, vehicles, people, attendance, todayStart],
  );

  const openSignal = (s: SignalRow) => navigate(s.link ?? `/signals?signal=${encodeURIComponent(s.id)}`);

  const actionColumns: Column<SignalRow>[] = [
    { key: "sev", header: "Severity", cell: (s) => <SeverityBadge severity={s.severity} /> },
    {
      key: "event",
      header: "Alert / exception",
      cell: (s) => (
        <div className="max-w-[320px]">
          <div className="font-medium">{s.title}</div>
          <div className="text-muted-foreground truncate text-xs" title={s.detail}>
            {s.detail}
          </div>
        </div>
      ),
    },
    { key: "subject", header: "Vehicle / person", cell: (s) => <span className="whitespace-nowrap">{s.subject.label}</span> },
    { key: "site", header: "Site", cell: (s) => <span className="whitespace-nowrap">{getSite(s.siteId).name}</span> },
    { key: "time", header: "Since", cell: (s) => <span className="whitespace-nowrap tabular-nums">{fmtWhen(s.time, nowMs)}</span> },
    {
      key: "action",
      header: <span className="sr-only">Action</span>,
      cell: (s) => (
        <Button
          variant="outline"
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            openSignal(s);
          }}
        >
          {actionLabel(s)}
        </Button>
      ),
    },
  ];

  const hubColumns: Column<HubRow>[] = [
    {
      key: "hub",
      header: "Site / hub",
      cell: (r) => (
        <div>
          <div className="font-medium">{r.site.name}</div>
          <div className="text-muted-foreground text-xs">{r.site.location}</div>
        </div>
      ),
    },
    { key: "veh", header: "Vehicles", numeric: true, cell: (r) => r.vehicles },
    { key: "fit", header: "GPS fitted", numeric: true, cell: (r) => r.fitted },
    { key: "on", header: "Online", numeric: true, cell: (r) => r.online },
    { key: "mov", header: "Moving", numeric: true, cell: (r) => r.moving },
    { key: "ppl", header: "People", numeric: true, cell: (r) => r.people },
    { key: "sch", header: "Scheduled today", numeric: true, cell: (r) => r.scheduled },
    { key: "in", header: "Checked in", numeric: true, cell: (r) => r.checkedIn },
    { key: "out", header: "Checked out", numeric: true, cell: (r) => r.checkedOut },
    {
      key: "yet",
      header: "Yet to check in",
      numeric: true,
      cell: (r) => (
        <span className="inline-flex items-center gap-1.5">
          {r.pendingSync && <Pill tone="warning">Pending sync</Pill>}
          {r.yetToCheckIn}
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader page="overview" />
      <div className="space-y-4 p-6">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
          <StatCard label="Vehicles Online" icon={<Wifi className="size-3.5" aria-hidden />} value={online.length} sub={`of ${fitted.length} GPS-fitted · now`} tone="success" onClick={go("live-map", "/live-map")} />
          <StatCard
            label="Vehicles Offline"
            icon={<WifiOff className="size-3.5" aria-hidden />}
            value={offline.length}
            sub="not reporting"
            tone={offline.length ? "danger" : "neutral"}
            onClick={go("vehicles", "/vehicles")}
          />
          <StatCard label="Moving" icon={<Navigation className="size-3.5" aria-hidden />} value={moving.length} sub="right now" tone="info" onClick={go("live-map", "/live-map")} />
          <StatCard
            label="Stopped"
            icon={<Pause className="size-3.5" aria-hidden />}
            value={stopped.length + idle.length}
            sub={`${stopped.length} stopped · ${idle.length} idle`}
            onClick={go("live-map", "/live-map")}
          />
          <StatCard
            label="Total Fleet"
            icon={<Truck className="size-3.5" aria-hidden />}
            value={fleet.length}
            sub={`${fitted.length} fitted · ${noGps} not fitted`}
            onClick={go("vehicles", "/vehicles")}
          />
          <StatCard
            label="Trips"
            icon={<Route className="size-3.5" aria-hidden />}
            value={tripsCompleted + tripsInProgress}
            sub={`${tripsCompleted} completed · ${tripsInProgress} in progress`}
            onClick={go("trips", "/trips")}
          />
          <StatCard label="Distance Travelled" icon={<Gauge className="size-3.5" aria-hidden />} value={fmtKm(distance)} sub="in the date range" onClick={go("trips", "/trips")} />
          <StatCard label="Hubs" icon={<Building2 className="size-3.5" aria-hidden />} value={sites.length} sub="active sites" onClick={go("hubs", "/hubs")} />
          <StatCard
            label="Attendance"
            icon={<CalendarCheck className="size-3.5" aria-hidden />}
            value={checkedIn}
            sub={`checked in · ${checkedOut} out · ${yetToCheckIn} yet to`}
            tone="success"
            onClick={go("attendance", "/attendance")}
          />
          <StatCard
            label="Fuel Alerts"
            icon={<Fuel className="size-3.5" aria-hidden />}
            value={fuelAlerts.length}
            sub={`open · ${openDrops} drops · ${openLow} low fuel${sensorsOffline ? ` · ${sensorsOffline} sensor${sensorsOffline === 1 ? "" : "s"} offline` : ""}`}
            tone={openDrops ? "danger" : fuelAlerts.length ? "warning" : "neutral"}
            onClick={go("fuel-energy", "/fuel-energy?tab=events")}
          />
          <StatCard
            label="Weighbridge"
            icon={<Scale className="size-3.5" aria-hidden />}
            value={weighments.length}
            sub={wbSites.length ? `${wbCompleted} completed · ${weighments.length - wbCompleted} open` : "no weighbridge here"}
            onClick={go("weighbridge", "/weighbridge?tab=weighments")}
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <Section title="Vehicle status" note="Right now" to={role.pages.includes("live-map") ? "/live-map" : undefined}>
            <StatusBreakdown
              parts={[
                { label: "Moving", value: moving.length, cls: "bg-status-success" },
                { label: "Stopped", value: stopped.length, cls: "bg-status-info" },
                { label: "Idle", value: idle.length, cls: "bg-status-warning" },
                { label: "Offline", value: offline.length, cls: "bg-status-danger" },
                { label: "No GPS", value: noGps, cls: "bg-status-neutral/40" },
              ]}
            />
            <p className="text-muted-foreground mt-3 text-xs">
              Online {online.length} + offline {offline.length} = {fitted.length} GPS-fitted. Vehicles without GPS (Ardee not fitted and vendor) are seen only at the gate.
            </p>
          </Section>

          <Section title="Attendance" note="Today" to={role.pages.includes("attendance") ? "/attendance" : undefined}>
            <Figures
              items={[
                { label: "Registered", value: registered },
                { label: "Scheduled today", value: scheduled },
                { label: "Checked in", value: checkedIn, tone: "success" },
                { label: "Checked out", value: checkedOut },
                { label: "Yet to check in", value: yetToCheckIn, tone: yetToCheckIn ? "warning" : "neutral" },
                { label: "Absent", value: absent, tone: absent ? "danger" : "neutral" },
              ]}
            />
            <p className="text-muted-foreground mt-3 text-xs">
              Checked in + checked out + yet to check in + absent = {checkedIn + checkedOut + yetToCheckIn + absent} of {scheduled} scheduled.
              {pendingSync > 0 && ` ${pendingSync} records pending sync (attendance device offline).`}
            </p>
          </Section>

          <div className="space-y-4">
            <Section title="Trips" note="Date range" to={role.pages.includes("trips") ? "/trips" : undefined}>
              <Figures
                items={[
                  { label: "Completed", value: tripsCompleted },
                  { label: "In progress", value: tripsInProgress, tone: "info" },
                  { label: "Distance", value: fmtKm(distance) },
                ]}
              />
              {tripsCancelled > 0 && <p className="text-muted-foreground mt-2 text-xs">{tripsCancelled} cancelled, not counted.</p>}
            </Section>
            <Section title="Fuel" note="Date range" to={role.pages.includes("fuel-energy") ? "/fuel-energy?tab=events" : undefined}>
              <Figures
                items={[
                  { label: "Refuels", value: refuels.length, sub: fmtL(refuels.reduce((s, e) => s + e.amountL, 0)), tone: "success" },
                  { label: "Fuel drops to review", value: drops.length, sub: fmtL(drops.reduce((s, e) => s + e.amountL, 0)), tone: drops.length ? "danger" : "neutral" },
                  { label: "Low fuel", value: lowFuel.length, tone: lowFuel.length ? "warning" : "neutral" },
                ]}
              />
            </Section>
          </div>
        </div>

        <div className="grid gap-4 xl:grid-cols-3">
          <div className="space-y-2 xl:col-span-2">
            <div className="flex items-baseline gap-2">
              <h2 className="text-sm font-semibold">Needs your action</h2>
              <span className="text-muted-foreground text-xs">Critical and high, not yet looked at · {fmtNum(needsAction.length)}</span>
              {role.pages.includes("signals") && (
                <Link to="/signals" className="text-primary ml-auto inline-flex items-center gap-1 text-xs font-medium hover:underline">
                  All signals <ArrowRight className="size-3" aria-hidden />
                </Link>
              )}
            </div>
            <SimpleTable
              columns={actionColumns}
              rows={needsAction}
              rowKey={(s) => s.id}
              onRowClick={role.pages.includes("signals") ? (s) => navigate(`/signals?signal=${encodeURIComponent(s.id)}`) : undefined}
              pageSize={8}
              dense
              empty="Nothing critical or high is waiting. Good."
            />
          </div>

          <div className="space-y-2">
            <h2 className="text-sm font-semibold">Recent activity</h2>
            <div className="bg-card rounded-lg border">
              {activity.length === 0 ? (
                <p className="text-muted-foreground px-4 py-10 text-center text-sm">No activity for these filters.</p>
              ) : (
                <ul className="divide-y">
                  {activity.map((s) => {
                    const C = CATEGORY_META[s.category];
                    return (
                      <li key={s.id}>
                        <button type="button" onClick={() => openSignal(s)} className="hover:bg-muted/50 flex w-full items-start gap-3 px-4 py-2 text-left">
                          <C.icon className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-label={C.label} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 text-sm">
                              <span className="truncate font-medium">{s.title}</span>
                              {s.severity !== "low" && (
                                <Pill tone={SEVERITY_TONE[s.severity]} className="ml-auto">
                                  {SEVERITY_LABEL[s.severity]}
                                </Pill>
                              )}
                            </div>
                            <div className="text-muted-foreground truncate text-xs">
                              {s.subject.label} · {getSite(s.siteId).name}
                            </div>
                          </div>
                          <span className="text-muted-foreground shrink-0 text-xs tabular-nums">{fmtWhen(s.time, nowMs)}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <h2 className="text-sm font-semibold">Sites / hubs</h2>
          <SimpleTable
            columns={hubColumns}
            rows={hubRows}
            rowKey={(r) => r.site.id}
            onRowClick={role.pages.includes("attendance") ? (r) => navigate(`/attendance?hub=${r.site.id}`) : undefined}
            dense
          />
          <p className="text-muted-foreground text-xs">Vehicle counts are right now; attendance is today's roster.</p>
        </div>
      </div>
    </>
  );
}

function Section({ title, note, to, children }: { title: string; note?: string; to?: string; children: ReactNode }) {
  return (
    <section className="bg-card rounded-lg border px-4 py-3 shadow-xs">
      <div className="mb-3 flex items-baseline gap-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        {note && <span className="text-muted-foreground text-xs">{note}</span>}
        {to && (
          <Link to={to} className="text-primary ml-auto inline-flex items-center gap-1 text-xs font-medium hover:underline">
            Open <ArrowRight className="size-3" aria-hidden />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

const FIGURE_TONE: Record<Tone, string> = {
  neutral: "text-foreground",
  info: "text-status-info",
  success: "text-status-success",
  warning: "text-status-warning",
  high: "text-status-high",
  danger: "text-status-danger",
};

function Figures({ items }: { items: { label: string; value: ReactNode; sub?: string; tone?: Tone }[] }) {
  return (
    <dl className="grid grid-cols-3 gap-x-3 gap-y-3">
      {items.map((it) => (
        <div key={it.label}>
          <dt className="text-muted-foreground text-xs">{it.label}</dt>
          <dd className={cn("text-lg font-bold tabular-nums", FIGURE_TONE[it.tone ?? "neutral"])}>{it.value}</dd>
          {it.sub && <dd className="text-muted-foreground text-xs">{it.sub}</dd>}
        </div>
      ))}
    </dl>
  );
}

function StatusBreakdown({ parts }: { parts: { label: string; value: number; cls: string }[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  return (
    <div>
      <div className="flex h-4 w-full gap-0.5 overflow-hidden rounded" role="img" aria-label={parts.map((p) => `${p.label} ${p.value}`).join(", ")}>
        {parts
          .filter((p) => p.value > 0)
          .map((p) => (
            <div key={p.label} className={cn("h-full first:rounded-l last:rounded-r", p.cls)} style={{ width: `${(p.value / total) * 100}%` }} title={`${p.label}: ${p.value} (${pct(p.value, total)}%)`} />
          ))}
      </div>
      <ul className="mt-3 space-y-1.5">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-2 text-sm">
            <span className={cn("size-2.5 rounded-sm", p.cls)} aria-hidden />
            <span>{p.label}</span>
            <span className="text-muted-foreground ml-auto text-xs tabular-nums">{pct(p.value, total)}%</span>
            <span className="w-8 text-right font-medium tabular-nums">{p.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
