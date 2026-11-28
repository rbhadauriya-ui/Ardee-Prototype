import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { Download, Network, Pencil, Trash2 } from "lucide-react";
import { Pill } from "@/components/common/badges";
import { useCanDelete } from "@/components/common/confirm-delete";
import { SimpleTable } from "@/components/common/simple-table";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { getSite } from "@/config/sites";
import { SHIFT_HOURS, isRostered, wasPresent } from "@/data/attendance";
import type { AttendanceRecord } from "@/data/types";
import { csvName, downloadCsv, toCsv, type CsvColumn } from "@/lib/csv";
import { fmtDate, fmtNum, fmtTime } from "@/lib/format";
import { useFilters } from "@/store/filters";
import { useAttendance, usePeople } from "@/store/selectors";
import { DeletePersonDialog } from "./delete-person-dialog";
import { PersonFormDialog } from "./person-form-dialog";
import { ATT_STATUS_LABEL, ATT_STATUS_TONE, CATEGORY_LABEL, inDayRange, recordExceptions, workedHours } from "./attendance-meta";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Doc 5.6 person drill-down: day-by-day attendance in the selected range. */
export function PersonHistorySheet({ personId, onClose }: { personId: string | null; onClose: () => void }) {
  return (
    <Sheet open={Boolean(personId)} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-3xl">{personId && <Body key={personId} personId={personId} onClose={onClose} />}</SheetContent>
    </Sheet>
  );
}

function Body({ personId, onClose }: { personId: string; onClose: () => void }) {
  const { range, rangeText } = useFilters();
  const person = usePeople().find((p) => p.id === personId);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const canDelete = useCanDelete();
  const all = useAttendance();
  const recs = useMemo(
    () => all.filter((r) => r.personId === personId && inDayRange(r, range)).sort((a, b) => b.dayStart - a.dayStart),
    [all, personId, range],
  );

  if (!person) return <div className="p-6 text-sm">No person with ID {personId}.</div>;

  const rostered = recs.filter(isRostered).length;
  const present = recs.filter(wasPresent).length;
  const exceptions = recs.filter((r) => recordExceptions(r).length > 0).length;
  const hours = recs.reduce((n, r) => n + (workedHours(r) ?? 0), 0);
  const site = getSite(person.hubId);

  const cols: CsvColumn<AttendanceRecord>[] = [
    { header: "Day", value: (r) => r.day },
    { header: "Status", value: (r) => ATT_STATUS_LABEL[r.status] },
    { header: "Check-in", value: (r) => (r.checkIn !== undefined ? fmtTime(r.checkIn) : "") },
    { header: "Check-out", value: (r) => (r.checkOut !== undefined ? fmtTime(r.checkOut) : "") },
    { header: "Hours", value: (r) => (workedHours(r) !== undefined ? Math.round(workedHours(r)! * 10) / 10 : "") },
    { header: "Device", value: (r) => r.deviceId },
    { header: "Pending sync", value: (r) => (r.pendingSync ? "Yes" : "") },
  ];
  const exportCsv = () =>
    downloadCsv(csvName(`attendance-${person.id}`), toCsv(cols, recs, [`Attendance history · ${person.name} (${person.id}) · ${site.name} · ${rangeText}`]));

  return (
    <>
      <SheetHeader className="border-b">
        <SheetTitle className="text-lg">{person.name}</SheetTitle>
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
          {person.id} · {CATEGORY_LABEL[person.category]} · {person.company} · {rangeText}
        </SheetDescription>
      </SheetHeader>
      <div className="space-y-5 p-4">
        <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <Fact label="Hub" value={<Link className="underline underline-offset-2" to={`/hubs/${site.id}`}>{site.name} · {site.location}</Link>} />
          <Fact label="Shift" value={SHIFT_HOURS[person.shift].label} />
          <Fact label="Department / role" value={`${person.department} · ${person.role}`} />
          <Fact label="Weekly off" value={WEEKDAYS[person.weeklyOff]} />
          <Fact label="Mobile" value={person.mobile} />
          <Fact label="Present / rostered" value={`${present} / ${rostered} days`} />
          <Fact label="Hours worked" value={`${fmtNum(hours, 1)} h`} />
          <Fact label="Exceptions" value={exceptions ? <Pill tone="warning">{exceptions}</Pill> : "None"} />
        </div>

        <section>
          <div className="mb-2 flex items-center gap-2">
            <h3 className="text-sm font-bold">Day by day ({recs.length})</h3>
            <Button variant="outline" size="sm" className="ml-auto" onClick={exportCsv}>
              <Download className="size-4" aria-hidden /> Export CSV
            </Button>
          </div>
          <SimpleTable<AttendanceRecord>
            dense
            pageSize={31}
            rows={recs}
            rowKey={(r) => r.id}
            empty="No records in this range."
            columns={[
              { key: "day", header: "Day", cell: (r) => <span className="whitespace-nowrap">{fmtDate(r.dayStart)}</span> },
              {
                key: "st",
                header: "Status",
                cell: (r) => (
                  <div className="flex flex-wrap gap-1">
                    <Pill tone={ATT_STATUS_TONE[r.status]}>{ATT_STATUS_LABEL[r.status]}</Pill>
                    {r.pendingSync && <Pill tone="high">Pending sync</Pill>}
                  </div>
                ),
              },
              { key: "in", header: "Check-in", numeric: true, cell: (r) => (r.checkIn !== undefined ? fmtTime(r.checkIn) : "–") },
              { key: "out", header: "Check-out", numeric: true, cell: (r) => (r.checkOut !== undefined ? fmtTime(r.checkOut) : "–") },
              { key: "h", header: "Hours", numeric: true, cell: (r) => (workedHours(r) !== undefined ? fmtNum(workedHours(r)!, 1) : "–") },
              { key: "dev", header: "Device", cell: (r) => <span className="font-mono text-xs">{r.deviceId}</span> },
            ]}
          />
          <p className="text-muted-foreground mt-2 text-xs">
            Punches from the hub's attendance device.
            {recs.some((r) => r.pendingSync) && " Pending sync: the device is offline, so later punches haven't reached the platform."}
          </p>
        </section>
      </div>
    </>
  );
}

function Fact({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-md border px-3 py-2">
      <div className="text-muted-foreground text-xs">{label}</div>
      <div className="font-semibold">{value}</div>
    </div>
  );
}
