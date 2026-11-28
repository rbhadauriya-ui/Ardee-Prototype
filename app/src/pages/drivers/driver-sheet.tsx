import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { startOfDay } from "date-fns";
import { Network, Pencil, Trash2 } from "lucide-react";
import { Pill } from "@/components/common/badges";
import { useCanDelete } from "@/components/common/confirm-delete";
import { Button } from "@/components/ui/button";
import { PlateText } from "@/components/common/plate";
import { SimpleTable } from "@/components/common/simple-table";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { getSite } from "@/config/sites";
import { SHIFT_HOURS, isRostered, wasPresent } from "@/data/attendance";
import { kmSoFar } from "@/data/trips";
import type { AttendanceRecord, Trip } from "@/data/types";
import { fmtDate, fmtDuration, fmtKm, fmtNum, fmtTime, fmtWhen } from "@/lib/format";
import { useFilters } from "@/store/filters";
import { inRange, useAttendance, usePeople, useTrips, useVehicles } from "@/store/selectors";
import { TRIP_STATUS_LABEL, TRIP_STATUS_TONE, tripMinutes } from "../trips/trip-utils";
import { DeletePersonDialog } from "../attendance/delete-person-dialog";
import { PersonFormDialog } from "../attendance/person-form-dialog";
import { ATT_LABEL, ATT_TONE } from "./attendance-meta";

/** Doc 5.3 driver profile: attendance history, assigned vehicle, trip assignment history. */
export function DriverSheet({ personId, onClose }: { personId: string | null; onClose: () => void }) {
  return (
    <Sheet open={Boolean(personId)} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-3xl">{personId && <Body key={personId} personId={personId} onClose={onClose} />}</SheetContent>
    </Sheet>
  );
}

