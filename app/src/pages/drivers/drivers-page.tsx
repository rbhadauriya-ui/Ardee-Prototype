import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { startOfDay } from "date-fns";
import { Download, Info, UserPlus } from "lucide-react";
import { Pill } from "@/components/common/badges";
import { useCanDelete } from "@/components/common/confirm-delete";
import { FilterBar, FilterSelect, SearchInput } from "@/components/common/filters";
import { PlateText } from "@/components/common/plate";
import { SimpleTable, type Column } from "@/components/common/simple-table";
import { StatCard } from "@/components/common/stat-card";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { SITES, getSite, type SiteId } from "@/config/sites";
import { formatPlate } from "@/data/plates";
import type { AttendanceRecord, Person, PersonCategory } from "@/data/types";
import { csvName, downloadCsv, toCsv, type CsvColumn } from "@/lib/csv";
import { fmtNum, fmtTime } from "@/lib/format";
import { useFilters } from "@/store/filters";
import { inSite, useAttendance, useGeneratedAt, usePeople, useVehicles } from "@/store/selectors";
import { ATT_LABEL, ATT_TONE, todayBucket, type TodayBucket } from "./attendance-meta";
import { DeletePersonDialog } from "../attendance/delete-person-dialog";
import { PersonFormDialog } from "../attendance/person-form-dialog";
import { DriverSheet } from "./driver-sheet";

interface DriverRow {
  p: Person;
  today?: AttendanceRecord;
  bucket: TodayBucket;
  vehicleKnown: boolean;
}

const CATEGORY_LABEL: Record<PersonCategory, string> = { employee: "Employee", third_party: "Third party" };

