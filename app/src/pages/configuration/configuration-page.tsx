import { useMemo, useState, type ReactNode } from "react";
import { useShallow } from "zustand/react/shallow";
import { useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import { Pencil, Plus, RotateCcw, Save, Trash2, UserPlus } from "lucide-react";
import { Pill } from "@/components/common/badges";
import { useCanDelete } from "@/components/common/confirm-delete";
import { SearchInput } from "@/components/common/filters";
import { PlateText } from "@/components/common/plate";
import { SimpleTable } from "@/components/common/simple-table";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getNavItem } from "@/config/nav";
import { ROLES, getRole, type RoleId } from "@/config/roles";
import { SITES, getSite, type SiteFilter } from "@/config/sites";
import { DEFAULT_THRESHOLDS, THRESHOLD_FIELDS, type Thresholds } from "@/config/thresholds";
import { SHIFT_HOURS } from "@/data/attendance";
import type { Device, Person, Vehicle } from "@/data/types";
import { QUICK_PRESETS, type QuickPreset } from "@/lib/date-range";
import { fmtAgo, fmtDateTime, fmtKg } from "@/lib/format";
import { useDemo } from "@/store/demo";
import { useFilters } from "@/store/filters";
import { useContractors, useDevices, useFuelEvents, useGeneratedAt, usePeople, useSignals, useTrips, useVehicles, useVendors, useWeighbridge } from "@/store/selectors";
import { useUi } from "@/store/ui";
import { DeletePersonDialog } from "../attendance/delete-person-dialog";
import { PersonFormDialog } from "../attendance/person-form-dialog";
import { DeleteVehicleDialog } from "../vehicles/delete-vehicle-dialog";
import { VehicleFormDialog } from "../vehicles/vehicle-form-dialog";
import { StockSettingsTab } from "./stock-settings";

type Tab = "sites" | "vehicles" | "people" | "devices" | "vendors" | "stock" | "thresholds" | "settings" | "demo";

const DEVICE_LABEL: Record<Device["type"], string> = {
  dashcam: "GPS dash camera",
  fuel_sensor: "Fuel sensor",
  attendance: "Attendance device",
  anpr_camera: "ANPR camera",
  weighbridge: "Weighbridge indicator",
};

const FITMENT: Record<Vehicle["fitment"], string> = { fitted: "Installed", not_fitted: "Not installed", not_applicable: "Not applicable" };

/** Requirements section 3: sites, hubs, vehicles, people, devices, thresholds and user settings. */
export function ConfigurationPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) ?? "sites";
  const setTab = (t: string) => setParams({ tab: t }, { replace: true });
  return (
    <>
      <PageHeader page="configuration" />
      <div className="p-6">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="flex-wrap">
            <TabsTrigger value="sites">Sites & hubs</TabsTrigger>
            <TabsTrigger value="vehicles">Vehicles</TabsTrigger>
            <TabsTrigger value="people">People</TabsTrigger>
            <TabsTrigger value="devices">Devices</TabsTrigger>
            <TabsTrigger value="vendors">Vendors & contractors</TabsTrigger>
            <TabsTrigger value="stock">Stock &amp; stores</TabsTrigger>
            <TabsTrigger value="thresholds">Thresholds</TabsTrigger>
            <TabsTrigger value="settings">User settings</TabsTrigger>
            <TabsTrigger value="demo">Demo data</TabsTrigger>
          </TabsList>
          <TabsContent value="sites" className="mt-4">
            <SitesTab />
          </TabsContent>
          <TabsContent value="vehicles" className="mt-4">
            <VehiclesTab />
          </TabsContent>
          <TabsContent value="people" className="mt-4">
            <PeopleTab />
          </TabsContent>
          <TabsContent value="devices" className="mt-4">
            <DevicesTab />
          </TabsContent>
          <TabsContent value="vendors" className="mt-4">
            <VendorsTab />
          </TabsContent>
          <TabsContent value="stock" className="mt-4">
            <StockSettingsTab />
          </TabsContent>
          <TabsContent value="thresholds" className="mt-4">
            <ThresholdsTab />
          </TabsContent>
          <TabsContent value="settings" className="mt-4">
            <SettingsTab />
          </TabsContent>
          <TabsContent value="demo" className="mt-4">
            <DemoTab />
          </TabsContent>
        </Tabs>
      </div>
    </>
  );
}