function Body({ personId, onClose }: { personId: string; onClose: () => void }) {
  const { range, rangeText, now } = useFilters();
  const nowMs = now.getTime();
  const person = usePeople().find((p) => p.id === personId);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const canDelete = useCanDelete();
  const vehicle = useVehicles().find((v) => v.id === person?.vehicleId);
  const allAttendance = useAttendance();
  const allTrips = useTrips();
  const from = startOfDay(range.from).getTime();
  const to = range.to.getTime();

  const days = useMemo(
    () => allAttendance.filter((a) => a.personId === personId && a.dayStart >= from && a.dayStart <= to).sort((a, b) => b.dayStart - a.dayStart),
    [allAttendance, personId, from, to],
  );
  const trips = useMemo(() => allTrips.filter((t) => t.driverId === personId && inRange(t.start, range)).sort((a, b) => b.start - a.start), [allTrips, personId, range]);

  if (!person) {
    return (
      <SheetHeader>
        <SheetTitle>Driver not found</SheetTitle>
        <SheetDescription>No person {personId} in the sample data.</SheetDescription>
      </SheetHeader>
    );
  }

  const rostered = days.filter(isRostered).length;
  const present = days.filter(wasPresent).length;
  const absent = days.filter((d) => d.status === "absent").length;
  const leave = days.filter((d) => d.status === "leave").length;
  const missed = days.filter((d) => d.status === "missed_check_in" || d.status === "missed_check_out").length;
  const tripKm = trips.reduce((s, t) => s + kmSoFar(t, nowMs), 0);
  const tripMin = trips.reduce((s, t) => s + tripMinutes(t, nowMs), 0);

  return (
    <>
      <SheetHeader className="border-b">
        <SheetTitle className="flex flex-wrap items-center gap-2 text-lg">
          {person.name}
          <Pill tone={person.category === "employee" ? "info" : "neutral"} dot={false}>
            {person.category === "employee" ? "Employee" : "Third party"}
          </Pill>
        </SheetTitle>
        <div className="flex gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to={`/people/${person.id}`}>
              <Network className="size-3.5" aria-hidden /> Profile
            </Link>
          </Button>
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
            <Pencil className="size-3.5" aria-hidden /> Edit
          </Button>
          {canDelete && (
            <Button variant="outline" size="sm" className="text-status-danger" onClick={() => setDeleting(true)}>
              <Trash2 className="size-3.5" aria-hidden /> Delete
            </Button>
          )}
        </div>
        <PersonFormDialog open={editing} onOpenChange={setEditing} person={person} />
        <DeletePersonDialog person={deleting ? person : null} onClose={() => setDeleting(false)} onDeleted={onClose} />
        <SheetDescription>
          {person.id} · {person.role} · {person.company} · {getSite(person.hubId).name}
        </SheetDescription>
      </SheetHeader>
      <div className="space-y-5 p-4">
        <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
          <Fact label="Mobile" value={<span className="font-mono">{person.mobile}</span>} sub="masked (sample)" />
          <Fact label="Licence no." value={<span className="font-mono">{person.licenceNo ?? "–"}</span>} sub="sample number" />
          <Fact
            label="Assigned vehicle"
            value={
              person.vehicleId ? (
                vehicle ? (
                  <Link to={`/vehicles/${person.vehicleId}`} className="hover:opacity-80">
                    <PlateText plate={person.vehicleId} />
                  </Link>
                ) : (
                  <PlateText plate={person.vehicleId} />
                )
              ) : (
                "None"
              )
            }
            sub={vehicle ? `${vehicle.category} · ${vehicle.model}${vehicle.fitment === "fitted" ? " · GPS fitted" : " · no GPS"}` : undefined}
          />
          <Fact label="Hub" value={getSite(person.hubId).name} sub={getSite(person.hubId).location} />
          <Fact label="Shift" value={SHIFT_HOURS[person.shift].label} sub={`Weekly off: ${WEEKDAYS[person.weeklyOff]}`} />
          <Fact label="Company" value={person.company} sub={person.department} />
        </div>

        <section>
          <h3 className="mb-1 text-sm font-bold">Attendance · {rangeText}</h3>
          <p className="text-muted-foreground mb-2 text-xs">From the hub attendance device ({days[0]?.deviceId ?? "–"}). Separate from the vehicle's GPS.</p>
          <div className="mb-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
            <Fact label="Present" value={`${fmtNum(present)} / ${fmtNum(rostered)}`} sub="days present / rostered" />
            <Fact label="Absent" value={fmtNum(absent)} />
            <Fact label="Leave" value={fmtNum(leave)} />
            <Fact label="Missed punch" value={fmtNum(missed)} />
            <Fact label="Days in range" value={fmtNum(days.length)} />
          </div>
          <SimpleTable<AttendanceRecord>
            dense
            pageSize={31}
            rows={days}
            rowKey={(d) => d.id}
            empty="No attendance records in this range."
            columns={[
              { key: "day", header: "Day", cell: (d) => <span className="whitespace-nowrap">{fmtDate(d.dayStart)}</span> },
              {
                key: "st",
                header: "Status",
                cell: (d) => (
                  <span className="inline-flex items-center gap-1.5">
                    <Pill tone={ATT_TONE[d.status]}>{ATT_LABEL[d.status]}</Pill>
                    {d.pendingSync && <Pill tone="warning" dot={false}>Not synced</Pill>}
                  </span>
                ),
              },
              { key: "in", header: "Check-in", numeric: true, cell: (d) => (d.checkIn !== undefined ? fmtTime(d.checkIn) : "–") },
              { key: "out", header: "Check-out", numeric: true, cell: (d) => (d.checkOut !== undefined ? fmtTime(d.checkOut) : "–") },
              { key: "hrs", header: "Hours", numeric: true, cell: (d) => (d.checkIn !== undefined && d.checkOut !== undefined ? fmtDuration((d.checkOut - d.checkIn) / 60_000) : "–") },
            ]}
          />
        </section>

        <section>
          <h3 className="mb-1 text-sm font-bold">Trip assignments · {rangeText}</h3>
          <p className="text-muted-foreground mb-2 text-xs">
            From vehicle GPS trip records. {fmtNum(trips.length)} trips · {fmtKm(tripKm)} · {fmtDuration(tripMin)} driving.
          </p>
          <SimpleTable<Trip>
            dense
            pageSize={25}
            rows={trips}
            rowKey={(t) => t.id}
            empty={vehicle && vehicle.fitment !== "fitted" ? "This driver's vehicle has no GPS, so no trips are recorded." : "No trips in this range."}
            columns={[
              {
                key: "id",
                header: "Trip",
                cell: (t) => (
                  <Link to={`/trips?trip=${t.id}`} className="text-primary font-mono text-xs whitespace-nowrap hover:underline">
                    {t.id}
                  </Link>
                ),
              },
              { key: "v", header: "Vehicle", cell: (t) => <PlateText plate={t.vehicleId} /> },
              { key: "s", header: "Start", cell: (t) => <span className="whitespace-nowrap tabular-nums">{fmtWhen(t.start, nowMs)}</span> },
              {
                key: "r",
                header: "From → to",
                cell: (t) => (
                  <span className="text-xs">
                    {t.from.label} → {t.to.label}
                  </span>
                ),
              },
              { key: "km", header: "Distance", numeric: true, cell: (t) => fmtKm(kmSoFar(t, nowMs)) },
              { key: "st", header: "Status", cell: (t) => <Pill tone={TRIP_STATUS_TONE[t.status]}>{TRIP_STATUS_LABEL[t.status]}</Pill> },
            ]}
          />
        </section>
      </div>
    </>
  );
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function Fact({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-md border px-3 py-2">
      <div className="text-muted-foreground text-xs">{label}</div>
      <div className="font-semibold">{value}</div>
      {sub && <div className="text-muted-foreground text-xs">{sub}</div>}
    </div>
  );
}
