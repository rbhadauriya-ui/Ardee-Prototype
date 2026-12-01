import { useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { ArrowLeft, Lock, Pencil, Trash2 } from "lucide-react";
import { Pill } from "@/components/common/badges";
import { useCanDelete } from "@/components/common/confirm-delete";
import { PlateText } from "@/components/common/plate";
import { SimpleTable } from "@/components/common/simple-table";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { isRostered, wasPresent } from "@/data/attendance";
import { kmSoFar } from "@/data/trips";
import type { AttendanceRecord } from "@/data/types";
import { fmtDate, fmtKm, fmtNum, fmtTime, fmtWhen } from "@/lib/format";
import { useFilters } from "@/store/filters";
import { inRange, useAttendance, useTrips, useVehicles } from "@/store/selectors";
import { ATT_STATUS_LABEL, ATT_STATUS_TONE, CATEGORY_LABEL, inDayRange, workedHours } from "../attendance/attendance-meta";
import { DeletePersonDialog } from "../attendance/delete-person-dialog";
import { HierarchyColumns, initials } from "./hierarchy-columns";
import { hubText, isHeadOffice } from "./head-office";
import { managerOf, siteTree } from "./org-tree";
import { directReportsOf, FieldsButton, PersonDetails } from "./person-details";
import { OFFICIAL_ROLES, presenceOf, useProfileFields } from "./profile-fields";
import { usePeopleOrg } from "./use-people-org";
import { WHOLE_ORG } from "./viewing-as";
import { ViewingAsPicker } from "./viewing-as-picker";
import { PersonFormDialog } from "../attendance/person-form-dialog";

type Tab = "profile" | "hierarchy" | "attendance";

/** A person's profile: details, the reporting tree, attendance history and (for drivers) trips. */
export function PersonProfilePage() {
  const { personId = "" } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) ?? "profile";
  const setTab = (t: string) => setParams({ tab: t }, { replace: true });
  const { range, rangeText, now, role } = useFilters();
  const official = OFFICIAL_ROLES.includes(role.id);
  const showPresence = useProfileFields((s) => s.fields.presence);
  const nowMs = now.getTime();
  const attendance = useAttendance();
  const vehicles = useVehicles();
  const trips = useTrips();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const canDelete = useCanDelete();

  const { full, visible, today: todayMap, viewerId, setViewer, canSeeAll, allowed: viewerChoices } = usePeopleOrg();
  const person = full.byPerson.get(personId)?.person;
  const headOffice = isHeadOffice(personId);
  // Only people in the viewer's reporting line (everyone for the whole organisation).
  const allowed = visible.byPerson.has(personId);
  // The tree follows the site in view; a person from another site is shown within their own hub.
  const { site: siteInView } = useFilters();
  const scope = siteInView === "all" || !person || headOffice || person.hubId === siteInView ? siteInView : person.hubId;
  const tree = useMemo(() => siteTree(visible, scope), [visible, scope]);
  const node = visible.byPerson.get(personId);
  const manager = node ? managerOf(node) : undefined;
  const directReports = directReportsOf(node);

  const recs = useMemo(() => attendance.filter((r) => r.personId === personId && inDayRange(r, range)).sort((a, b) => b.dayStart - a.dayStart), [attendance, personId, range]);
  const today = todayMap.get(personId);
  const vehicle = person?.vehicleId ? vehicles.find((v) => v.id === person.vehicleId) : undefined;
  const myTrips = useMemo(() => trips.filter((t) => t.driverId === personId && inRange(t.start, range)).sort((a, b) => b.start - a.start), [trips, personId, range]);

  if (!person) {
    return (
      <div className="space-y-3 p-6">
        <Link to="/people" className="text-muted-foreground inline-flex items-center gap-1 text-sm hover:underline">
          <ArrowLeft className="size-4" /> People
        </Link>
        <p className="text-sm">No person with ID {personId}. They may have been deleted during the demo.</p>
      </div>
    );
  }

  const viewerText = viewerId === WHOLE_ORG ? "Whole organisation" : (full.byPerson.get(viewerId)?.label ?? "Whole organisation");
  const picker = <ViewingAsPicker allowed={viewerChoices} full={full} viewerId={viewerId} onChange={setViewer} canSeeAll={canSeeAll} />;
  if (!allowed) {
    return (
      <div className="space-y-4 p-6">
        <div className="flex flex-wrap items-center gap-3">
          <Link to="/people" className="text-muted-foreground inline-flex items-center gap-1 text-sm hover:underline">
            <ArrowLeft className="size-4" /> People
          </Link>
          <div className="ml-auto">{picker}</div>
        </div>
        <section className="bg-card max-w-xl space-y-2 rounded-lg border p-4" data-testid="not-in-line">
          <h1 className="flex items-center gap-2 text-base font-bold">
            <Lock className="size-4" aria-hidden /> Not in your reporting line
          </h1>
          <p className="text-sm">
            You are viewing as <span className="font-semibold">{viewerText}</span>. You can see their managers up to the Managing Director and everyone under them; <span className="font-mono">{personId}</span> is outside that line, so their details are hidden.
          </p>
          <p className="text-sm">
            <Link className="underline underline-offset-2" to="/people">
              Back to People
            </Link>
          </p>
        </section>
      </div>
    );
  }

  const hub = hubText(person);
  const rostered = recs.filter(isRostered).length;
  const present = recs.filter(wasPresent).length;

  return (
    <>
      <div className="flex flex-wrap items-start gap-4 border-b px-6 py-4">
        <button type="button" onClick={() => navigate(-1)} className="text-muted-foreground mt-1 hover:text-foreground" aria-label="Back">
          <ArrowLeft className="size-5" />
        </button>
        <span className={`flex size-14 shrink-0 items-center justify-center rounded-full text-lg font-bold ${person.category === "employee" ? "bg-status-info-soft text-status-info" : "bg-status-warning-soft text-[oklch(0.45_0.1_80)]"}`}>
          {initials(person.name)}
        </span>
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-2 text-xl font-bold tracking-tight">
            {person.name}
            <Pill tone={person.category === "employee" ? "info" : "warning"} dot={false}>
              {CATEGORY_LABEL[person.category]}
            </Pill>
            {person.isDriver && <Pill tone="neutral" dot={false}>Driver</Pill>}
            {showPresence && !headOffice && <Pill tone={presenceOf(today).tone}>{presenceOf(today).label}</Pill>}
          </h1>
          <p className="text-muted-foreground text-sm">
            {person.role} · {person.department} · {person.company}
          </p>
          <p className="text-muted-foreground mt-1 text-xs">
            <span className="font-mono">{person.id}</span> · {hub.name} · {hub.location}
            {manager?.person && (
              <>
                {" "}
                · Reports to{" "}
                <Link className="underline underline-offset-2" to={`/people/${manager.person.id}?tab=${tab}`}>
                  {manager.person.name}
                </Link>
              </>
            )}
          </p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {picker}
          <FieldsButton />
          {official && !headOffice && (
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              <Pencil className="size-4" aria-hidden /> Edit
            </Button>
          )}
          {canDelete && !headOffice && (
            <Button variant="outline" size="sm" className="text-status-danger" onClick={() => setDeleting(true)}>
              <Trash2 className="size-4" aria-hidden /> Delete
            </Button>
          )}
        </div>
      </div>
      <PersonFormDialog open={editing} onOpenChange={setEditing} person={person} />
      <DeletePersonDialog person={deleting ? person : null} onClose={() => setDeleting(false)} onDeleted={() => navigate("/people")} />

      <div className="p-6">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="profile">Profile</TabsTrigger>
            <TabsTrigger value="hierarchy">Reporting tree</TabsTrigger>
            {(showPresence || official) && !headOffice && <TabsTrigger value="attendance">Attendance ({recs.length})</TabsTrigger>}
          </TabsList>

          <TabsContent value="profile" className="mt-4 space-y-5">
            <Section title="Details">
              <PersonDetails person={person} node={node} today={today} layout="grid" />
            </Section>

            <div className="grid gap-5 lg:grid-cols-2">
              {showPresence && <Section title="Attendance today">
                {headOffice ? (
                  <p className="text-muted-foreground text-sm">Head office · no hub attendance device.</p>
                ) : today ? (
                  <div className="flex flex-wrap items-center gap-3 text-sm">
                    <Pill tone={ATT_STATUS_TONE[today.status]}>{ATT_STATUS_LABEL[today.status]}</Pill>
                    <span className="tabular-nums">
                      In {today.checkIn !== undefined ? fmtTime(today.checkIn) : "–"} · Out {today.checkOut !== undefined ? fmtTime(today.checkOut) : "–"}
                    </span>
                    <span className="text-muted-foreground text-xs">Device {today.deviceId}</span>
                    {today.pendingSync && <Pill tone="high">Pending sync</Pill>}
                  </div>
                ) : (
                  <p className="text-muted-foreground text-sm">No record today.</p>
                )}
                {!headOffice && <p className="text-muted-foreground mt-2 text-xs">
                  {rangeText}: present {present} of {rostered} rostered days. From the hub's attendance device, separate from vehicle GPS.
                </p>}
              </Section>}
              <Section title={person.isDriver ? "Vehicle and trips" : "Vehicle"}>
                {vehicle ? (
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <Link to={`/vehicles/${vehicle.id}`}>
                      <PlateText plate={vehicle.id} />
                    </Link>
                    <span>
                      {vehicle.category} · {vehicle.model}
                    </span>
                  </div>
                ) : (
                  <p className="text-muted-foreground text-sm">No vehicle assigned.</p>
                )}
                {person.isDriver && (
                  <p className="text-muted-foreground mt-2 text-xs">
                    {rangeText}: {myTrips.length} trips, {fmtKm(myTrips.reduce((s, t) => s + kmSoFar(t, nowMs), 0))} (from vehicle GPS trip records).{" "}
                    <Link className="underline underline-offset-2" to={`/drivers?driver=${person.id}`}>
                      Driver profile
                    </Link>
                  </p>
                )}
              </Section>
            </div>

            {directReports.length > 0 && (
              <Section title={`Direct reports (${directReports.length})`}>
                <ul className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
                  {directReports.map((r) => (
                    <li key={r.id}>
                      <Link className="hover:bg-accent flex items-center gap-2 rounded-md border px-3 py-2" to={`/people/${r.id}`}>
                        <span className="bg-status-info-soft text-status-info flex size-8 items-center justify-center rounded-full text-xs font-bold">{initials(r.label)}</span>
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{r.label}</span>
                          <span className="text-muted-foreground block truncate text-xs">{r.sub}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Section>
            )}
          </TabsContent>

          <TabsContent value="hierarchy" className="mt-4">
            <HierarchyColumns tree={tree} today={todayMap} focusId={person.id} />
          </TabsContent>

          {!headOffice && <TabsContent value="attendance" className="mt-4">
            <SimpleTable<AttendanceRecord>
              dense
              pageSize={31}
              rows={recs}
              rowKey={(r) => r.id}
              empty="No attendance records in this range."
              columns={[
                { key: "d", header: "Day", cell: (r) => <span className="whitespace-nowrap">{fmtDate(r.dayStart)}</span> },
                { key: "s", header: "Status", cell: (r) => <Pill tone={ATT_STATUS_TONE[r.status]}>{ATT_STATUS_LABEL[r.status]}</Pill> },
                { key: "i", header: "Check-in", numeric: true, cell: (r) => (r.checkIn !== undefined ? fmtTime(r.checkIn) : "–") },
                { key: "o", header: "Check-out", numeric: true, cell: (r) => (r.checkOut !== undefined ? fmtTime(r.checkOut) : "–") },
                { key: "h", header: "Hours", numeric: true, cell: (r) => (workedHours(r) !== undefined ? fmtNum(workedHours(r)!, 1) : "–") },
                { key: "dev", header: "Device", cell: (r) => <span className="font-mono text-xs">{r.deviceId}</span> },
                { key: "p", header: "", cell: (r) => (r.pendingSync ? <Pill tone="high">Pending sync</Pill> : null) },
              ]}
            />
            {person.isDriver && myTrips.length > 0 && (
              <p className="text-muted-foreground mt-2 text-xs">
                Last trip {fmtWhen(myTrips[0].start, nowMs)}. See all on the{" "}
                <Link className="underline underline-offset-2" to={`/trips?vehicle=${myTrips[0].vehicleId}`}>
                  Trips page
                </Link>
                .
              </p>
            )}
          </TabsContent>}
        </Tabs>
      </div>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="bg-card rounded-lg border p-4">
      <h2 className="mb-3 text-sm font-bold">{title}</h2>
      {children}
    </section>
  );
}