function SitesTab() {
  const vehicles = useVehicles();
  const people = usePeople();
  const devices = useDevices();
  const rows = SITES.map((s) => ({ s, dev: devices.find((d) => d.type === "attendance" && d.siteId === s.id) }));
  return (
    <SimpleTable
      rows={rows}
      rowKey={(r) => r.s.id}
      columns={[
        { key: "n", header: "Hub", cell: (r) => <span className="font-medium">{r.s.name}</span> },
        { key: "l", header: "Location", cell: (r) => r.s.location },
        { key: "reg", header: "Region", cell: (r) => r.s.region },
        { key: "c", header: "Coordinates", cell: (r) => <span className="text-muted-foreground text-xs tabular-nums">{r.s.lat.toFixed(4)}, {r.s.lng.toFixed(4)} (approx.)</span> },
        { key: "wb", header: "Weighbridge + ANPR", cell: (r) => (r.s.weighbridge ? <Pill tone="success">Yes</Pill> : <span className="text-muted-foreground">–</span>) },
        { key: "dev", header: "Attendance device", cell: (r) => (r.dev ? <span className="flex items-center gap-2">{r.dev.id} <Pill tone={r.dev.status === "online" ? "success" : "danger"}>{r.dev.status === "online" ? "Online" : "Offline"}</Pill></span> : "–") },
        { key: "v", header: "Vehicles", numeric: true, cell: (r) => vehicles.filter((v) => v.homeSiteId === r.s.id).length },
        { key: "p", header: "People", numeric: true, cell: (r) => people.filter((p) => p.hubId === r.s.id).length },
        { key: "st", header: "Status", cell: () => <Pill tone="success">Active</Pill> },
      ]}
    />
  );
}

function VehiclesTab() {
  const vehicles = useVehicles();
  const vendors = useVendors();
  const people = usePeople();
  const edited = useDemo((s) => s.vehicleEdits);
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Vehicle | null>(null);
  const [deleting, setDeleting] = useState<Vehicle | null>(null);
  const canDelete = useCanDelete();
  const n = q.trim().toUpperCase().replace(/[\s-]/g, "");
  const rows = vehicles
    .filter((v) => !n || v.id.includes(n) || v.model.toUpperCase().includes(q.trim().toUpperCase()))
    // Vehicles added during the demo first, newest on top, so a new entry is visible right away.
    .map((v, i) => ({ v, i }))
    .sort((a, b) => Number(Boolean(b.v.addedInDemo)) - Number(Boolean(a.v.addedInDemo)) || (a.v.addedInDemo ? b.i - a.i : a.i - b.i))
    .map((x) => x.v);
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <SearchInput value={q} onChange={setQ} placeholder="Search plate or model" />
        <span className="text-muted-foreground text-xs">
          {vehicles.length} vehicles. Ownership, fitment and status can't be edited: the demo counts depend on them.
        </span>
        <Button size="sm" className="ml-auto" onClick={() => setAdding(true)}>
          <Plus className="size-4" aria-hidden /> Add vehicle
        </Button>
      </div>
      <VehicleFormDialog open={adding} onOpenChange={setAdding} />
      <VehicleFormDialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)} vehicle={editing ?? undefined} />
      <DeleteVehicleDialog vehicle={deleting} onClose={() => setDeleting(null)} />
      <SimpleTable
        dense
        rows={rows}
        rowKey={(v) => v.id}
        columns={[
          { key: "p", header: "Registration", cell: (v) => <PlateText plate={v.id} /> },
          { key: "c", header: "Category", cell: (v) => v.category },
          { key: "m", header: "Model", cell: (v) => <span className="text-xs">{v.model}</span> },
          { key: "o", header: "Ownership", cell: (v) => (v.ownership === "ardee" ? "Ardee-owned" : `Vendor · ${v.rental === "monthly" ? "monthly" : "per trip"}`) },
          { key: "vn", header: "Vendor", cell: (v) => <span className="text-xs">{vendors.find((x) => x.id === v.vendorId)?.name ?? "–"}</span> },
          { key: "s", header: "Site", cell: (v) => getSite(v.homeSiteId).name },
          { key: "f", header: "GPS / dash camera", cell: (v) => FITMENT[v.fitment] },
          { key: "fs", header: "Fuel sensor", cell: (v) => (v.fuelSensorId ? "Installed" : "–") },
          { key: "t", header: "Tare", numeric: true, cell: (v) => fmtKg(v.tareKg) },
          { key: "cap", header: "Capacity", numeric: true, cell: (v) => (v.capacityKg ? fmtKg(v.capacityKg) : "–") },
          { key: "d", header: "Driver", cell: (v) => <span className="text-xs">{people.find((p) => p.id === v.driverId)?.name ?? "–"}</span> },
          { key: "x", header: "", cell: (v) => (v.addedInDemo ? <Pill tone="info" dot={false}>Added in demo</Pill> : edited[v.id] ? <Pill tone="neutral" dot={false}>Edited</Pill> : null) },
          {
            key: "e",
            header: <span className="sr-only">Edit</span>,
            cell: (v) => (
              <span className="flex">
                <Button variant="ghost" size="sm" onClick={() => setEditing(v)} aria-label={`Edit ${v.plate}`}>
                  <Pencil className="size-3.5" aria-hidden /> Edit
                </Button>
                {canDelete && (
                  <Button variant="ghost" size="sm" className="text-status-danger" onClick={() => setDeleting(v)} aria-label={`Delete ${v.plate}`}>
                    <Trash2 className="size-3.5" aria-hidden />
                  </Button>
                )}
              </span>
            ),
          },
        ]}
      />
    </div>
  );
}

