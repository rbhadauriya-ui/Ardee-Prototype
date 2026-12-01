import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { Settings2 } from "lucide-react";
import { Pill } from "@/components/common/badges";
import { PlateText } from "@/components/common/plate";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { SHIFT_HOURS } from "@/data/attendance";
import type { AttendanceRecord, Person } from "@/data/types";
import { fmtTime } from "@/lib/format";
import { useFilters } from "@/store/filters";
import { useVehicles } from "@/store/selectors";
import { hubText } from "./head-office";
import { managerOf, type OrgNode } from "./org-tree";
import { DEFAULT_FIELDS, OFFICIAL_ROLES, PROFILE_FIELDS, presenceOf, useProfileFields, type ProfileField } from "./profile-fields";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** People this node manages directly (group nodes are opened up). */
export function directReportsOf(node: OrgNode | undefined): OrgNode[] {
  return node ? node.children.flatMap((c) => (c.kind === "person" ? [c] : c.children)) : [];
}

/**
 * A person's details, limited to the fields officials chose. Role and name
 * are always shown by the caller. `layout="grid"` for the profile page,
 * `"list"` for the side panel on the People page.
 */
export function PersonDetails({ person, node, today, layout = "list" }: { person: Person; node?: OrgNode; today?: AttendanceRecord; layout?: "list" | "grid" }) {
  const fields = useProfileFields((s) => s.fields);
  const vehicles = useVehicles();
  const hub = hubText(person);
  const manager = node ? managerOf(node) : undefined;
  const reports = directReportsOf(node);
  const presence = presenceOf(today);
  const vehicle = person.vehicleId ? vehicles.find((v) => v.id === person.vehicleId) : undefined;

  const rows: [ProfileField, string, ReactNode][] = [
    ["presence", "Today", hub.hubId ? <Pill key="p" tone={presence.tone}>{presence.label}{today?.pendingSync ? " · pending sync" : ""}</Pill> : "Not tracked (no hub attendance device)"],
    ["times", "Check-in / out", today ? `${today.checkIn !== undefined ? fmtTime(today.checkIn) : "–"} → ${today.checkOut !== undefined ? fmtTime(today.checkOut) : "–"}` : "–"],
    ["id", "Employee / vendor ID", <span key="id" className="font-mono">{person.id}</span>],
    ["category", "Category", person.category === "employee" ? "Employee" : "Third party"],
    ["company", "Company", person.company],
    ["department", "Department", person.department],
    ["hub", "Hub", hub.hubId ? <Link key="h" className="underline underline-offset-2" to={`/hubs/${hub.hubId}`}>{hub.name} · {hub.location}</Link> : `${hub.name} · ${hub.location}`],
    ["shift", "Shift", SHIFT_HOURS[person.shift].label],
    ["weeklyOff", "Weekly off", WEEKDAYS[person.weeklyOff]],
    ["reportsTo", "Reports to", manager?.person ? <Link key="m" className="underline underline-offset-2" to={`/people/${manager.person.id}`}>{manager.person.name}</Link> : "Ardee Engineering"],
    ["directReports", "Direct reports", node?.total ? `${reports.length} (${node.total} in their branch)` : "None"],
    ["vehicle", "Vehicle", vehicle ? <Link key="v" to={`/vehicles/${vehicle.id}`}><PlateText plate={vehicle.id} /></Link> : "None"],
    ["mobile", "Mobile", <span key="mo" className="font-mono">{person.mobile}</span>],
    ["licence", "Licence", person.isDriver ? <span key="l" className="font-mono">{person.licenceNo ?? "–"}</span> : "Not a driver"],
  ];
  const shown = rows.filter(([k]) => fields[k]);
  if (shown.length === 0) return <p className="text-muted-foreground text-sm">No details are shown. Officials can choose fields with "Fields shown".</p>;

  if (layout === "grid") {
    return (
      <div className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
        {shown.map(([k, label, value]) => (
          <div key={k} className="rounded-md border px-3 py-2">
            <div className="text-muted-foreground text-xs">{label}</div>
            <div className="font-semibold">{value}</div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <dl className="grid grid-cols-[120px_1fr] gap-x-3 gap-y-1.5 text-sm">
      {shown.map(([k, label, value]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The profile card shown in the hover / tap popup on the reporting tree. */
export function PersonPopupCard({ person, node, today }: { person: Person; node?: OrgNode; today?: AttendanceRecord }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <span className={`flex size-11 shrink-0 items-center justify-center rounded-full font-bold ${person.category === "employee" ? "bg-status-info-soft text-status-info" : "bg-status-warning-soft text-[oklch(0.45_0.1_80)]"}`}>
          {person.name
            .split(/\s+/)
            .map((w, i, a) => (i === 0 || i === a.length - 1 ? w[0] : ""))
            .join("")
            .toUpperCase()}
        </span>
        <div className="min-w-0">
          <div className="truncate font-bold">{person.name}</div>
          <div className="text-muted-foreground truncate text-sm">{person.role}</div>
        </div>
      </div>
      <PersonDetails person={person} node={node} today={today} />
      <Button asChild size="sm" className="w-full">
        <Link to={`/people/${person.id}`}>Open profile</Link>
      </Button>
    </div>
  );
}

/** "Fields shown": officials pick them; everyone else sees who chooses. */
export function FieldsButton() {
  const { role } = useFilters();
  const [open, setOpen] = useState(false);
  const official = OFFICIAL_ROLES.includes(role.id);
  if (!official) return <span className="text-muted-foreground text-xs">Details shown are chosen by Management / HR.</span>;
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Settings2 className="size-4" aria-hidden /> Fields shown
      </Button>
      <FieldsDialog open={open} onOpenChange={setOpen} />
    </>
  );
}

function FieldsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const saved = useProfileFields((s) => s.fields);
  const setFields = useProfileFields((s) => s.setFields);
  const [draft, setDraft] = useState(saved);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setDraft(saved);
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Fields shown about people</DialogTitle>
          <DialogDescription>Everyone sees these on the People page and in profiles. Name and role are always shown.</DialogDescription>
        </DialogHeader>
        <ul className="grid gap-1.5">
          {PROFILE_FIELDS.map((f) => (
            <li key={f.key} className="flex items-center gap-3 rounded-md border px-3 py-1.5">
              <Switch id={`pf-${f.key}`} checked={draft[f.key]} onCheckedChange={(c) => setDraft({ ...draft, [f.key]: c })} />
              <label htmlFor={`pf-${f.key}`} className="flex-1 text-sm">
                {f.label}
                {f.hint && <span className="text-muted-foreground block text-xs">{f.hint}</span>}
              </label>
            </li>
          ))}
        </ul>
        <DialogFooter className="sm:justify-between">
          <Button variant="ghost" onClick={() => setDraft(DEFAULT_FIELDS)}>
            Defaults
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={() => (setFields(draft), onOpenChange(false))}>Save</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