/** Doc 5.3. */
export function DriversPage() {
  const { site, rangeText, siteText } = useFilters();
  const people = usePeople();
  const attendance = useAttendance();
  const vehicles = useVehicles();
  const generatedAt = useGeneratedAt();
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Person | null>(null);
  const canDelete = useCanDelete();
  const [search, setSearch] = useState("");
  const [hub, setHub] = useState<"all" | SiteId>("all");
  const [category, setCategory] = useState<"all" | PersonCategory>("all");
  const [bucket, setBucket] = useState<"all" | TodayBucket>("all");

  const openDriver = params.get("driver");
  const setOpenDriver = (id: string | null) =>
    setParams(
      (p) => {
        if (id) p.set("driver", id);
        else p.delete("driver");
        return p;
      },
      { replace: true },
    );

  // "Today" is the day the sample data was generated for: its attendance records carry today's statuses.
  const todayStart = startOfDay(generatedAt).getTime();
  const todayByPerson = useMemo(() => new Map(attendance.filter((a) => a.dayStart === todayStart).map((a) => [a.personId, a])), [attendance, todayStart]);
  const vehicleIds = useMemo(() => new Set(vehicles.map((v) => v.id)), [vehicles]);

  // Registered drivers in the site filter (by their hub).
  const inScope: DriverRow[] = useMemo(
    () =>
      people
        .filter((p) => p.isDriver && inSite(p.hubId, site))
        .map((p) => {
          const today = todayByPerson.get(p.id);
          return { p, today, bucket: todayBucket(today?.status), vehicleKnown: Boolean(p.vehicleId && vehicleIds.has(p.vehicleId)) };
        }),
    [people, site, todayByPerson, vehicleIds],
  );

  const tally = (b: TodayBucket) => inScope.filter((r) => r.bucket === b).length;
  const q = search.trim().toLowerCase();
  const qPlate = q.replaceAll(" ", "");
  const shown = inScope.filter(
    (r) =>
      (hub === "all" || r.p.hubId === hub) &&
      (category === "all" || r.p.category === category) &&
      (bucket === "all" || r.bucket === bucket) &&
      (!q ||
        r.p.name.toLowerCase().includes(q) ||
        r.p.id.toLowerCase().includes(q) ||
        (r.p.licenceNo ?? "").toLowerCase().includes(q) ||
        (qPlate.length > 0 && (r.p.vehicleId ?? "").toLowerCase().includes(qPlate)) ||
        r.p.company.toLowerCase().includes(q)),
  );

  const hubOptions = [{ value: "all" as const, label: "All hubs" }, ...SITES.filter((s) => inSite(s.id, site)).map((s) => ({ value: s.id, label: s.name }))];

  const columns: Column<DriverRow>[] = [
    {
      key: "name",
      header: "Driver",
      cell: (r) => (
        <div>
          <div className="font-medium">{r.p.name}</div>
          <div className="text-muted-foreground font-mono text-xs">{r.p.id}</div>
        </div>
      ),
    },
    { key: "mob", header: "Mobile", cell: (r) => <span className="font-mono text-xs whitespace-nowrap">{r.p.mobile}</span> },
    { key: "lic", header: "Licence no.", cell: (r) => <span className="font-mono text-xs whitespace-nowrap">{r.p.licenceNo ?? "–"}</span> },
    {
      key: "veh",
      header: "Assigned vehicle",
      cell: (r) =>
        r.p.vehicleId ? (
          r.vehicleKnown ? (
            <Link to={`/vehicles/${r.p.vehicleId}`} onClick={(e) => e.stopPropagation()} className="hover:opacity-80">
              <PlateText plate={r.p.vehicleId} />
            </Link>
          ) : (
            <PlateText plate={r.p.vehicleId} />
          )
        ) : (
          <span className="text-muted-foreground text-xs">None</span>
        ),
    },
    { key: "hub", header: "Site / hub", cell: (r) => <span className="whitespace-nowrap">{getSite(r.p.hubId).name}</span> },
    {
      key: "cat",
      header: "Category",
      cell: (r) => (
        <div>
          <Pill tone={r.p.category === "employee" ? "info" : "neutral"} dot={false}>
            {CATEGORY_LABEL[r.p.category]}
          </Pill>
          <div className="text-muted-foreground mt-0.5 text-xs">{r.p.company}</div>
        </div>
      ),
    },
    {
      key: "att",
      header: "Attendance today",
      cell: (r) =>
        r.today ? (
          <div>
            <Pill tone={ATT_TONE[r.today.status]}>{ATT_LABEL[r.today.status]}</Pill>
            <div className="text-muted-foreground mt-0.5 text-xs tabular-nums">
              {r.today.checkIn !== undefined && `In ${fmtTime(r.today.checkIn)}`}
              {r.today.checkOut !== undefined && ` · Out ${fmtTime(r.today.checkOut)}`}
            </div>
            {r.today.pendingSync && <div className="text-status-warning text-xs">Hub device offline: punches not synced</div>}
          </div>
        ) : (
          <span className="text-muted-foreground text-xs">No record</span>
        ),
    },
    {
      key: "act",
      header: <span className="sr-only">Actions</span>,
      cell: (r) =>
        canDelete ? (
          <Button variant="ghost" size="sm" className="text-status-danger" aria-label={`Delete ${r.p.name}`} onClick={(e) => (e.stopPropagation(), setDeleting(r.p))}>
            Delete
          </Button>
        ) : null,
    },
  ];

  const exportCsv = () => {
    const cols: CsvColumn<DriverRow>[] = [
      { header: "Driver ID", value: (r) => r.p.id },
      { header: "Name", value: (r) => r.p.name },
      { header: "Mobile (masked)", value: (r) => r.p.mobile },
      { header: "Licence no. (sample)", value: (r) => r.p.licenceNo },
      { header: "Assigned vehicle", value: (r) => (r.p.vehicleId ? formatPlate(r.p.vehicleId) : "") },
      { header: "Hub", value: (r) => getSite(r.p.hubId).name },
      { header: "Category", value: (r) => CATEGORY_LABEL[r.p.category] },
      { header: "Company", value: (r) => r.p.company },
      { header: "Shift", value: (r) => r.p.shift },
      { header: "Attendance today", value: (r) => (r.today ? ATT_LABEL[r.today.status] : "") },
      { header: "Check-in", value: (r) => (r.today?.checkIn !== undefined ? fmtTime(r.today.checkIn) : "") },
      { header: "Check-out", value: (r) => (r.today?.checkOut !== undefined ? fmtTime(r.today.checkOut) : "") },
      { header: "Pending sync", value: (r) => (r.today?.pendingSync ? "Yes" : "") },
    ];
    downloadCsv(csvName("drivers"), toCsv(cols, shown, [`Drivers · ${siteText} · attendance for today`]));
  };

  const pickBucket = (b: TodayBucket) => setBucket((cur) => (cur === b ? "all" : b));

  return (
    <>
      <PageHeader
        page="drivers"
        actions={
          <>
            <Button size="sm" onClick={() => setAdding(true)}>
              <UserPlus className="size-4" aria-hidden /> Add driver
            </Button>
            <Button variant="outline" size="sm" onClick={exportCsv}>
              <Download className="size-4" aria-hidden /> Export CSV
            </Button>
          </>
        }
      />
      <PersonFormDialog
        open={adding}
        onOpenChange={setAdding}
        defaultDriver
        defaultHub={site === "all" ? undefined : site}
        onSaved={(id) => setParams((p) => (p.set("driver", id), p), { replace: true })}
      />
      <DeletePersonDialog person={deleting} onClose={() => setDeleting(null)} />
      <div className="space-y-4 p-6">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          <StatCard
            label="Registered drivers"
            value={fmtNum(inScope.length)}
            sub={`${inScope.filter((r) => r.p.category === "employee").length} employees · ${inScope.filter((r) => r.p.category === "third_party").length} vendor`}
            active={bucket === "all"}
            onClick={() => setBucket("all")}
          />
          <StatCard label="Checked in" value={fmtNum(tally("checked_in"))} tone="success" active={bucket === "checked_in"} onClick={() => pickBucket("checked_in")} />
          <StatCard label="Checked out" value={fmtNum(tally("checked_out"))} tone="info" active={bucket === "checked_out"} onClick={() => pickBucket("checked_out")} />
          <StatCard label="Yet to check in" value={fmtNum(tally("yet_to_check_in"))} tone="warning" active={bucket === "yet_to_check_in"} onClick={() => pickBucket("yet_to_check_in")} />
          <StatCard label="Absent / leave / off" value={fmtNum(tally("other"))} sub="not expected today" active={bucket === "other"} onClick={() => pickBucket("other")} />
        </div>

        <div className="text-muted-foreground flex items-start gap-2 rounded-md border border-dashed px-3 py-2 text-xs">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Attendance comes from the hub's attendance device (face / card punch), not from the vehicle's GPS. Driver attendance and vehicle tracking are separate data sources. Tiles show today; the
          driver profile shows history for {rangeText}.
        </div>

        <FilterBar>
          <SearchInput value={search} onChange={setSearch} placeholder="Search name, ID, licence, plate" />
          <FilterSelect label="Hub" value={hub} onChange={setHub} options={hubOptions} />
          <FilterSelect
            label="Category"
            value={category}
            onChange={setCategory}
            options={[
              { value: "all", label: "All" },
              { value: "employee", label: "Employee" },
              { value: "third_party", label: "Third party" },
            ]}
          />
          <FilterSelect
            label="Today"
            value={bucket}
            onChange={setBucket}
            options={[
              { value: "all", label: "All" },
              { value: "checked_in", label: "Checked in" },
              { value: "checked_out", label: "Checked out" },
              { value: "yet_to_check_in", label: "Yet to check in" },
              { value: "other", label: "Absent / leave / off" },
            ]}
          />
          <span className="text-muted-foreground ml-auto text-xs">
            {shown.length} of {inScope.length} drivers
          </span>
        </FilterBar>

        <SimpleTable columns={columns} rows={shown} rowKey={(r) => r.p.id} onRowClick={(r) => setOpenDriver(r.p.id)} selectedKey={openDriver ?? undefined} empty="No drivers match these filters." />
      </div>
      <DriverSheet personId={openDriver} onClose={() => setOpenDriver(null)} />
    </>
  );
}