function PeopleTab() {
  const people = usePeople();
  const added = useDemo((s) => s.addedPeople);
  const edited = useDemo((s) => s.personEdits);
  const addedIds = useMemo(() => new Set(added.map((p) => p.id)), [added]);
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Person | null>(null);
  const [deleting, setDeleting] = useState<Person | null>(null);
  const canDelete = useCanDelete();
  const needle = q.trim().toLowerCase();
  const rows = people
    .filter((p) => !needle || p.name.toLowerCase().includes(needle) || p.id.toLowerCase().includes(needle) || p.company.toLowerCase().includes(needle))
    // People added during the demo first, newest on top, so a new entry is visible right away.
    .sort((a, b) => Number(addedIds.has(b.id)) - Number(addedIds.has(a.id)) || (addedIds.has(a.id) ? b.id.localeCompare(a.id) : 0));
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <SearchInput value={q} onChange={setQ} placeholder="Search name, ID or company" />
        <span className="text-muted-foreground text-xs">
          {people.filter((p) => p.category === "employee").length} employees, {people.filter((p) => p.category === "third_party").length} third-party. Mobile numbers are masked.
        </span>
        <Button size="sm" className="ml-auto" onClick={() => setAdding(true)}>
          <UserPlus className="size-4" aria-hidden /> Add person
        </Button>
      </div>
      <PersonFormDialog open={adding} onOpenChange={setAdding} />
      <PersonFormDialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)} person={editing ?? undefined} />
      <DeletePersonDialog person={deleting} onClose={() => setDeleting(null)} />
      <SimpleTable<Person>
        dense
        rows={rows}
        rowKey={(p) => p.id}
        columns={[
          { key: "id", header: "ID", cell: (p) => <span className="font-mono text-xs">{p.id}</span> },
          { key: "n", header: "Name", cell: (p) => p.name },
          { key: "c", header: "Category", cell: (p) => (p.category === "employee" ? "Employee" : "Third party") },
          { key: "co", header: "Company", cell: (p) => <span className="text-xs">{p.company}</span> },
          { key: "d", header: "Department / role", cell: (p) => <span className="text-xs">{p.department} · {p.role}</span> },
          { key: "h", header: "Hub", cell: (p) => getSite(p.hubId).name },
          { key: "s", header: "Shift", cell: (p) => <span className="text-xs">{SHIFT_HOURS[p.shift].label}</span> },
          { key: "m", header: "Mobile", cell: (p) => <span className="font-mono text-xs">{p.mobile}</span> },
          { key: "v", header: "Vehicle", cell: (p) => (p.vehicleId ? <PlateText plate={p.vehicleId} /> : "–") },
          {
            key: "x",
            header: "",
            cell: (p) => (addedIds.has(p.id) ? <Pill tone="info" dot={false}>Added in demo</Pill> : edited[p.id] ? <Pill tone="neutral" dot={false}>Edited</Pill> : null),
          },
          {
            key: "e",
            header: <span className="sr-only">Edit</span>,
            cell: (p) => (
              <span className="flex">
                <Button variant="ghost" size="sm" onClick={() => setEditing(p)} aria-label={`Edit ${p.name}`}>
                  <Pencil className="size-3.5" aria-hidden /> Edit
                </Button>
                {canDelete && (
                  <Button variant="ghost" size="sm" className="text-status-danger" onClick={() => setDeleting(p)} aria-label={`Delete ${p.name}`}>
                    <Trash2 className="size-3.5" aria-hidden />
                  </Button>
                )}
              </span>
            ),
          },
        ]}
      />
    </div>
  );
}

function DevicesTab() {
  const devices = useDevices();
  const generatedAt = useGeneratedAt();
  const { now } = useFilters();
  const [type, setType] = useState<"all" | Device["type"]>("all");
  const rows = devices.filter((d) => type === "all" || d.type === type);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {(["all", "dashcam", "fuel_sensor", "attendance", "anpr_camera", "weighbridge"] as const).map((t) => (
          <Button key={t} size="sm" variant={type === t ? "secondary" : "outline"} onClick={() => setType(t)}>
            {t === "all" ? `All (${devices.length})` : `${DEVICE_LABEL[t]} (${devices.filter((d) => d.type === t).length})`}
          </Button>
        ))}
      </div>
      <SimpleTable
        dense
        rows={rows}
        rowKey={(d) => d.id}
        columns={[
          { key: "id", header: "Device", cell: (d) => <span className="font-mono text-xs">{d.id}</span> },
          { key: "t", header: "Type", cell: (d) => DEVICE_LABEL[d.type] },
          { key: "m", header: "Model", cell: (d) => <span className="text-xs">{d.model}</span> },
          { key: "s", header: "Site", cell: (d) => getSite(d.siteId).name },
          { key: "v", header: "Vehicle", cell: (d) => (d.vehicleId ? <PlateText plate={d.vehicleId} /> : "–") },
          { key: "st", header: "Status", cell: (d) => <Pill tone={d.status === "online" ? "success" : "danger"}>{d.status === "online" ? "Online" : "Offline"}</Pill> },
          { key: "l", header: "Last data", cell: (d) => (d.lastSeenMinAgo < 3 ? "just now" : fmtAgo(generatedAt - d.lastSeenMinAgo * 60_000, now.getTime())) },
        ]}
      />
    </div>
  );
}

function VendorsTab() {
  const vendors = useVendors();
  const contractors = useContractors();
  const vehicles = useVehicles();
  const people = usePeople();
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <section className="space-y-2">
        <h3 className="text-sm font-bold">Transport and crane vendors</h3>
        <SimpleTable
          rows={vendors}
          rowKey={(v) => v.id}
          columns={[
            { key: "n", header: "Vendor", cell: (v) => <span>{v.name} {v.dummy && <span className="text-muted-foreground text-xs">(sample name)</span>}</span> },
            { key: "k", header: "Kind", cell: (v) => (v.kind === "crane" ? "Crane hire" : "Transport") },
            { key: "m", header: "Monthly", numeric: true, cell: (v) => vehicles.filter((x) => x.vendorId === v.id && x.rental === "monthly").length },
            { key: "p", header: "Per trip", numeric: true, cell: (v) => vehicles.filter((x) => x.vendorId === v.id && x.rental === "per_trip").length },
            { key: "d", header: "Drivers", numeric: true, cell: (v) => people.filter((x) => x.companyId === v.id).length },
          ]}
        />
      </section>
      <section className="space-y-2">
        <h3 className="text-sm font-bold">Third-party contractors</h3>
        <SimpleTable
          rows={contractors}
          rowKey={(c) => c.id}
          columns={[
            { key: "n", header: "Contractor", cell: (c) => <span>{c.name} <span className="text-muted-foreground text-xs">(sample name)</span></span> },
            { key: "s", header: "Service", cell: (c) => c.service },
            { key: "p", header: "People", numeric: true, cell: (c) => people.filter((x) => x.companyId === c.id).length },
          ]}
        />
      </section>
    </div>
  );
}

function ThresholdsTab() {
  const current = useDemo((s) => s.thresholds);
  const save = useDemo((s) => s.setThresholds);
  const [draft, setDraft] = useState<Thresholds>(current);
  const dirty = THRESHOLD_FIELDS.some((f) => draft[f.key] !== current[f.key]);
  const invalid = THRESHOLD_FIELDS.find((f) => !(draft[f.key] >= f.min && draft[f.key] <= f.max));
  return (
    <div className="max-w-2xl space-y-4">
      <p className="text-muted-foreground text-sm">
        Fuel drops, low fuel, overspeed and the weighbridge exceptions are worked out with these. Change one and every page, count and signal follows straight away.
      </p>
      <div className="bg-card divide-y rounded-lg border">
        {THRESHOLD_FIELDS.map((f) => (
          <div key={f.key} className="flex items-center gap-4 px-4 py-3">
            <Label htmlFor={`th-${f.key}`} className="flex-1 flex-col items-start gap-1 leading-snug">
              {f.label}
              <span className="text-muted-foreground block text-xs font-normal">
                Default {DEFAULT_THRESHOLDS[f.key]} · allowed {f.min}–{f.max}
              </span>
            </Label>
            <Input
              id={`th-${f.key}`}
              type="number"
              min={f.min}
              max={f.max}
              value={draft[f.key]}
              onChange={(e) => setDraft({ ...draft, [f.key]: Number(e.target.value) })}
              className="h-8 w-24 text-right tabular-nums"
            />
            <span className="text-muted-foreground w-48 text-xs">{f.unit}</span>
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <Button
          disabled={!dirty || Boolean(invalid)}
          onClick={() => {
            save(draft);
            toast.success("Thresholds saved", { description: "Events and exceptions were worked out again." });
          }}
        >
          <Save className="size-4" aria-hidden /> Save
        </Button>
        <Button variant="outline" onClick={() => setDraft(DEFAULT_THRESHOLDS)}>
          <RotateCcw className="size-4" aria-hidden /> Back to defaults
        </Button>
        {invalid && <span className="text-status-danger self-center text-xs">{invalid.label}: keep it between {invalid.min} and {invalid.max}.</span>}
      </div>
    </div>
  );
}

function SettingsTab() {
  const navigate = useNavigate();
  const { role, site, datePreset } = useUi();
  const setRole = useUi((s) => s.setRole);
  const setSite = useUi((s) => s.setSite);
  const setDatePreset = useUi((s) => s.setDatePreset);
  const locked = Boolean(getRole(role).lockedSite);
  return (
    <div className="max-w-xl space-y-5">
      <p className="text-muted-foreground text-sm">These are the same choices as the top bar. They're remembered in this browser, so a refresh keeps them.</p>
      <Field label="View as (demo role)">
        <Select
          value={role}
          onValueChange={(v) => {
            setRole(v as RoleId);
            toast.success(`Now viewing as ${getRole(v as RoleId).label}`);
            if (!getRole(v as RoleId).pages.includes("configuration")) navigate(getNavItem(getRole(v as RoleId).landing).path);
          }}
        >
          <SelectTrigger className="w-64">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ROLES.map((r) => (
              <SelectItem key={r.id} value={r.id}>
                {r.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field label="Default site">
        <Select value={site} onValueChange={(v) => setSite(v as SiteFilter)} disabled={locked}>
          <SelectTrigger className="w-64">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Sites</SelectItem>
            {SITES.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.name} · {s.location}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field label="Default date range">
        <Select value={datePreset === "custom" ? "today" : datePreset} onValueChange={(v) => setDatePreset(v as QuickPreset)}>
          <SelectTrigger className="w-64">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {QUICK_PRESETS.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

function DemoTab() {
  const generatedAt = useGeneratedAt();
  const vehicles = useVehicles();
  const people = usePeople();
  const trips = useTrips();
  const fuelEvents = useFuelEvents();
  const wb = useWeighbridge();
  const signals = useSignals();
  const overlay = useDemo(
    useShallow((s) => ({
      live: s.liveWeighments.length,
      reads: s.liveDetections.length,
      corrections: Object.keys(s.plateCorrections).length + Object.keys(s.ticketPlates).length,
      tagged: s.addedVehicles.length,
      visitors: s.visitors.length,
      vehiclesEdited: Object.keys(s.vehicleEdits).length,
      vehiclesDeleted: s.deletedVehicles.length,
      peopleDeleted: s.deletedPeople.length,
      peopleAdded: s.addedPeople.length,
      peopleEdited: Object.keys(s.personEdits).filter((id) => !s.addedPeople.some((p) => p.id === id)).length,
      actions: Object.values(s.signalActions).reduce((n, a) => n + a.length, 0),
    })),
  );
  const reset = useDemo((s) => s.resetDemo);
  const [confirm, setConfirm] = useState(false);
  const facts = useMemo(
    () => [
      ["Generated", fmtDateTime(generatedAt)],
      ["Vehicles", vehicles.length],
      ["People", people.length],
      ["Trips (90 days)", trips.length.toLocaleString("en-IN")],
      ["Fuel events (90 days)", fuelEvents.length.toLocaleString("en-IN")],
      ["Weighments (90 days)", wb.weighments.length.toLocaleString("en-IN")],
      ["ANPR reads (90 days)", wb.detections.length.toLocaleString("en-IN")],
      ["Signals (90 days)", signals.length.toLocaleString("en-IN")],
    ],
    [generatedAt, vehicles, people, trips, fuelEvents, wb, signals],
  );
  return (
    <div className="max-w-2xl space-y-5">
      <section className="bg-card rounded-lg border p-4">
        <h3 className="mb-2 text-sm font-bold">Sample data</h3>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
          {facts.map(([k, v]) => (
            <div key={k} className="flex justify-between border-b py-1">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="font-medium tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="bg-card rounded-lg border p-4">
        <h3 className="mb-2 text-sm font-bold">Changes made during the demo</h3>
        <ul className="text-sm">
          <li>Live weighments: {overlay.live} (from {overlay.reads} live ANPR reads)</li>
          <li>Plates corrected: {overlay.corrections}</li>
          <li>Plates tagged to a vendor: {overlay.tagged}; marked as visitors: {overlay.visitors}</li>
          <li>Vehicles edited: {overlay.vehiclesEdited}; deleted: {overlay.vehiclesDeleted}</li>
          <li>People added: {overlay.peopleAdded}; people edited: {overlay.peopleEdited}; deleted: {overlay.peopleDeleted}</li>
          <li>Signal status changes: {overlay.actions}</li>
        </ul>
      </section>
      <section className="space-y-2">
        <Button variant="destructive" onClick={() => setConfirm(true)}>
          <RotateCcw className="size-4" aria-hidden /> Reset demo data
        </Button>
        <p className="text-muted-foreground text-xs">Makes fresh sample data for right now (today's 12 fuel events and 42 weighments), and undoes every change above. Do this just before a demo.</p>
      </section>
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reset demo data?</DialogTitle>
            <DialogDescription>Every change made during the demo is undone, and the sample data is made again for the current time.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                reset();
                setConfirm(false);
                toast.success("Demo data reset", { description: `Fresh sample data for ${fmtDateTime(Date.now())}` });
              }}
            >
              Reset
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}


